// Números do painel analítico do dono. Tudo calculado sobre os orçamentos FECHADOS (aprovado, em execução, finalizado).
//  - Cliente paga   = total do orçamento (valor base + margem)
//  - Prestador      = valor base = mão de obra + material (sem margem)
//  - Margem bruta   = cliente paga - prestador (o que não vai para o prestador)
//  - Comissão imob. = % sobre o total (10% se não definido)
//  - Lucro antes da equipe = margem bruta - comissão da imobiliária
//  - Comissão equipe= % (10% se não definido) SOBRE O LUCRO antes da equipe (nunca negativa)
//  - Caixa livre    = lucro antes da equipe - comissão da equipe
import { ESTAGIOS_APROVADO } from '@/lib/painel';

const pct = (v) => (v != null && v !== '' ? Number(v) : 10);
export const baseDoOrcamento = (o) => (o.orcamento_itens || []).reduce((a, it) => a + (Number(it.mo) || 0) + (Number(it.ma) || 0), 0);

export function contaDoOrcamento(o) {
  const receita = Number(o.total) || 0;
  const prestador = baseDoOrcamento(o);
  const margem = receita - prestador;
  const imob = (receita * pct(o.comissao_percentual)) / 100;
  const lucroAntes = margem - imob;
  const equipe = (Math.max(0, lucroAntes) * pct(o.comissao_equipe_percentual)) / 100;
  const sobra = lucroAntes - equipe;
  const pago = Math.min(Number(o.valor_pago) || 0, receita);
  const fracao = receita > 0 ? pago / receita : 0;
  return { receita, prestador, margem, imob, lucroAntes, equipe, sobra, pago, sobraRealizada: sobra * fracao, pctImob: pct(o.comissao_percentual), pctEquipe: pct(o.comissao_equipe_percentual) };
}

const zero = () => ({ qtd: 0, receita: 0, prestador: 0, margem: 0, imob: 0, lucroAntes: 0, equipe: 0, sobra: 0, recebido: 0, sobraRealizada: 0 });
const somar = (acc, c) => { acc.qtd += 1; for (const k of ['receita', 'prestador', 'margem', 'imob', 'lucroAntes', 'equipe', 'sobra', 'sobraRealizada']) acc[k] += c[k]; acc.recebido += c.pago; return acc; };
const pctDe = (a, b) => (b > 0 ? (a / b) * 100 : null);

export function resumoFechados(lista) {
  const r = zero(); const pi = new Set(), pe = new Set();
  for (const o of lista) { if (!ESTAGIOS_APROVADO.includes(o.status)) continue; const c = contaDoOrcamento(o); somar(r, c); pi.add(c.pctImob); pe.add(c.pctEquipe); }
  r.aReceber = r.receita - r.recebido;
  r.margemPct = pctDe(r.margem, r.receita);
  r.sobraPct = pctDe(r.sobra, r.receita);
  r.ticket = r.qtd ? r.receita / r.qtd : 0;
  r.pctImob = [...pi]; r.pctEquipe = [...pe];
  r.sobraAReceber = r.sobra - r.sobraRealizada;
  return r;
}

// Margem potencial do que está no funil esperando resposta
export function potencialFunil(lista) {
  const r = zero();
  for (const o of lista) if (o.status === 'enviado') somar(r, contaDoOrcamento(o));
  return r;
}

// Últimos N meses (pelo mês da aprovação; sem data, o mês de criação)
export function serieMensal(lista, agora = new Date(), n = 6) {
  const meses = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1); meses.push({ a: d.getFullYear(), m: d.getMonth(), mes: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), faturamento: 0, margem: 0, caixa: 0 }); }
  for (const o of lista) {
    if (!ESTAGIOS_APROVADO.includes(o.status)) continue;
    const d = new Date(o.aprovado_em || o.criado_em);
    const k = meses.find((x) => x.a === d.getFullYear() && x.m === d.getMonth());
    if (!k) continue;
    const c = contaDoOrcamento(o);
    k.faturamento += c.receita; k.margem += c.margem; k.caixa += c.sobra;
  }
  return meses;
}

export function porImobiliaria(lista) {
  const g = new Map();
  for (const o of lista) {
    if (!o.cliente_id) continue;
    if (!g.has(o.cliente_id)) g.set(o.cliente_id, { id: o.cliente_id, nome: o.clientes?.nome_empresa || '—', total: 0, decididos: 0, aprovados: 0, ...zero() });
    const x = g.get(o.cliente_id); x.total += 1;
    if (ESTAGIOS_APROVADO.includes(o.status)) { x.aprovados += 1; x.decididos += 1; somar(x, contaDoOrcamento(o)); x.qtd = x.aprovados; }
    else if (o.status === 'rejeitado') x.decididos += 1;
  }
  return [...g.values()].map((x) => ({ ...x, margemPct: pctDe(x.margem, x.receita), taxa: x.decididos ? Math.round((x.aprovados / x.decididos) * 100) : null })).sort((a, b) => b.sobra - a.sobra || b.total - a.total);
}
