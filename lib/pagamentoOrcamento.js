import { logErro } from './logErro.js';
// Pagamento do orçamento pelo link/QR do PDF. O PDF guarda só um endereço fixo (/pagar/<token>);
// a cobrança do Asaas é criada aqui, na hora de abrir, para nunca ficar vencida nem duplicada.
import { asaas, asaasConfigurado } from '@/lib/asaas';
import { hojeSP, somarDias } from '@/lib/lancamentos';
import { criarLink, infinitePayConfigurado } from '@/lib/infinitepay';
import { pixEstaticoDoOrcamento } from '@/lib/pixEstatico';
import { apagarCobranca } from '@/lib/baixaCobranca';
import { randomUUID } from 'crypto';

export const SITE = 'https://app.fixinreformas.com';
export const MAX_PARCELAS_TIKPAG = 21;
export const MAX_CARTOES_TIKPAG = 3;
// O TikPag leva até 48 horas úteis para pagar o boleto depois de aprovar o cartão: o vencimento é folgado e um boleto aberto há menos de 5 dias não é trocado.
const VENCE_BOLETO_TIKPAG = 30, DIAS_PROCESSANDO = 5;
export const urlPagamento = (token) => `${SITE}/pagar/${token}`;

// Endereço do checkout da TikPag (ex.: https://fixin.tikpag.com.br). Fica em TIKPAG_CHECKOUT_URL.
export function tikpagCheckoutBase() {
  const u = String(process.env.TIKPAG_CHECKOUT_URL || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[a-z0-9.-]+\.tikpag\.com\.br$/i.test(u) ? u : null;
}
// Monta o link do checkout TikPag com o boleto (PDF) e o Pix copia e cola.
export function linkTikpag(dados) {
  const base = tikpagCheckoutBase();
  if (!base || !dados) return null;
  const q = [];
  if (dados.boletoUrl) q.push('b=' + encodeURIComponent(dados.boletoUrl));
  if (dados.pix) q.push('pix=' + encodeURIComponent(dados.pix));
  if (!q.length && dados.linhaDigitavel) return `${base}/checkout/b/${String(dados.linhaDigitavel).replace(/\D/g, '')}`;
  return q.length ? `${base}/checkout/?${q.join('&')}` : null;
}

// Texto que aparece no comprovante do cartão (item do link) e fica salvo em cobrancas.observacao:
// nº do orçamento + endereço + id do orçamento, para achar a venda no extrato e no banco.
export function textoComprovante(o, sufixo = '', max = 200) {
  const fixo = ` | ${o.id}`;
  const corpo = `Orçamento nº ${o.numero} | ${o.imobiliaria ? o.imobiliaria + ' | ' : ''}${o.endereco || ''}${sufixo ? ' |' + sufixo : ''}`;
  return corpo.slice(0, Math.max(20, max - fixo.length)) + fixo;
}

export const MAX_PARTES = 2;
export const MIN_PARTE = 100;
// Quanto este link/QR deve cobrar agora (tudo, ou 50% se o dono negociou entrada).
export function calcularAlvo(o, l) {
  const restante = Math.round((Number(l.valor) - Number(l.valor_pago || 0)) * 100) / 100;
  const entrada = !!o.parcelado_negociado && Number(l.valor_pago || 0) === 0;
  const alvo = entrada ? Math.round((Number(l.valor) / 2) * 100) / 100 : restante;
  const parcela = entrada ? 'entrada' : (Number(l.valor_pago || 0) > 0 ? 'saldo' : 'total');
  return { restante, entrada, alvo, parcela };
}

// Devolve { estado, ... }. estado: 'indisponivel' | 'aguardando_aprovacao' | 'em_conferencia' | 'processando' | 'pago' | 'ok'
// tikpag: o cliente clicou em parcelar. Só aí nasce o boleto exclusivo do TikPag, que não aparece em nenhum outro lugar: boleto pago = TikPag, Pix pago = à vista.
export async function dadosPagamento(admin, token, { tikpag = false } = {}) {
  const { data: o } = await admin.from('orcamentos').select('id, numero, endereco, status, cliente_id, parcelado_negociado').eq('pagar_token', token).maybeSingle();
  if (!o) {
    // pré-orçamento da Renova (RV-ORC): o QR do PDF já existe, mas o pagamento só abre depois que for aprovado
    const { data: rv } = await admin.from('rv_orcamentos').select('codigo, endereco, orcamento_id').eq('pagar_token', token).is('orcamento_id', null).maybeSingle();
    return rv ? { numero: rv.codigo, endereco: rv.endereco, estado: 'aguardando_aprovacao' } : { estado: 'indisponivel' };
  }
  const base = { numero: o.numero, endereco: o.endereco };
  const { data: cli } = o.cliente_id ? await admin.from('clientes').select('pagamento_provedor, tikpag_habilitado, nome_empresa').eq('id', o.cliente_id).maybeSingle() : { data: null };
  o.imobiliaria = cli?.nome_empresa || '';
  const infinite = cli?.pagamento_provedor === 'infinitepay' && !tikpag;
  const tikpagOk = cli?.tikpag_habilitado !== false;
  if (tikpag && !tikpagOk) return { ...base, estado: 'ok', tikpagOk };
  if (tikpag && !tikpagCheckoutBase()) return { ...base, estado: 'indisponivel' };
  if (infinite ? !infinitePayConfigurado() : !asaasConfigurado()) return { ...base, estado: 'indisponivel' };
  const { data: l } = await admin.from('lancamentos').select('*').eq('orcamento_id', o.id).eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').maybeSingle();
  if (!l) return { ...base, estado: 'aguardando_aprovacao' };
  const restante = Math.round((Number(l.valor) - Number(l.valor_pago || 0)) * 100) / 100;
  if (l.status === 'pago' || restante <= 0) return { ...base, estado: 'pago', valor: Number(l.valor) };
  if (!l.cliente_id) return { ...base, estado: 'indisponivel' };
  // O dinheiro já caiu no Asaas e só espera a conferência do dono: não deixa pagar de novo.
  const { data: caiu } = await admin.from('asaas_extrato').select('id').eq('lancamento_id', l.id).in('situacao', ['confirmar', 'conferir']).gt('valor', 0).limit(1);
  if (caiu?.length) return { ...base, estado: 'em_conferencia' };
  if (asaasConfigurado() && (await pagoNoAsaas(admin, o.id, l.id))) return { ...base, estado: 'em_conferencia' };
  // Padrão: paga tudo à vista. Só se o dono negociou 50% + 50%, o link cobra a entrada e depois o saldo.
  const entrada = o.parcelado_negociado && Number(l.valor_pago || 0) === 0;
  const alvo = entrada ? Math.round((Number(l.valor) / 2) * 100) / 100 : restante;
  const parcela = entrada ? 'entrada' : (Number(l.valor_pago || 0) > 0 ? 'saldo' : 'total');
  const faltaDepois = entrada ? Math.round((Number(l.valor) - alvo) * 100) / 100 : 0;

  const hoje = hojeSP();
  const recente = (c) => !!c.aberto_em && Date.now() - new Date(c.aberto_em).getTime() < DIAS_PROCESSANDO * 864e5;
  const { data: tiks } = await admin.from('cobrancas').select('*').eq('lancamento_id', l.id).eq('tipo_cobranca', 'TIKPAG').in('status', ['pendente', 'vencida']);
  const tikAberto = (tiks || []).find(recente)?.aberto_em || null;
  if (infinite) {
    // InfinitePay: um link por cobrança (Pix ou cartão até 12x); a taxa do parcelamento é repassada ao cliente pela InfinitePay.
    try {
      const { data: abertasI } = await admin.from('cobrancas').select('*').eq('lancamento_id', l.id).eq('provedor', 'infinitepay').eq('status', 'pendente');
      // Pagamento dividido escolhido pelo cliente: várias partes abertas que somam o que falta
      const vivas = (abertasI || []).filter((x) => x.vencimento >= hoje).sort((a, b) => a.criado_em > b.criado_em ? 1 : -1);
      const somaVivas = Math.round(vivas.reduce((t, x) => t + Number(x.valor), 0) * 100) / 100;
      if (vivas.length > 1 && Math.abs(somaVivas - restante) < 0.02) {
        return { ...base, estado: 'ok', provedor: 'infinitepay', tikpagOk, valor: restante, parcela, faltaDepois: 0, valorTotal: Number(l.valor), vencimento: vivas[0].vencimento, alvoTotal: alvo, partes: vivas.map((x) => ({ valor: Number(x.valor), url: x.url })) };
      }
      let c = (abertasI || []).find((x) => x.vencimento >= hoje && Math.abs(Number(x.valor) - alvo) < 0.005);
      if (!c) {
        for (const x of abertasI || []) await admin.from('cobrancas').update({ status: 'cancelada', atualizado_em: new Date().toISOString() }).eq('id', x.id);
        const orderNsu = randomUUID();
        const url = await criarLink({ orderNsu, valor: alvo, descricao: textoComprovante(o, entrada ? ' entrada 50%' : parcela === 'saldo' ? ' saldo' : '', 120), redirectUrl: urlPagamento(token), webhookUrl: `${SITE}/api/webhooks/infinitepay` });
        const vencimento = somarDias(hoje, 3);
        const { data: ins, error } = await admin.from('cobrancas').insert({ lancamento_id: l.id, provedor: 'infinitepay', parcela, valor: alvo, externo_id: orderNsu, url, tipo_cobranca: 'LINK', vencimento, observacao: textoComprovante(o, entrada ? ' entrada 50%' : parcela === 'saldo' ? ' saldo' : '') }).select('*').single();
        if (error) throw new Error('não salvou');
        c = ins;
      }
      return { ...base, estado: 'ok', provedor: 'infinitepay', tikpagOk, valor: alvo, parcela, faltaDepois, saldoVence: l.vencimento, valorTotal: Number(l.valor), vencimento: c.vencimento, linkPagamento: c.url, alvoTotal: alvo };
    } catch (e) { console.error('[pagamento infinitepay]', e?.message); return { ...base, estado: 'indisponivel', erro: e?.message || 'erro desconhecido' }; }
  }
  const comum = { ...base, estado: 'ok', tikpagOk: tikpagOk && alvo >= 5, tikAberto, valor: alvo, parcela, faltaDepois, saldoVence: l.vencimento, valorTotal: Number(l.valor) };
  if (!tikpag && tikpagOk && tikpagCheckoutBase()) {
    // À vista: o mesmo Pix do PDF. O parcelado sai pelo botão do TikPag, que cria o boleto na hora.
    return { ...comum, pix: await pixEstaticoDoOrcamento(admin, { id: o.id, numero: o.numero, endereco: o.endereco, imobiliaria: o.imobiliaria }, alvo) };
  }
  const tipo = tikpag ? 'TIKPAG' : 'BOLETO';
  const buscar = async () => (await admin.from('cobrancas').select('*').eq('lancamento_id', l.id).eq('provedor', 'asaas').eq('tipo_cobranca', tipo).in('status', ['pendente', 'vencida'])).data || [];
  const serve = (c) => Math.abs(Number(c.valor) - alvo) < 0.005 && (c.vencimento >= hoje || recente(c));
  const abertas = await buscar();
  let cob = abertas.find(serve);
  // o valor mudou depois que o cliente abriu o TikPag: o cartão pode estar aprovado, então o boleto dele fica de pé
  if (!cob && abertas.some(recente)) return { ...base, estado: 'processando' };
  try {
    if (!cob) {
      // vencida ou com valor antigo: cancela para não cobrar duas vezes. Se o Asaas não deixar, ela pode ter acabado de ser paga: não cria outra.
      for (const c of abertas) if (!(await apagarCobranca(admin, c))) throw new Error('a cobrança anterior não pôde ser cancelada');
      const { data: cliente } = await admin.from('clientes').select('id, nome, nome_empresa, email, cnpj, asaas_customer_id').eq('id', l.cliente_id).single();
      const { garantirClienteAsaas } = await import('@/lib/asaas');
      // Imobiliária sem CNPJ cadastrado: o boleto (que a TikPag paga no cartão) sai no CNPJ da própria FixIn, que é quem recebe.
      const docCli = String(cliente.cnpj || '').replace(/\D/g, '');
      const customer = cliente.asaas_customer_id || docCli.length === 14 || docCli.length === 11
        ? await garantirClienteAsaas(admin, cliente)
        : await clienteAsaasDaFixin();
      const vencimento = somarDias(hoje, tikpag ? VENCE_BOLETO_TIKPAG : 3);
      const novo = await asaas('/payments', { method: 'POST', body: { customer, billingType: 'BOLETO', value: alvo, dueDate: vencimento, description: textoComprovante(o, entrada ? ' entrada 50%' : parcela === 'saldo' ? ' saldo' : '').slice(0, 500), externalReference: l.id } });
      const { data: ins, error } = await admin.from('cobrancas').insert({ lancamento_id: l.id, provedor: 'asaas', parcela, valor: alvo, externo_id: novo.id, url: tikpag ? urlPagamento(token) : novo.invoiceUrl, tipo_cobranca: tipo, vencimento, observacao: textoComprovante(o), aberto_em: tikpag ? new Date().toISOString() : null }).select('*').single();
      if (error) { try { await asaas(`/payments/${novo.id}`, { method: 'DELETE' }); } catch (e) { logErro('lib/pagamentoOrcamento', e); } cob = error.code === '23505' ? (await buscar()).find(serve) : null; if (!cob) throw new Error('não salvou'); } // 23505: outro clique criou o boleto primeiro, usa o dele
      else cob = ins;
    } else if (tikpag && cob.vencimento >= hoje) await admin.from('cobrancas').update({ aberto_em: new Date().toISOString() }).eq('id', cob.id); // guarda quando o cliente abriu o TikPag
    const [pix, linha, pg] = await Promise.all([
      asaas(`/payments/${cob.externo_id}/pixQrCode`).catch(() => null),
      asaas(`/payments/${cob.externo_id}/identificationField`).catch(() => null),
      asaas(`/payments/${cob.externo_id}`),
    ]);
    if (['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(pg.status)) return { ...base, estado: 'em_conferencia' }; // pago, e o aviso ainda não chegou aqui
    if (pg.deleted) { await admin.from('cobrancas').update({ status: 'cancelada', atualizado_em: new Date().toISOString() }).eq('id', cob.id); throw new Error('a cobrança foi apagada no Asaas, tente de novo'); }
    return { ...comum, vencimento: cob.vencimento, faturaUrl: cob.url, pix: pix?.payload || null, pixImagem: pix?.encodedImage || null, linhaDigitavel: linha?.identificationField || null, boletoUrl: pg?.bankSlipUrl || null };
  } catch (e) {
    console.error('[pagamento asaas]', e?.message);
    return { ...base, estado: 'indisponivel', erro: e?.message || 'erro desconhecido' };
  }
}

// O aviso do Asaas pode atrasar ou falhar: antes de cobrar, pergunta a ele se algum Pix ou boleto aberto já foi pago.
async function pagoNoAsaas(admin, orcamentoId, lancamentoId) {
  const [{ data: pixs }, { data: cobs }] = await Promise.all([
    admin.from('orcamento_pix_estatico').select('asaas_qr_id').eq('orcamento_id', orcamentoId).eq('status', 'ativo'),
    admin.from('cobrancas').select('externo_id').eq('lancamento_id', lancamentoId).eq('provedor', 'asaas').in('status', ['pendente', 'vencida']),
  ]);
  const ids = [...(pixs || []).map((p) => p.asaas_qr_id), ...(cobs || []).map((c) => c.externo_id)].filter((id) => String(id).startsWith('pay_')).slice(0, 5);
  const pags = await Promise.all(ids.map((id) => asaas(`/payments/${id}`).catch(() => null)));
  return pags.some((p) => ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(p?.status));
}

const CNPJ_FIXIN = '62981377000126';
async function clienteAsaasDaFixin() {
  const achados = await asaas(`/customers?cpfCnpj=${CNPJ_FIXIN}&limit=1`).catch(() => null);
  if (achados?.data?.[0]?.id) return achados.data[0].id;
  const c = await asaas('/customers', { method: 'POST', body: { name: 'FixIn Reformas', cpfCnpj: CNPJ_FIXIN, notificationDisabled: true } });
  return c.id;
}
