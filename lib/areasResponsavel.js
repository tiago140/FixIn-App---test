// Áreas do orçamento por RESPONSÁVEL (vem da Renova em cada item): o que é do locatário e o que é do locador ficam separados,
// cada área com seu subtotal. Item sem responsável não entra em área nenhuma (orçamento comum, como sempre foi).
export const ROTULO_AREA = { locatario: 'Responsabilidade do locatário', locador: 'Responsabilidade do locador' };
export const ORDEM_AREA = ['locatario', 'locador'];

export function normalizarResponsavel(v) {
  const t = String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (/^locat/.test(t) || /inquilino/.test(t)) return 'locatario';
  if (/^locad/.test(t) || /proprietari/.test(t)) return 'locador';
  return null;
}

export const temAreas = (itens) => (itens || []).some((i) => normalizarResponsavel(i?.responsavel));

// locatário primeiro, depois locador, depois sem responsável; dentro de cada área a ordem original é mantida
export function ordenarPorArea(itens) {
  if (!temAreas(itens)) return itens;
  const peso = (i) => { const r = normalizarResponsavel(i?.responsavel); const k = ORDEM_AREA.indexOf(r); return k < 0 ? ORDEM_AREA.length : k; };
  return (itens || []).map((it, k) => [it, k]).sort((a, b) => peso(a[0]) - peso(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
