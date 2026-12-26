import { logErro } from './logErro.js';
import { asaas } from '@/lib/asaas';
import { hojeSP, somarDias } from '@/lib/lancamentos';
import { cancelarAbertas } from '@/lib/baixaCobranca';
import { natureza, decidir, numeroNaDescricao } from '@/lib/conciliacao';

export const URL_AVISO = 'https://app.fixinreformas.com/api/webhooks/asaas';

async function extrato(desde, ate) {
  const todos = [];
  for (let offset = 0; offset < 5000; offset += 100) { // shortcut: até 5.000 linhas por busca, aumentar se a conta passar disso em uma semana
    const r = await asaas(`/financialTransactions?startDate=${desde}&finishDate=${ate}&limit=100&offset=${offset}&order=asc`);
    todos.push(...(r?.data || []));
    if (!r?.hasMore) return todos;
  }
  throw new Error('extrato grande demais para uma busca');
}

const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// Acha a cobrança (ou o Pix do PDF) que gerou o pagamento e a conta a receber dela.
async function achar(admin, mov) {
  const cob = async (id) => ok(await admin.from('cobrancas').select('*').eq('externo_id', id).eq('provedor', 'asaas').maybeSingle());
  const pix = async (id) => ok(await admin.from('orcamento_pix_estatico').select('*').or(`asaas_qr_id.eq.${id},asaas_payment_id.eq.${id}`).limit(1))[0];
  const doOrcamento = async (id) => ok(await admin.from('lancamentos').select('*').eq('orcamento_id', id).eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').maybeSingle());
  const temId = /^[\w-]+$/.test(mov.payment_id || '');
  const c = temId ? await cob(mov.payment_id) : null;
  let p = !temId || c ? null : await pix(mov.payment_id);
  if (temId && !c && !p) { // QR estático: o pagamento nasce no Asaas e só ele sabe de qual QR veio
    const real = await asaas(`/payments/${mov.payment_id}`);
    const qr = real?.pixQrCodeId;
    if (qr && /^[\w-]+$/.test(qr)) p = await pix(qr);
    if (real?.description) mov.descricao = String(real.description).slice(0, 300); // a da cobrança diz mais que a do extrato
    const ref = real?.externalReference;
    // conta citada na própria cobrança do Asaas, sem depender de QR
    if (!p && /^[0-9a-f-]{36}$/i.test(ref || '')) {
      const direto = ok(await admin.from('lancamentos').select('*').or(`id.eq.${ref},orcamento_id.eq.${ref}`).eq('tipo', 'receber').neq('status', 'cancelado').limit(1))[0] || null;
      if (direto) return { cobranca_id: null, pix_id: null, esperado: real.value, jaBaixado: false, lanc: direto, explicado: await explicado(admin, direto) };
    }
  }
  if (!c && !p) {
    const numero = numeroNaDescricao(mov.descricao);
    if (!numero) return null;
    const orc = ok(await admin.from('orcamentos').select('id').eq('numero', numero).maybeSingle());
    if (!orc) return null;
    const lanc = await doOrcamento(orc.id);
    const falta = lanc ? Math.round((lanc.valor - lanc.valor_pago) * 100) / 100 : 0;
    const metade = lanc && Math.abs(mov.valor - lanc.valor / 2) < 0.01;
    return { cobranca_id: null, pix_id: null, esperado: metade ? mov.valor : falta, jaBaixado: false, lanc, explicado: lanc ? await explicado(admin, lanc) : 0 };
  }
  const lanc = c
    ? ok(await admin.from('lancamentos').select('*').eq('id', c.lancamento_id).maybeSingle())
    : await doOrcamento(p.orcamento_id);
  const jaBaixado = c ? ['aprovado', 'no_caixa'].includes(c.status) : p.status === 'pago' && !!lanc && Number(lanc.valor_pago) >= Number(p.valor);
  return { cobranca_id: c?.id || null, pix_id: p?.id || null, esperado: (c || p).valor, jaBaixado, lanc, explicado: lanc ? await explicado(admin, lanc) : 0 };
}

// Quanto do valor pago desta conta já veio de cobrança conhecida. O que passar disso foi registrado à mão.
async function explicado(admin, lanc) {
  const [cobs, pixs, exts] = await Promise.all([
    admin.from('cobrancas').select('valor').eq('lancamento_id', lanc.id).in('status', ['aprovado', 'no_caixa']),
    lanc.orcamento_id ? admin.from('orcamento_pix_estatico').select('valor').eq('orcamento_id', lanc.orcamento_id).eq('status', 'pago') : { data: [] },
    admin.from('asaas_extrato').select('valor').eq('lancamento_id', lanc.id).eq('somou', true).is('cobranca_id', null).is('pix_id', null),
  ]);
  return [cobs, pixs, exts].flatMap(ok).reduce((a, x) => a + Number(x.valor), 0);
}

export async function conciliar(admin, id, lancamentoId, somar, quem) {
  const r = ok(await admin.rpc('conciliar_asaas', { p_id: id, p_lancamento: lancamentoId, p_somar: somar, p_quem: quem }));
  if (r === 'baixado') await cancelarAbertas(admin, lancamentoId);
  return r;
}

// Busca o extrato e resolve o que ainda não foi visto. Pode rodar quantas vezes quiser.
// Na primeira vez nada recebe baixa sozinho: o que é do passado fica para o dono confirmar.
export async function sincronizar(admin) {
  const estado = ok(await admin.from('asaas_conciliacao').select('*').eq('id', 1).single());
  const hoje = hojeSP();
  const primeiraVez = !estado.ultima_em;
  // volta 7 dias além da última vez que deu certo: se ficar parado, recupera tudo o que perdeu
  const desde = primeiraVez ? somarDias(hoje, -120) : somarDias(new Date(estado.ultima_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), -7);
  const contagem = { novos: 0, baixas: 0, conferir: 0 };
  try {
    const linhas = await extrato(desde, hoje);
    const vistos = new Set();
    for (let i = 0; i < linhas.length; i += 200) ok(await admin.from('asaas_extrato').select('id').in('id', linhas.slice(i, i + 200).map((x) => String(x.id)))).forEach((x) => vistos.add(x.id));
    for (const x of linhas) {
      if (vistos.has(String(x.id))) continue;
      const mov = { id: String(x.id), data: String(x.date).slice(0, 10), tipo: String(x.type || ''), valor: Math.round(Number(x.value) * 100) / 100, descricao: String(x.description || '').slice(0, 300) || null, payment_id: x.paymentId || null, transfer_id: x.transferId || null };
      const n = natureza(mov);
      let achado = null, d = { situacao: 'neutro' };
      if (n === 'devolucao') { achado = await achar(admin, mov); d = { situacao: 'conferir', motivo: 'O Asaas devolveu ou estornou este pagamento.' }; }
      if (n === 'entrada') { achado = await achar(admin, mov); d = decidir(mov, achado, { primeiraVez }); }
      // grava como "confirmar" e só vira "conciliado" pela função do banco: se cair no meio, a linha não se perde
      const automatico = d.situacao === 'conciliado';
      const gravou = ok(await admin.from('asaas_extrato').upsert({ ...mov, situacao: automatico ? 'confirmar' : d.situacao, motivo: automatico ? 'Cobrança encontrada, valor certo.' : d.motivo || null, lancamento_id: achado?.lanc?.id || null, cobranca_id: achado?.cobranca_id || null, pix_id: achado?.pix_id || null }, { onConflict: 'id', ignoreDuplicates: true }).select('id'));
      if (!gravou.length) continue; // outra conferência rodando ao mesmo tempo já cuidou desta linha
      contagem.novos += 1;
      if (automatico) {
        try { if (await conciliar(admin, mov.id, achado.lanc.id, d.somar, 'Conciliação automática') === 'baixado') contagem.baixas += 1; }
        catch (e) { contagem.conferir += 1; await admin.from('asaas_extrato').update({ situacao: 'conferir', motivo: String(e.message).slice(0, 200) }).eq('id', mov.id); }
      } else if (d.situacao !== 'neutro') contagem.conferir += 1;
    }
    // cancelamento que falhou na hora: tenta de novo, para o cliente não pagar duas vezes
    for (const id of ok(await admin.rpc('contas_com_sobra')) || []) await cancelarAbertas(admin, id);
    const [saldo, avisos] = await Promise.all([asaas('/finance/balance'), asaas('/webhooks?limit=100')]);
    const w = (avisos?.data || []).find((a) => a.url === URL_AVISO);
    ok(await admin.from('asaas_conciliacao').update({ ultima_em: new Date().toISOString(), saldo: saldo?.balance ?? null, aviso: !w || w.enabled === false ? 'desligado' : w.interrupted ? 'parado' : 'ligado', erro: null }).eq('id', 1).select('id'));
    return contagem;
  } catch (e) {
    logErro('lib/conciliacaoAsaas', e);
    await admin.from('asaas_conciliacao').update({ erro: String(e.message).slice(0, 200) }).eq('id', 1);
    throw e;
  }
}
