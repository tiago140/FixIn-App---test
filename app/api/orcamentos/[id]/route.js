import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { semNul } from '@/lib/semNul';
import { getProfile } from '@/lib/getProfile';
import { calcularProximoStatusAutomatico, calcularTotalComMargem, fmtBRL, STATUS_LABEL } from '@/lib/format';
import { enviarEmailStatusOrcamento, enviarEmailAvisoImobiliaria } from '@/lib/email';
import { cancelarAbertas, cancelarPixs } from '@/lib/baixaCobranca';
import { asaasConfigurado } from '@/lib/asaas';
import { createAdminClient } from '@/lib/supabase/admin';
import { destinatariosDoOrcamento } from '@/lib/destinatarios';
import { liberarOrdensDoOrcamento, avisarPrestadorOS, garantirOrdemDoOrcamento } from '@/lib/ordens';
import { recalcularPagamentoOS } from '@/lib/ordensExec';
import { soMudancas, mesmosItens } from '@/lib/mudancas';
import { urlSite } from '@/lib/chamados';

// O que esta rota aceita mudar. As três últimas são dinheiro já movimentado: só o dono (o banco também recusa).
const DO_DONO = ['valor_pago', 'pagamento_prestador_status', 'valor_entrada_prestador'];
const PERMITIDOS = ['status', 'cliente_id', 'margem_percentual', 'garantia', 'observacoes', 'seguro_fianca', 'atrasado', 'prestador_id', 'valor_combinado_prestador',
  'numero_contrato', 'data_deposito', 'data_inicio', 'comissao_percentual', 'comissao_equipe_percentual', ...DO_DONO];

// Pastas de arquivos de um orçamento: todos os buckets guardam tudo sob "<id do orçamento>/".
const BUCKETS_DO_ORCAMENTO = ['orcamentos-pdfs', 'documentos-fiscais', 'comprovantes-pagamento', 'chat-anexos'];

// Só o dono/funcionário master exclui. Imobiliária e prestador nunca (e o banco também recusa).
// Itens, documentos fiscais, comprovantes e chat saem junto (ON DELETE CASCADE no banco).
// Os arquivos no armazenamento são apagados em seguida; se algum falhar, o orçamento já foi excluído
// e a resposta avisa quantos arquivos ficaram para trás.
export async function DELETE(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master') {
    return NextResponse.json({ error: 'sem permissão para excluir' }, { status: 403 });
  }
  const id = params.id;

  const { data: orc } = await supabase
    .from('orcamentos')
    .select('numero, endereco, status, valor_pago, margem_percentual, acrescimo, clientes(nome_empresa), orcamento_itens(mo, ma)')
    .eq('id', id)
    .single();
  if (!orc) return NextResponse.json({ error: 'orçamento não encontrado' }, { status: 404 });

  // Pagamento registrado ou serviço já decidido: exige confirmação reforçada (digitar o número).
  // A tela já faz isso; aqui garantimos que ninguém contorne chamando a API direto.
  const sensivel = (Number(orc.valor_pago) || 0) > 0 || ['aprovado', 'em_execucao', 'finalizado'].includes(orc.status);
  let confirmacao = '';
  try { confirmacao = (await req.json())?.confirmacao || ''; } catch (e) { logErro('api/orcamentos/[id]', e); }
  if (sensivel && confirmacao.trim().toUpperCase() !== String(orc.numero).toUpperCase()) {
    return NextResponse.json({ error: `Este orçamento está ${STATUS_LABEL[orc.status] || orc.status}${Number(orc.valor_pago) > 0 ? ' e tem pagamento registrado' : ''}. Digite o número (${orc.numero}) para confirmar a exclusão.` }, { status: 400 });
  }

  // Sem o orçamento, o boleto e o Pix abertos continuariam pagáveis e ninguém saberia de quem é o dinheiro.
  if (asaasConfigurado()) {
    const adm = createAdminClient();
    const { data: contas } = await adm.from('lancamentos').select('id').eq('orcamento_id', id).eq('tipo', 'receber');
    let limpo = await cancelarPixs(adm, id);
    for (const c of contas || []) limpo = (await cancelarAbertas(adm, c.id)) && limpo;
    if (!limpo) return NextResponse.json({ error: 'O Asaas não deixou cancelar a cobrança deste orçamento (ela pode ter acabado de ser paga). Confira a conciliação e tente de novo.' }, { status: 409 });
  }

  // Apaga primeiro o registro: se o banco recusar, nada mais é tocado.
  const { error: erroDel, count } = await supabase.from('orcamentos').delete({ count: 'exact' }).eq('id', id);
  if (erroDel) return NextResponse.json({ error: erroDel.message }, { status: 400 });
  if (!count) return NextResponse.json({ error: 'não foi possível excluir (sem permissão ou já excluído)' }, { status: 400 });

  // Guarda uma "foto" do que foi apagado, já que depois não dá mais para consultar.
  const total = calcularTotalComMargem(orc.orcamento_itens, orc.margem_percentual, orc.acrescimo);
  await registrarAuditoria(
    supabase, user, profile, 'Excluiu orçamento',
    `${orc.numero} · ${orc.clientes?.nome_empresa || '—'} · ${orc.endereco} · ${STATUS_LABEL[orc.status] || orc.status} · total ${fmtBRL(total)} · pago ${fmtBRL(orc.valor_pago || 0)}`,
    'orcamento', id
  );

  // Limpa os arquivos (precisa da chave de serviço: os buckets não têm permissão de apagar para usuários).
  let arquivosRestantes = 0;
  try {
    const admin = createAdminClient();
    for (const bucket of BUCKETS_DO_ORCAMENTO) {
      const { data: arquivos } = await admin.storage.from(bucket).list(id, { limit: 1000 });
      const caminhos = (arquivos || []).filter((a) => a.name).map((a) => `${id}/${a.name}`);
      if (!caminhos.length) continue;
      const { error: erroRm } = await admin.storage.from(bucket).remove(caminhos);
      if (erroRm) arquivosRestantes += caminhos.length;
    }
  } catch (e) {
    arquivosRestantes = -1;
  }

  return NextResponse.json({ ok: true, arquivosRestantes });
}

