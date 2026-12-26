import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { cancelarAbertas } from '@/lib/baixaCobranca';
import { createAdminClient } from '@/lib/supabase/admin';
import { getProfile } from '@/lib/getProfile';
import { hojeSP, dataValida, VALOR_MAXIMO } from '@/lib/lancamentos';

export const dynamic = 'force-dynamic';

// Ações sobre um lançamento: aprovar (contas a pagar), pagar, cancelar, reabrir. Só o DONO.
export async function PATCH(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master' || !profile.dono) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const { data: l } = await supabase.from('lancamentos').select('*').eq('id', params.id).maybeSingle();
  if (!l) return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 });

  // Atribuir prestador a um recebimento: cria (ou atualiza) a conta a pagar ligada ao mesmo orçamento.
  if (b.acao === 'atribuir') {
    if (l.tipo !== 'receber') return NextResponse.json({ error: 'Só dá para atribuir prestador a partir de um valor a receber.' }, { status: 400 });
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const valor = Math.round(Number(String(b.valor).replace(',', '.')) * 100) / 100;
    if (!UUID.test(String(b.prestador_id || ''))) return NextResponse.json({ error: 'Escolha o prestador.' }, { status: 400 });
    if (!(valor > 0) || valor > VALOR_MAXIMO) return NextResponse.json({ error: 'Informe o valor que o prestador cobra.' }, { status: 400 });
    const { data: pr } = await supabase.from('prestadores').select('id, nome').eq('id', b.prestador_id).maybeSingle();
    if (!pr) return NextResponse.json({ error: 'Prestador não encontrado.' }, { status: 400 });
    let ok = false;
    if (l.orcamento_id) {
      // grava no orçamento; o banco cria/atualiza a conta a pagar sozinho
      const { error } = await supabase.from('orcamentos').update({ prestador_id: pr.id, valor_combinado_prestador: valor }).eq('id', l.orcamento_id);
      ok = !error;
    } else {
      const { error } = await supabase.from('lancamentos').insert({ tipo: 'pagar', descricao: `Prestador — ${l.descricao}`, categoria: 'Prestadores', valor, vencimento: l.vencimento, origem: 'manual', cliente_id: l.cliente_id, prestador_id: pr.id, criado_por: user.id });
      ok = !error;
    }
    if (!ok) return NextResponse.json({ error: 'Não foi possível atribuir o prestador.' }, { status: 400 });
    try { await supabase.from('auditoria').insert({ acao: 'Prestador atribuído', detalhe: `${pr.nome} · R$ ${valor.toFixed(2)} · ${l.descricao}`, alvo_tipo: 'lancamento', alvo_id: l.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role }); } catch (e) { logErro('api/lancamentos/[id]', e); }
    return NextResponse.json({ ok: true });
  }

  // Pagamento negociado em 50% + 50%: só quando o dono combina com o cliente. Padrão é à vista (100%).
  if (b.acao === 'negociar') {
    if (l.tipo !== 'receber' || !l.orcamento_id) return NextResponse.json({ error: 'Só vale para um valor a receber de orçamento.' }, { status: 400 });
    if (!['previsto', 'aprovado'].includes(l.status)) return NextResponse.json({ error: 'Este valor não está em aberto.' }, { status: 400 });
    const ativo = b.ativo === true;
    if (!ativo && Number(l.valor_pago || 0) > 0) return NextResponse.json({ error: 'Já houve pagamento: não dá para voltar para à vista.' }, { status: 400 });
    if (ativo && Number(l.valor_pago || 0) > 0) return NextResponse.json({ error: 'A entrada já foi recebida.' }, { status: 400 });
    if (ativo && !dataValida(b.saldo_vencimento)) return NextResponse.json({ error: 'Informe até quando o saldo (50%) vence.' }, { status: 400 });
    const { data: abertas } = await supabase.from('cobrancas').select('id').eq('lancamento_id', l.id).eq('status', 'pendente');
    if (abertas && abertas.length) return NextResponse.json({ error: 'Cancele a cobrança em aberto antes de mudar a forma de pagamento.' }, { status: 400 });
    const { error: e1 } = await supabase.from('orcamentos').update({ parcelado_negociado: ativo }).eq('id', l.orcamento_id);
    if (e1) return NextResponse.json({ error: 'Não foi possível salvar.' }, { status: 400 });
    if (ativo) await supabase.from('lancamentos').update({ vencimento: b.saldo_vencimento, atualizado_em: new Date().toISOString() }).eq('id', l.id);
    try { await supabase.from('auditoria').insert({ acao: ativo ? 'Pagamento negociado 50% + 50%' : 'Pagamento voltou para à vista', detalhe: `${l.descricao}${ativo ? ` · saldo vence ${b.saldo_vencimento}` : ''}`, alvo_tipo: 'lancamento', alvo_id: l.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role }); } catch (e) { logErro('api/lancamentos/[id]', e); }
    return NextResponse.json({ ok: true });
  }

  const agora = new Date().toISOString();
  let campos = { atualizado_em: agora };
  let rotulo = '';

  if (b.acao === 'aprovar') {
    if (l.tipo !== 'pagar' || l.status !== 'previsto') return NextResponse.json({ error: 'Só uma conta a pagar prevista pode ser aprovada.' }, { status: 400 });
    campos = { ...campos, status: 'aprovado', aprovado_por: user.id, aprovado_em: agora };
    rotulo = 'Conta a pagar aprovada';
  } else if (b.acao === 'pagar') {
    if (!['previsto', 'aprovado'].includes(l.status)) return NextResponse.json({ error: 'Este lançamento não está em aberto.' }, { status: 400 });
    if (l.tipo === 'pagar' && l.status !== 'aprovado') return NextResponse.json({ error: 'Aprove a conta a pagar antes de marcar como paga.' }, { status: 400 });
    const valorPago = b.valor === undefined || b.valor === '' ? Number(l.valor) : Math.round(Number(String(b.valor).replace(',', '.')) * 100) / 100;
    if (!(valorPago > 0) || valorPago > VALOR_MAXIMO) return NextResponse.json({ error: 'Informe um valor válido.' }, { status: 400 });
    const data = b.data || hojeSP();
    if (!dataValida(data)) return NextResponse.json({ error: 'Data inválida.' }, { status: 400 });
    const total = Math.min(Number(l.valor), Number(l.valor_pago || 0) + valorPago);
    campos = { ...campos, valor_pago: total, data_pagamento: data, status: total >= Number(l.valor) ? 'pago' : l.status };
    rotulo = total >= Number(l.valor) ? 'Lançamento pago' : 'Pagamento parcial registrado';
  } else if (b.acao === 'cancelar') {
    if (!['previsto', 'aprovado'].includes(l.status)) return NextResponse.json({ error: 'Só dá para cancelar um lançamento em aberto.' }, { status: 400 });
    campos = { ...campos, status: 'cancelado' };
    rotulo = 'Lançamento cancelado';
  } else if (b.acao === 'reabrir') {
    if (!['pago', 'cancelado'].includes(l.status)) return NextResponse.json({ error: 'Este lançamento já está em aberto.' }, { status: 400 });
    campos = { ...campos, status: 'previsto', valor_pago: 0, data_pagamento: null, aprovado_por: null, aprovado_em: null };
    rotulo = 'Lançamento reaberto';
  } else {
    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  }

  if (l.tipo === 'receber' && ['pagar', 'reabrir'].includes(b.acao)) {
    // conta e orçamento juntos, recusando se um pagamento entrou enquanto a tela estava aberta
    const { error } = await createAdminClient().rpc('ajustar_recebido', { p_lancamento: l.id, p_antes: l.valor_pago, p_pago: campos.valor_pago, p_data: campos.data_pagamento });
    if (error) return NextResponse.json({ error: `Não foi possível salvar: ${error.message}.` }, { status: 409 });
  } else {
    const { data: mudou, error } = await supabase.from('lancamentos').update(campos).eq('id', l.id).eq('valor_pago', l.valor_pago).eq('status', l.status).select('id');
    if (error) return NextResponse.json({ error: 'Não foi possível salvar.' }, { status: 400 });
    if (!mudou?.length) return NextResponse.json({ error: 'Este lançamento mudou agora mesmo. Atualize a tela.' }, { status: 409 });
  }
  if (['pagar', 'cancelar'].includes(b.acao) && l.tipo === 'receber') await cancelarAbertas(createAdminClient(), l.id);
  try { await supabase.from('auditoria').insert({ acao: rotulo, detalhe: `${l.descricao} · R$ ${Number(l.valor).toFixed(2)}`, alvo_tipo: 'lancamento', alvo_id: l.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role }); } catch (e) { logErro('api/lancamentos/[id]', e); }
  return NextResponse.json({ ok: true });
}
