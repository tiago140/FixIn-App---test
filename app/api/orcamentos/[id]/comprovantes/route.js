import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { cancelarAbertas } from '@/lib/baixaCobranca';
import { createAdminClient } from '@/lib/supabase/admin';
import { recebidoComComprovante, valorConferido } from '@/lib/conciliacao';
import { veValores } from '@/lib/permissoes';

// A imobiliária envia o comprovante. Só ela (dona daquele orçamento) pode enviar — o dono só verifica.
export async function POST(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const id = params.id;

  // O dono lê a tabela; a imobiliária só enxerga o orçamento pela visão protegida (que já filtra pelo cliente dela).
  const tabelaOrc = profile.role === 'master' ? 'orcamentos' : 'orcamentos_cliente';
  const { data: orc } = await supabase.from(tabelaOrc).select('id, cliente_id, numero').eq('id', id).single();
  if (!orc) return NextResponse.json({ error: 'orçamento não encontrado' }, { status: 404 });
  if (profile.role === 'master' ? false : orc.cliente_id !== profile.cliente_id) {
    return NextResponse.json({ error: 'este orçamento não é da sua imobiliária' }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get('arquivo');
  const tipo = formData.get('tipo_pagamento');
  let valor = Number(formData.get('valor')) || 0;
  if (!file || !['entrada', 'integral'].includes(tipo)) {
    return NextResponse.json({ error: 'selecione o arquivo e o tipo de pagamento' }, { status: 400 });
  }

  // Quem não vê valores (operacional) não informa o valor: o servidor define pelo tipo —
  // entrada = metade do total, integral = total. O número nunca passa pela tela dele.
  if (!veValores(profile)) {
    const { data: totalCru } = await createAdminClient().rpc('total_orcamento_interno', { p_id: id });
    const totalNum = Number(totalCru) || 0;
    valor = Math.round((tipo === 'entrada' ? totalNum / 2 : totalNum) * 100) / 100;
  }

  // Data em que o pagamento foi feito (aaaa-mm-dd). Vazia = hoje (horário de Brasília). Não pode ser futura.
  const hojeBR = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const dataPagamento = String(formData.get('data_pagamento') || '').trim() || hojeBR;
  // Confere que o dia existe de verdade (o JavaScript aceitaria 31/02 e "viraria" 3 de março).
  const [anoP, mesP, diaP] = dataPagamento.split('-').map(Number);
  const dataReal = new Date(Date.UTC(anoP, mesP - 1, diaP));
  const diaExiste = /^\d{4}-\d{2}-\d{2}$/.test(dataPagamento) && dataReal.getUTCFullYear() === anoP && dataReal.getUTCMonth() === mesP - 1 && dataReal.getUTCDate() === diaP;
  if (!diaExiste) {
    return NextResponse.json({ error: 'data do pagamento inválida' }, { status: 400 });
  }
  if (dataPagamento > hojeBR) {
    return NextResponse.json({ error: 'a data do pagamento não pode ser no futuro' }, { status: 400 });
  }

  // Aceita PDF e imagens (JPG, PNG, WebP, HEIC). Confere pelo tipo informado ou, se vier vazio, pela extensão.
  const TIPOS = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  const tipoArquivo = Object.values(TIPOS).includes(file.type) ? file.type : (TIPOS[ext] || '');
  if (!tipoArquivo) return NextResponse.json({ error: 'envie o comprovante em PDF ou imagem (JPG, PNG)' }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: 'arquivo muito grande (máximo 10 MB)' }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const nomeSeguro = String(file.name || 'comprovante').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const caminho = `${id}/${Date.now()}-${nomeSeguro}`;
  const { error: erroUpload } = await supabase.storage
    .from('comprovantes-pagamento')
    .upload(caminho, buffer, { contentType: tipoArquivo, upsert: false });
  if (erroUpload) return NextResponse.json({ error: erroUpload.message }, { status: 400 });

  const { error: erroInsert } = await supabase
    .from('orcamento_comprovantes')
    .insert({ orcamento_id: id, arquivo_path: caminho, tipo_pagamento: tipo, valor, data_pagamento: dataPagamento, enviado_por: user.id });
  if (erroInsert) return NextResponse.json({ error: erroInsert.message }, { status: 400 });

  await supabase.from('auditoria').insert({
    acao: 'Enviou comprovante de pagamento',
    detalhe: `${orc.numero}: ${tipo === 'entrada' ? 'Entrada' : 'Integral'} — R$ ${valor.toFixed(2)} (pago em ${dataPagamento.split('-').reverse().join('/')})`,
    alvo_tipo: 'orcamento', alvo_id: id,
    autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role,
  });

  return NextResponse.json({ ok: true });
}

// O dono confere e confirma: marca o comprovante como verificado, atualiza o valor pago
// e o status de pagamento do orçamento (mesmo padrão já usado para o pagamento ao prestador).
export async function PATCH(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const id = params.id;
  const { comprovante_id, valor: digitado } = await req.json();
  const admin = createAdminClient(); // a conta a receber só o dono lê; quem confirma pode ser da equipe

  const [{ data: orc }, { data: comps }, { data: totalCru }] = await Promise.all([
    supabase.from('orcamentos').select('numero, data_deposito, valor_pago').eq('id', id).single(),
    supabase.from('orcamento_comprovantes').select('id, valor, data_pagamento, verificado').eq('orcamento_id', id),
    admin.rpc('total_orcamento_interno', { p_id: id }),
  ]);
  const total = Number(totalCru) || 0;
  if (!total) return NextResponse.json({ error: 'Não consegui ler o total deste orçamento. Tente de novo.' }, { status: 500 });
  const enviado = (comps || []).find((c) => c.id === comprovante_id);
  if (!orc || !enviado) return NextResponse.json({ error: 'comprovante não encontrado' }, { status: 404 });
  if (enviado.verificado) return NextResponse.json({ error: 'Este comprovante já foi confirmado. Atualize a tela.' }, { status: 409 });
  const { valor, erro } = valorConferido(digitado, enviado.valor, total);
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });
  const comp = { ...enviado, valor };
  const jaRecebido = Number(orc.valor_pago) || 0;
  const recebido = recebidoComComprovante(comp, comps, jaRecebido, total);
  const situacao = recebido >= total - 0.009 ? 'pago_total' : 'entrada_paga';

  const atualizacao = {
    valor_pago: recebido,
    pagamento_cliente_status: situacao,
    pagamento_verificado_por: user.id,
    pagamento_verificado_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  };
  // "Data Depósito" do Controle: vem sozinha da data de pagamento do comprovante confirmado.
  // Só preenche se estiver vazia — nunca apaga o que o dono digitou à mão. Com entrada + saldo,
  // vale o primeiro pagamento confirmado (o da entrada).
  if (comp?.data_pagamento && !orc?.data_deposito) atualizacao.data_deposito = comp.data_pagamento;

  const { data: mudou, error: erroOrc } = await admin.from('orcamentos').update(atualizacao).eq('id', id).eq('valor_pago', orc.valor_pago).select('id');
  if (erroOrc) return NextResponse.json({ error: erroOrc.message }, { status: 400 });
  if (!mudou?.length) return NextResponse.json({ error: 'Entrou um pagamento neste orçamento agora mesmo. Atualize a tela e confira de novo.' }, { status: 409 });
  const { error: erroComp } = await supabase.from('orcamento_comprovantes').update({ verificado: true, valor }).eq('id', comp.id);
  if (erroComp) return NextResponse.json({ error: erroComp.message }, { status: 400 });
  // só quando entrou dinheiro novo: comprovante de um pagamento já baixado não pode derrubar o boleto do saldo
  if (recebido > jaRecebido) {
    const { data: conta } = await admin.from('lancamentos').select('id').eq('orcamento_id', id).eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').maybeSingle();
    if (conta) await cancelarAbertas(admin, conta.id);
  }

  await supabase.from('auditoria').insert({
    acao: 'Confirmou pagamento do cliente',
    detalhe: `${orc?.numero || ''}: ${situacao === 'pago_total' ? 'Pago integral' : 'Entrada'} — R$ ${recebido.toFixed(2)}${valor !== Number(enviado.valor) ? ` (comprovante corrigido de R$ ${Number(enviado.valor || 0).toFixed(2)} para R$ ${valor.toFixed(2)})` : ''}`,
    alvo_tipo: 'orcamento', alvo_id: id,
    autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role,
  });

  return NextResponse.json({ ok: true, somou: recebido > jaRecebido });
}