export async function PATCH(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master') {
    return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  }

  const id = params.id;
  const body = semNul(await req.json());
  const { itens: itensDoCorpo, valor_pago_antes, status_antes, confirmacao, motivo, ...corpo } = body;

  const { data: antes } = await supabase.from('orcamentos').select('*, orcamento_itens(ambiente, servico, descricao, mo, ma, ordem, responsavel)').eq('id', id).single();
  if (!antes) return NextResponse.json({ error: 'orçamento não encontrado' }, { status: 404 });
  const proibido = Object.keys(corpo).find((c) => !PERMITIDOS.includes(c));
  if (proibido) return NextResponse.json({ error: `campo não aceito: ${proibido}` }, { status: 400 });

  // Só o que mudou segue adiante: reenviar a tela inteira não refaz prestador, repasse, itens nem etapa.
  const { margem_percentual, ...camposOrcamento } = soMudancas(antes, corpo);
  const itens = Array.isArray(itensDoCorpo) ? itensDoCorpo.map((it, i) => ({ ambiente: it.ambiente ?? 'Geral', servico: it.servico || '', descricao: it.descricao || '', mo: Number(it.mo) || 0, ma: Number(it.ma) || 0, responsavel: it.responsavel || null, ordem: i })) : null;
  const itensMudaram = !!itens && !mesmosItens(antes.orcamento_itens, itens);

  if (!profile.dono && DO_DONO.some((c) => c in camposOrcamento && (camposOrcamento[c] || 0) !== (antes[c] || 0))) {
    return NextResponse.json({ error: 'Só o dono altera pagamentos do orçamento.' }, { status: 403 });
  }
  // Etapa: a pessoa precisa ter visto a etapa atual. Tela aberta antes de o cliente aprovar não desfaz a aprovação.
  if (camposOrcamento.status && status_antes !== antes.status) {
    return NextResponse.json({ error: `A etapa deste orçamento agora é "${STATUS_LABEL[antes.status]}": ela mudou enquanto a tela estava aberta. Atualize a página.` }, { status: 409 });
  }
  // O que já foi pago ao prestador só volta atrás no Financeiro, que é onde fica o registro.
  const ORDEM_PG = ['aguardando', 'entrada_paga', 'pago_total'];
  if (camposOrcamento.pagamento_prestador_status && ORDEM_PG.indexOf(camposOrcamento.pagamento_prestador_status) < ORDEM_PG.indexOf(antes.pagamento_prestador_status || 'aguardando')) {
    return NextResponse.json({ error: 'Este pagamento ao prestador já está registrado. Para desfazer, reabra a conta no Financeiro.' }, { status: 409 });
  }

  // Um pagamento que entrou enquanto a tela estava aberta não pode ser apagado por ela.
  if (camposOrcamento.valor_pago != null && valor_pago_antes != null && Number(antes.valor_pago) !== Number(valor_pago_antes)) {
    return NextResponse.json({ error: 'Entrou um pagamento neste orçamento enquanto a tela estava aberta. Atualize a página.' }, { status: 409 });
  }
  // Itens e margem primeiro, juntos e com a versão anterior guardada. Já aprovado e o total muda: o banco exige o número e o motivo.
  let valores;
  if (itensMudaram || margem_percentual !== undefined) {
    const { data, error } = await supabase.rpc('salvar_valores_orcamento', { p_id: id, p_itens: itensMudaram ? itens : null, p_margem: margem_percentual ?? null, p_confirmacao: confirmacao ?? null, p_motivo: motivo ?? null });
    if (error?.code === 'PT409') {
      let t = {}; try { t = JSON.parse(error.details); } catch { /* sem os totais, a tela ainda pede a confirmação */ }
      return NextResponse.json({ error: error.message, exige_confirmacao: true, ...t }, { status: 409 });
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    valores = data;
  }
  if (Object.keys(camposOrcamento).length > 0) {
    camposOrcamento.atualizado_em = new Date().toISOString();
    // só marca a aprovação quando o status MUDA para aprovado (salvar de novo não refaz a data nem o nome)
    if (camposOrcamento.status === 'aprovado') {
      camposOrcamento.aprovado_em = new Date().toISOString();
      camposOrcamento.aprovado_por_nome = `${profile.nome_completo} (FixIn)`;
      camposOrcamento.aprovado_por_id = user.id;
    }
    if (camposOrcamento.status) camposOrcamento.migrado_automaticamente = false;
    let gravar = supabase.from('orcamentos').update(camposOrcamento).eq('id', id);
    if (camposOrcamento.status) gravar = gravar.eq('status', antes.status);
    const { data: gravou, error } = await gravar.select('id');
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!gravou?.length) return NextResponse.json({ error: 'A etapa deste orçamento mudou agora mesmo. Atualize a página.' }, { status: 409 });

    if (antes) {
      if (camposOrcamento.cliente_id) {
        await registrarAuditoria(supabase, user, profile, 'Trocou imobiliária do orçamento', `${antes.numero}`, 'orcamento', id);
      }
      if (camposOrcamento.status) {
        await registrarAuditoria(supabase, user, profile, 'Mudou status', `${antes.numero}: ${STATUS_LABEL[antes.status]} → ${STATUS_LABEL[camposOrcamento.status]}`, 'orcamento', id);
        await enviarEmailPorMudancaDeStatus(supabase, id, camposOrcamento.status);
        if (['aprovado', 'em_execucao'].includes(camposOrcamento.status)) await liberarOrdensDoOrcamento(id);
      }
      const camposControle = ['numero_contrato', 'data_deposito', 'data_inicio', 'comissao_percentual', 'comissao_equipe_percentual'].filter((c) => c in camposOrcamento);
      if (camposControle.length) {
        await registrarAuditoria(supabase, user, profile, 'Editou controle', `${antes.numero}: ${camposControle.map((c) => `${c} = ${camposOrcamento[c] ?? '(vazio)'}`).join(', ')}`, 'orcamento', id);
      }
      if (camposOrcamento.valor_pago != null) {
        await registrarAuditoria(supabase, user, profile, 'Registrou pagamento', `${antes.numero}`, 'orcamento', id);
        if (Number(camposOrcamento.valor_pago) > Number(antes.valor_pago || 0)) {
          const { data: conta } = await createAdminClient().from('lancamentos').select('id').eq('orcamento_id', id).eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').maybeSingle();
          if (conta) await cancelarAbertas(createAdminClient(), conta.id);
        }
      }
      if (camposOrcamento.prestador_id !== undefined) {
        await registrarAuditoria(supabase, user, profile, 'Atribuiu prestador', `${antes.numero}`, 'orcamento', id);
        const orcAtualizado = { ...antes, ...camposOrcamento };
        const novoStatus = await aplicarMigracaoAutomatica(supabase, orcAtualizado, 'prestador');
        if (novoStatus) await enviarEmailPorMudancaDeStatus(supabase, id, novoStatus);
      }
      if (camposOrcamento.valor_pago != null) {
        const orcAtualizado = { ...antes, ...camposOrcamento };
        const novoStatus = await aplicarMigracaoAutomatica(supabase, orcAtualizado, 'pagamento');
        if (novoStatus) await enviarEmailPorMudancaDeStatus(supabase, id, novoStatus);
      }
    }
  }

  let aviso;
  if (itensMudaram) {
    await registrarAuditoria(supabase, user, profile, 'Editou itens/margem', `${antes.numero}: ${itens.length} item(ns)`, 'orcamento', id);
    // A ordem de serviço acompanha o orçamento na hora (quando há uma só ordem ativa e ela ainda é cópia do orçamento).
    try { if (await sincronizarOrdemComOrcamento(id, antes.orcamento_itens, itens, antes.numero) === 'propria') aviso = 'A ordem de serviço tem valores próprios e não foi alterada. Confira o repasse na ordem.'; } catch (e) { console.error('sync OS', e?.message); }
  }
  // Já aprovado e o total mudou: a conta a receber não pode ficar com o valor antigo sem ninguém saber.
  if (valores) {
    const admin = createAdminClient();
    const { data: conta, error: erroConta } = await admin.rpc('ajustar_conta_do_orcamento', { p_orcamento: id, p_autor: user.id });
    if (erroConta) { logErro('api/orcamentos/[id]', erroConta); aviso = 'Orçamento salvo, mas não consegui conferir a conta a receber. Confira o valor no Financeiro.'; }
    else if (conta?.r === 'atualizada') {
      const limpo = await cancelarAbertas(admin, conta.lancamento_id); // boleto e Pix com o valor antigo
      aviso = `Este orçamento já estava aprovado: a conta a receber passou de ${fmtBRL(conta.de)} para ${fmtBRL(conta.para)}. ${limpo ? 'Gere o PDF de novo, o Pix antigo foi cancelado.' : 'ATENÇÃO: uma cobrança com o valor antigo não pôde ser cancelada, confira no Asaas.'}`;
    } else if (conta) aviso = `ATENÇÃO: este orçamento já foi aprovado e tem pagamento registrado ou em andamento. O total agora é ${fmtBRL(conta.para)}, mas a conta a receber continua em ${fmtBRL(conta.de)}. Acerte com o cliente e no Financeiro.`;
  }

  if (valores?.total_aprovado_mudou) aviso = [aviso, await avisarMudancaDeTotal(supabase, user, profile, antes, valores)].filter(Boolean).join('\n\n');

  // Atribuiu prestador: a ordem de serviço já nasce pronta para editar os valores do repasse.
  if (camposOrcamento.prestador_id) await garantirOrdemDoOrcamento(id);

  return NextResponse.json({ ok: true, ...(aviso ? { aviso } : {}) });
}

