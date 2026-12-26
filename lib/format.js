export function fmtBRL(n) {
  return (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function fmtDate(iso) {
  if (!iso) return '—';
  // Data simples do banco (coluna "date", ex.: 2026-10-04) é um dia do calendário, não um instante:
  // passar por new Date() trataria como meia-noite UTC e, no Brasil, mostraria o dia anterior.
  const simples = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (simples) return `${simples[3]}/${simples[2]}/${simples[1]}`;
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR');
}

export const PAGAMENTO_CLIENTE_LABEL = {
  aguardando: 'Aguardando pagamento',
  entrada_paga: 'Entrada paga (50%)',
  pago_total: 'Pago integral',
};

export const STATUS_LABEL = {
  pendente: 'Pendente',
  em_preparacao: 'Em preparação',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  rejeitado: 'Rejeitado',
  em_execucao: 'Em execução',
  finalizado: 'Finalizado',
};

export const KANBAN_COLS = ['pendente', 'em_preparacao', 'enviado', 'aprovado', 'em_execucao', 'finalizado', 'rejeitado'];

export const PRAZO_PAGAMENTO_DIAS = 7;

export function diasDesde(iso) {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

export function estaAtrasado(o) {
  // Visão da imobiliária: o banco já diz se está em atraso, sem expor valores para quem não pode vê-los.
  if (typeof o.em_atraso === 'boolean') return o.em_atraso;
  // Pagamento só pode estar atrasado DEPOIS de aprovado (um orçamento recusado ou ainda em análise nunca está "em atraso").
  if (!['aprovado', 'em_execucao', 'finalizado'].includes(o.status)) return false;
  if (o.atrasado === true) return true;
  if (!o.aprovado_em) return false;
  const total = calcularTotalComMargem(o.orcamento_itens || o.itens, o.margem_percentual, o.acrescimo);
  const pago = Number(o.valor_pago) || 0;
  return pago < total && diasDesde(o.aprovado_em) > PRAZO_PAGAMENTO_DIAS;
}

export function fmtDataHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  // sempre no horário de Brasília, igual no servidor e no navegador
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + ' ' + d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
}

export function calcularTotalItens(itens) {
  return (itens || []).reduce((acc, it) => acc + (Number(it.mo) || 0) + (Number(it.ma) || 0), 0);
}

// Regra FixIn: todo valor de orçamento é arredondado PARA CIMA, em reais inteiros (nunca R$ 1.650,55).
// Arredonda cada linha (mão de obra e material, já com a margem) para que o PDF, as telas e o total sempre batam.
export function arredondarParaCima(v) {
  return Math.ceil(Math.round((Number(v) || 0) * 100) / 100);
}

// Custo de emissão (IA, boleto e nota fiscal), em reais, que todo orçamento novo já nasce com. O padrão também está no banco (supabase/acrescimo_orcamento.sql).
export const ACRESCIMO_PADRAO = 10;

// Preço final de cada linha. O acréscimo entra no primeiro item com mão de obra (sem mão de obra, no primeiro com material),
// para a soma das linhas ser sempre igual ao total. Orçamento ainda sem valores continua zero.
export function precosFinais(itens, margemPercentual, acrescimo = 0) {
  const fator = 1 + (Number(margemPercentual) || 0) / 100;
  const linhas = (itens || []).map((it) => ({ mo: arredondarParaCima((Number(it.mo) || 0) * fator), ma: arredondarParaCima((Number(it.ma) || 0) * fator) }));
  const mo = linhas.find((l) => l.mo > 0), ma = linhas.find((l) => l.ma > 0);
  if (mo) mo.mo += Number(acrescimo) || 0; else if (ma) ma.ma += Number(acrescimo) || 0;
  return linhas;
}

export function calcularTotalComMargem(itens, margemPercentual, acrescimo = 0) {
  return precosFinais(itens, margemPercentual, acrescimo).reduce((a, l) => a + l.mo + l.ma, 0);
}

export function calcularProximoStatusAutomatico(o, gatilho) {
  if (o.status === 'rejeitado' || o.status === 'finalizado') return null;
  if (gatilho === 'pdf' && (o.status === 'pendente' || o.status === 'em_preparacao')) return 'enviado';
  if (gatilho === 'prestador' && o.status === 'aprovado' && o.prestador_id) return 'em_execucao';
  if (gatilho === 'pagamento' && ['aprovado', 'em_execucao'].includes(o.status)) {
    const total = calcularTotalComMargem(o.orcamento_itens || o.itens, o.margem_percentual, o.acrescimo);
    const pago = Number(o.valor_pago) || 0;
    if (total > 0 && pago >= total) return 'finalizado';
  }
  return null;
}

// Data e hora sempre no horário de Brasília (igual no servidor e no navegador), ex.: 10/10/2026 09:16
export function fmtDataHoraSP(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
}
