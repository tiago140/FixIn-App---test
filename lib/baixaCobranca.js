import { logErro } from './logErro.js';
import { avisarPrestadorOS } from '@/lib/ordens';
import { asaas, asaasConfigurado } from '@/lib/asaas';

// Apaga uma cobrança no Asaas e marca como cancelada aqui. Se o Asaas recusar (ex.: acabou de ser paga), não mexe e devolve false.
export async function apagarCobranca(admin, c) {
  try { await asaas(`/payments/${c.externo_id}`, { method: 'DELETE' }); }
  catch (e) { if (e?.status !== 404) { logErro('lib/baixaCobranca', e); return false; } }
  await admin.from('cobrancas').update({ status: 'cancelada', atualizado_em: new Date().toISOString() }).eq('id', c.id).in('status', ['pendente', 'vencida']);
  return true;
}

// Cancela no Asaas os Pix do PDF que continuam abertos. Devolve false se algum não pôde ser cancelado.
export async function cancelarPixs(admin, orcamentoId) {
  const { data: pixs, error } = await admin.from('orcamento_pix_estatico').select('id, asaas_qr_id').eq('orcamento_id', orcamentoId).eq('status', 'ativo');
  if (error) return false;
  let tudo = true;
  for (const p of pixs || []) {
    try { await asaas(p.asaas_qr_id.startsWith('pay_') ? `/payments/${p.asaas_qr_id}` : `/pix/qrCodes/static/${p.asaas_qr_id}`, { method: 'DELETE' }); }
    catch (e) { if (e?.status !== 404) { logErro('lib/baixaCobranca', e); tudo = false; continue; } }
    await admin.from('orcamento_pix_estatico').update({ status: 'cancelado' }).eq('id', p.id).eq('status', 'ativo');
  }
  return tudo;
}

// Entrou dinheiro nesta conta (ou ela foi cancelada): o boleto do TikPag, a cobrança e o Pix do PDF que continuam abertos cobrariam de novo. Cancela todos no Asaas.
// O link da InfinitePay não tem como ser cancelado; as partes de um pagamento dividido só saem quando a conta encerra. Devolve false se sobrou algo.
export async function cancelarAbertas(admin, lancamentoId) {
  if (!asaasConfigurado()) return true;
  try {
    const { data: l } = await admin.from('lancamentos').select('id, orcamento_id, tipo, status').eq('id', lancamentoId).maybeSingle();
    if (l?.tipo !== 'receber') return true;
    const { data: cobs, error } = await admin.from('cobrancas').select('id, provedor, externo_id').eq('lancamento_id', l.id).in('status', ['pendente', 'vencida']);
    let tudo = !error;
    for (const c of cobs || []) {
      if (c.provedor === 'asaas') tudo = (await apagarCobranca(admin, c)) && tudo;
      else if (['pago', 'cancelado'].includes(l.status)) await admin.from('cobrancas').update({ status: 'cancelada', atualizado_em: new Date().toISOString() }).eq('id', c.id).eq('status', 'pendente');
    }
    return (!l.orcamento_id || (await cancelarPixs(admin, l.orcamento_id))) && tudo;
  } catch (e) { logErro('lib/baixaCobranca', e); return false; }
}

const dia = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? String(d).slice(0, 10) : null);

// Dá baixa num pagamento já conferido no provedor: de uma cobrança ou do Pix do PDF. O banco garante que conta uma vez só e grava o aviso ao dono.
// Erro do banco sobe para quem chamou: o aviso responde com falha e o provedor manda de novo.
export async function darBaixa(admin, { cobranca = null, pix = null, pagamentoId = null, novoStatus, origem, data: pagoEm = null }) {
  const { data, error } = await admin.rpc('baixar_pagamento', { p_cobranca: cobranca?.id || null, p_pix: pix?.id || null, p_status: novoStatus, p_payment: pagamentoId, p_origem: origem, p_data: dia(pagoEm) });
  if (error) throw new Error(error.message);
  const l = data.lancamento_id ? (await admin.from('lancamentos').select('*').eq('id', data.lancamento_id).single()).data : null;
  if (!l || ['conta_cancelada', 'conferir'].includes(data.r)) return data.r;
  // aviso repetido só refaz o cancelamento de conta quitada: numa entrada, o boleto aberto já é o do saldo
  if (!['ja_baixado', 'duplicado'].includes(data.r) || l.status === 'pago') await cancelarAbertas(admin, l.id);
  if (['ja_baixado', 'duplicado'].includes(data.r)) return data.r;
  const valor = Number(data.valor), ref = cobranca?.observacao || null;
  // Amarra à conta a receber: a referência do comprovante (nº do orçamento | endereço | id) vai para a observação do lançamento.
  if (cobranca?.observacao) {
    const nota = `${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · recebido R$ ${valor.toFixed(2)} (${origem}) · ${ref}`;
    await admin.from('lancamentos').update({ observacao: [l.observacao, nota].filter(Boolean).join('\n').slice(-2000) }).eq('id', l.id);
  }
  // Avisa o prestador da obra (mensagem no app + e-mail + push) com a mesma referência. Só na InfinitePay, como sempre foi.
  if (l.orcamento_id && origem === 'InfinitePay') {
    try {
      const { data: ordens } = await admin.from('ordens_servico').select('*').eq('orcamento_id', l.orcamento_id).not('status', 'in', '("cancelada","recusada")');
      const texto = `Pagamento do cliente ${l.status === 'pago' ? 'quitado' : 'recebido'}: R$ ${valor.toFixed(2).replace('.', ',')}. Ref.: ${ref || l.descricao}`;
      for (const os of ordens || []) {
        await admin.from('os_mensagens').insert({ os_id: os.id, lado: 'equipe', autor_nome: 'FixIn (automático)', texto });
        await avisarPrestadorOS(os, 'mensagem', texto);
      }
    } catch (e) { logErro('lib/baixaCobranca', e); }
  }
  return data.r;
}