async function aplicarMigracaoAutomatica(supabase, orcamento, gatilho) {
  const novoStatus = calcularProximoStatusAutomatico(orcamento, gatilho);
  if (!novoStatus) return null;
  await supabase.from('orcamentos').update({ status: novoStatus, atualizado_em: new Date().toISOString(), migrado_automaticamente: true }).eq('id', orcamento.id);
  return novoStatus;
}

// "enviado" já dispara pelo botão de gerar PDF (enviarEmailOrcamentoPronto, com o link do PDF).
// Aqui cobrimos os outros 3: aprovado, em_execucao, finalizado — venha a mudança manual do dono
// ou de uma migração automática (prestador atribuído, pagamento completo).
async function enviarEmailPorMudancaDeStatus(supabase, orcamentoId, novoStatus) {
  if (!['aprovado', 'em_execucao', 'finalizado'].includes(novoStatus)) return;
  const { data: orc } = await supabase
    .from('orcamentos')
    .select('numero, endereco, clientes(nome_empresa)')
    .eq('id', orcamentoId)
    .single();
  if (!orc) return;
  const destino = await destinatariosDoOrcamento(supabase, orcamentoId);
  await enviarEmailStatusOrcamento({
    paraEmail: destino.emails,
    nomeImobiliaria: orc.clientes?.nome_empresa,
    numero: orc.numero,
    endereco: orc.endereco,
    status: novoStatus,
  }).catch(() => {});
}

