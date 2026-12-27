// O que mudou de verdade num orçamento. Salvar a tela sem mexer num campo não pode reescrever esse campo.
const vazio = (v) => v === null || v === undefined || v === '';
const igual = (a, b) => (vazio(a) && vazio(b)) || (!vazio(a) && !vazio(b) && (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) : a === b));
export const soMudancas = (antes, campos) => Object.fromEntries(Object.entries(campos).filter(([k, v]) => !igual(antes[k], v)));

const chave = (it, comResponsavel) => JSON.stringify([it.ambiente || '', it.servico || '', it.descricao || '', Number(it.mo) || 0, Number(it.ma) || 0, comResponsavel ? it.responsavel || null : null]);
const emOrdem = (l) => [...(l || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
// Mesmos itens, na mesma ordem (o id não conta: ele muda a cada gravação).
export function mesmosItens(a, b, { responsavel = true } = {}) {
  const x = emOrdem(a), y = emOrdem(b);
  return x.length === y.length && x.every((it, i) => chave(it, responsavel) === chave(y[i], responsavel));
}
