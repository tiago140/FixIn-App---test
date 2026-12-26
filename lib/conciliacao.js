// Regras da conciliação com o Asaas, sem banco nem internet (testadas em tests/conciliacao.test.mjs).
const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const igual = (a, b) => Math.abs(r2(a) - r2(b)) < 0.01;

// O que é cada linha do extrato: dinheiro de cliente (entrada), devolução ou custo da própria conta (neutro).
export function natureza(mov) {
  const tipo = String(mov.tipo || '').toUpperCase();
  if (tipo.includes('FEE')) return 'neutro';
  if (Number(mov.valor) > 0) return 'entrada';
  return mov.payment_id ? 'devolucao' : 'neutro';
}

// Decide o destino de uma entrada. Só dá baixa sozinho quando não existe dúvida nenhuma.
// achado: { esperado (valor da cobrança), jaBaixado, lanc, explicado (quanto do valor pago já veio de cobranças conhecidas) } ou null.
export function decidir(mov, achado, { primeiraVez = false } = {}) {
  const conferir = (motivo) => ({ situacao: 'conferir', motivo });
  if (!achado) return conferir('Não achei a cobrança deste pagamento no sistema.');
  const { esperado, jaBaixado, lanc, explicado } = achado;
  if (!lanc) return conferir('Pagou antes de o orçamento ser aprovado: ainda não existe conta a receber.');
  if (jaBaixado) return { situacao: 'conciliado', somar: false };
  if (lanc.status === 'cancelado') return conferir('A conta a receber foi cancelada, mas o cliente pagou.');
  if (!igual(mov.valor, esperado)) return conferir('O valor pago é diferente do valor cobrado.');
  if (r2(lanc.valor_pago) > r2(explicado) + 0.009) return conferir('Já existe um pagamento registrado à mão nesta conta. Pode ser este mesmo.');
  if (r2(mov.valor) > r2(lanc.valor - lanc.valor_pago) + 0.009) return conferir('A conta já está quitada ou falta menos do que foi pago. Pode ser pagamento em dobro.');
  if (primeiraVez) return { situacao: 'confirmar', motivo: 'Cobrança encontrada, valor certo.' };
  return { situacao: 'conciliado', somar: true };
}