// O total de um orçamento já aprovado mudou: a etapa continua a mesma (voltar para "Enviado" deixaria a conta a receber e a ordem
// de serviço sem dono), então a imobiliária é avisada por e-mail. Só os administradores recebem, porque o texto leva valores.
async function avisarMudancaDeTotal(supabase, user, profile, orc, { total_antes, total_depois }) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let r;
  try {
    const destino = await destinatariosDoOrcamento(supabase, orc.id, { soAdmins: true });
    r = await enviarEmailAvisoImobiliaria({
      para: destino.emails,
      assunto: `Valor alterado no orçamento ${orc.numero} — ${orc.endereco}`,
      titulo: 'Valor do orçamento alterado',
      corpoHtml: `<p>O valor do orçamento <strong>${esc(orc.numero)}</strong>, do imóvel <strong>${esc(orc.endereco)}</strong>, que já estava aprovado, foi alterado de <strong>${fmtBRL(total_antes)}</strong> para <strong>${fmtBRL(total_depois)}</strong>.</p><p>Em caso de dúvida ou discordância, entre em contato com a FixIn pelo chat do orçamento.</p>`,
      link: `${urlSite()}/imobiliaria/orcamentos/${orc.id}`,
      textoBotao: 'Abrir o orçamento',
    });
  } catch (e) { logErro('api/orcamentos/[id]', e); r = { enviado: false, motivo: 'falha no envio' }; }
  await registrarAuditoria(supabase, user, profile, 'Aviso de mudança de valor à imobiliária', `${orc.numero}: ${r.enviado ? 'e-mail enviado' : `e-mail NÃO enviado (${r.motivo})`}`, 'orcamento', orc.id);
  return r.enviado ? 'A imobiliária foi avisada da mudança de valor por e-mail.' : `Atenção: a imobiliária NÃO foi avisada da mudança de valor por e-mail (${r.motivo}).`;
}

