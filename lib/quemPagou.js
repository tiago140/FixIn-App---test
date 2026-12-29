import { recebidoComComprovante } from './conciliacao.js';

// Em que pé está o pagamento de um orçamento aprovado, separando o que já foi confirmado do que só tem comprovante.
// comprovantes: os do orçamento. banco: entradas do Asaas deste orçamento que ainda esperam o "confirmar".
// grupo: 'tudo' (se confirmar, quita) | 'parte' (se confirmar, ainda falta) | 'saldo' (entrada confirmada, falta o resto) | 'nada' | 'pago'
export function situacaoPagamento({ total, pago, comprovantes = [], banco = [] }) {
  const conferir = comprovantes.filter((c) => !c.verificado);
  let vistos = comprovantes, depois = pago;
  for (const c of conferir) {
    depois = recebidoComComprovante(c, vistos, depois, total);
    vistos = vistos.map((x) => (x.id === c.id ? { ...x, verificado: true } : x));
  }
  // o mesmo dinheiro costuma aparecer no comprovante e no Asaas: vale o maior, nunca a soma
  depois = Math.max(depois, Math.min(total, pago + banco.reduce((a, m) => a + Number(m.valor), 0)));
  const aConferir = Math.max(0, depois - pago), falta = Math.max(0, total - depois);
  const quitado = total > 0 && pago >= total - 0.009;
  const grupo = quitado ? 'pago' : aConferir > 0.009 ? (falta <= 0.009 ? 'tudo' : 'parte') : pago > 0 ? 'saldo' : 'nada';
  return { grupo, pago, aConferir, falta, conferir: quitado ? [] : conferir, banco: quitado ? [] : banco };
}
