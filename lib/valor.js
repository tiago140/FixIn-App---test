// Lê um valor em R$ digitado por uma pessoa (ou um número pronto). Única regra do sistema, na tela e no servidor.
// "1.500" e "1.500,00" são mil e quinhentos; "1234.56" e "1234,56" são mil duzentos e trinta e quatro reais.
// Devolve NaN quando não dá para ter certeza ("1,500", "1.2.3", texto): quem chama recusa e pede de novo.
export function lerValor(v) {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  let s = String(v ?? '').replace(/^\s*R\$/i, '').trim();
  if (s.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d*$/.test(s) || /,\d{3}$/.test(s)) return NaN;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d*)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : NaN;
}