async function registrarAuditoria(supabase, user, profile, acao, detalhe, alvoTipo, alvoId) {
  try {
    await supabase.from('auditoria').insert({
      acao, detalhe, alvo_tipo: alvoTipo, alvo_id: alvoId,
      autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role,
    });
  } catch (e) {
    // auditoria nunca deve travar a operação principal
  }
}


// Devolve 'propria' quando a ordem tem repasse negociado ou só parte dos itens (divisão): essa a pessoa acerta na própria ordem.
async function sincronizarOrdemComOrcamento(orcamentoId, itensAntes, itens, numeroOrc) {
  if (!itens?.length) return;
  const admin = createAdminClient();
  const { data: oss } = await admin.from('ordens_servico').select('*, os_itens(ambiente, servico, descricao, mo, ma, ordem)').eq('orcamento_id', orcamentoId).not('status', 'in', '(cancelada,recusada,paga)');
  if (!oss?.length) return;
  if (oss.length > 1 || (oss[0].os_itens.length && !mesmosItens(oss[0].os_itens, itensAntes, { responsavel: false }))) return 'propria';
  const os = oss[0];
  const { error } = await admin.rpc('trocar_itens_os', { p_os: os.id, p_itens: itens });
  if (error) throw new Error(error.message);
  const tMO = itens.reduce((s, i) => s + i.mo, 0), tMA = itens.reduce((s, i) => s + i.ma, 0);
  const f = (v) => v.toFixed(2).replace('.', ',');
  const texto = `O orçamento ${numeroOrc || ''} foi alterado e a ordem foi atualizada: mão de obra R$ ${f(tMO)}, material R$ ${f(tMA)}, total R$ ${f(tMO + tMA)}.`;
  await admin.from('os_mensagens').insert({ os_id: os.id, lado: 'equipe', autor_nome: 'FixIn (automático)', texto });
  try { await avisarPrestadorOS(os, 'mensagem', texto); } catch (e) { logErro('api/orcamentos/[id]', e); }
  try { await recalcularPagamentoOS(admin, os.id); } catch (e) { logErro('api/orcamentos/[id]', e); }
}
