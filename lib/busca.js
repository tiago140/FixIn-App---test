// Ajudas da busca rápida (Ctrl+K). O termo digitado vira um padrão seguro para .ilike():
// sem curingas (% _), sem vírgula/parênteses/aspas/barra invertida e com espaços normalizados.
export function limparTermoBusca(q) {
  return String(q ?? '')
    .normalize('NFC')
    .replace(/[%_,()*"'`\\;:<>{}[\]|]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export const padraoBusca = (termo) => `%${termo}%`;

// Junta listas de resultados sem repetir o mesmo id, respeitando o limite.
export function juntarUnicos(listas, limite = 5) {
  const vistos = new Set();
  const saida = [];
  for (const lista of listas) {
    for (const item of lista || []) {
      if (!item?.id || vistos.has(item.id)) continue;
      vistos.add(item.id);
      saida.push(item);
      if (saida.length >= limite) return saida;
    }
  }
  return saida;
}
