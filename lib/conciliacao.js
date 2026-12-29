import { lerValor } from './valor.js';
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
  if (lanc.status === 'cancelado') return conferir('A conta a receber foi cancelada, mas o cliente pagou.');
  if (jaBaixado && r2(explicado) > r2(lanc.valor) + 0.009) return conferir('Esta conta já recebeu mais do que vale. Confira se o cliente pagou em dobro.');
  if (jaBaixado) return { situacao: 'conciliado', somar: false };
  if (!igual(mov.valor, esperado)) return conferir('O valor pago é diferente do valor cobrado.');
  if (r2(lanc.valor_pago) > r2(explicado) + 0.009) return conferir('Já existe um pagamento registrado à mão nesta conta. Pode ser este mesmo.');
  if (r2(mov.valor) > r2(lanc.valor - lanc.valor_pago) + 0.009) return conferir('A conta já está quitada ou falta menos do que foi pago. Pode ser pagamento em dobro.');
  if (primeiraVez) return { situacao: 'confirmar', motivo: 'Cobrança encontrada, valor certo.' };
  return { situacao: 'conciliado', somar: true };
}

// Número do orçamento escrito na descrição do Asaas ("Orçamento nº ORC-0195 | ..."). Com dois números diferentes não dá para saber: devolve null.
export function numeroNaDescricao(...textos) {
  const nums = new Set([...textos.join(' ').matchAll(/\b(ORC|TESTE)[\s-]*(\d{4,})\b/gi)].map((m) => `${m[1].toUpperCase()}-${m[2]}`));
  return nums.size === 1 ? [...nums][0] : null;
}

const dias = (a, b) => Math.abs(new Date(`${String(a).slice(0, 10)}T12:00:00Z`) - new Date(`${String(b).slice(0, 10)}T12:00:00Z`)) / 864e5;
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Pagamento sem cobrança nem QR: de qual orçamento aprovado ele pode ser? O valor precisa bater com alguma coisa;
// comprovante, data e nome só desempatam. É sugestão: quem confirma é o dono.
export function candidatos(mov, contas, comprovantes) {
  const lista = [];
  for (const c of contas) {
    const falta = r2(c.valor - (c.valor_pago || 0));
    if (falta <= 0 || r2(mov.valor) > falta + 0.009) continue;
    const comp = comprovantes.filter((x) => !x.verificado && x.orcamento_id && x.orcamento_id === c.orcamento_id && igual(x.valor, mov.valor))
      .sort((a, b) => dias(a.data_pagamento, mov.data) - dias(b.data_pagamento, mov.data))[0];
    const motivos = []; let pontos = 0;
    if (comp) { motivos.push(dias(comp.data_pagamento, mov.data) <= 3 ? 'comprovante com o mesmo valor e data' : 'comprovante com o mesmo valor'); pontos += dias(comp.data_pagamento, mov.data) <= 3 ? 6 : 3; }
    if (igual(mov.valor, falta)) { motivos.push('é o que falta receber'); pontos += 3; }
    else if (igual(mov.valor, c.valor / 2)) { motivos.push('é a metade do orçamento'); pontos += 2; }
    if (!motivos.length) continue;
    // nome da imobiliária na descrição do Pix (ignora palavras que toda imobiliária tem)
    const nomes = semAcento(c.clientes?.nome_empresa).split(/\W+/).filter((p) => p.length > 3 && !/^(imobiliaria|imoveis|negocios|ltda|imobiliarios)$/.test(p));
    if (nomes.some((p) => semAcento(mov.descricao).includes(p))) { motivos.push('nome da imobiliária no Pix'); pontos += 2; }
    const aprovado = c.orcamentos?.aprovado_em;
    if (aprovado && dias(aprovado, mov.data) <= 7) { motivos.push('aprovado na mesma semana'); pontos += 1; }
    lista.push({ conta: c, motivos, pontos });
  }
  return lista.sort((a, b) => b.pontos - a.pontos).slice(0, 3);
}

// Comprovantes que ninguém conferiu, cada um com a entrada do extrato que parece ser dele (uma entrada serve para um só).
export function varredura(comprovantes, movimentos) {
  const usados = new Set();
  return comprovantes.filter((c) => !c.verificado).map((c) => {
    const m = movimentos.filter((x) => !usados.has(x.id) && Number(x.valor) > 0 && igual(x.valor, c.valor) && dias(x.data, c.data_pagamento) <= 5)
      .sort((a, b) => dias(a.data, c.data_pagamento) - dias(b.data, c.data_pagamento))[0] || null;
    if (m) usados.add(m.id);
    return { ...c, movimento: m };
  });
}

// Valor que vale ao confirmar: o que o conferente digitou ou, se ele não mandou nada, o que veio no envio.
export function valorConferido(digitado, doEnvio, total) {
  if (digitado === undefined) return { valor: Number(doEnvio) || 0 };
  const valor = lerValor(digitado);
  if (!(valor > 0)) return { erro: 'Digite o valor que está no comprovante, por exemplo 1.250,00.' };
  if (valor > total + 0.009) return { erro: 'Esse valor é maior que o total do orçamento. Confira; se o cliente pagou a mais, digite o total.' };
  return { valor };
}

// Quanto fica recebido ao confirmar um comprovante. Os comprovantes conferidos somam entre si, até o total; nunca diminui o que já entrou.
// Mesmo valor e mesma data de outro já conferido é o mesmo pagamento enviado duas vezes.
export function recebidoComComprovante(comp, todos, jaRecebido, total) {
  const outros = todos.filter((c) => c.verificado && c.id !== comp.id);
  const repetido = outros.some((c) => igual(c.valor, comp.valor) && c.data_pagamento === comp.data_pagamento);
  const soma = outros.reduce((a, c) => a + Number(c.valor || 0), 0) + (repetido ? 0 : Number(comp.valor || 0));
  return Math.max(r2(jaRecebido), Math.min(r2(total), r2(soma)));
}
