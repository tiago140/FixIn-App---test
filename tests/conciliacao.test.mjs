import test from 'node:test';
import assert from 'node:assert/strict';
import { natureza, decidir, candidatos, varredura, numeroNaDescricao, recebidoComComprovante, valorConferido } from '../lib/conciliacao.js';

const mov = { valor: 500, payment_id: 'pay_1', tipo: 'PAYMENT_RECEIVED' };
const lanc = { valor: 1000, valor_pago: 0, status: 'previsto' };
const achado = (o = {}, l = {}) => ({ esperado: 500, jaBaixado: false, explicado: 0, ...o, lanc: o.lanc === null ? null : { ...lanc, ...l } });

test('natureza: entrada, tarifa, devolução e saque', () => {
  assert.deepEqual([mov, { tipo: 'PAYMENT_FEE', valor: -1.99, payment_id: 'p' }, { tipo: 'PAYMENT_FEE_REVERSAL', valor: 1.99 }, { tipo: 'PAYMENT_REVERSAL', valor: -500, payment_id: 'p' }, { tipo: 'TRANSFER', valor: -500 }].map(natureza), ['entrada', 'neutro', 'neutro', 'devolucao', 'neutro']);
});
test('baixa sozinho só quando tudo bate', () => {
  assert.deepEqual(decidir(mov, achado()), { situacao: 'conciliado', somar: true });
  assert.deepEqual(decidir(mov, achado({ jaBaixado: true }, { valor_pago: 500 })), { situacao: 'conciliado', somar: false });
  assert.equal(decidir(mov, achado({ explicado: 500 }, { valor_pago: 500 })).somar, true); // entrada veio por cobrança; este é o saldo
});
test('na primeira vez pede confirmação em vez de dar baixa', () => {
  assert.equal(decidir(mov, achado(), { primeiraVez: true }).situacao, 'confirmar');
});
test('qualquer dúvida vai para conferir', () => {
  for (const a of [null, achado({ lanc: null }), achado({}, { status: 'cancelado' }), achado({ esperado: 499 }), achado({}, { valor_pago: 500 }), achado({ explicado: 800 }, { valor_pago: 800 })]) {
    const d = decidir(mov, a);
    assert.equal(d.situacao, 'conferir'); assert.ok(d.motivo);
  }
});
test('sem QR: acha o orçamento aprovado pelo valor, e o comprovante desempata', () => {
  const m = { id: 'm', valor: 1005, data: '2026-12-22', descricao: 'Pix recebido de CASA FORTE LTDA' };
  const conta = (id, valor, o = {}) => ({ id, orcamento_id: 'o' + id, valor, valor_pago: 0, clientes: { nome_empresa: 'Imobiliária X Ltda' }, orcamentos: { aprovado_em: '2026-10-01T10:00:00Z' }, ...o });
  const contas = [conta('a', 1005), conta('b', 2010), conta('c', 1005, { valor_pago: 1005 }), conta('d', 900), conta('e', 5000)];
  assert.deepEqual(candidatos(m, contas, []).map((x) => x.conta.id), ['a', 'b']);
  const r = candidatos(m, contas, [{ orcamento_id: 'ob', valor: 1005, data_pagamento: '2026-12-21' }, { orcamento_id: 'oe', valor: 1005, data_pagamento: '2026-11-01', verificado: true }]);
  assert.equal(r[0].conta.id, 'b'); assert.match(r[0].motivos[0], /mesmo valor e data/);
  assert.equal(candidatos(m, [conta('z', 1005, { clientes: { nome_empresa: 'Casa Forte' } }), conta('a', 1005)], [])[0].conta.id, 'z');
});
test('varredura: cada entrada do extrato serve para um comprovante só', () => {
  const c = (id, d) => ({ id, valor: 100, data_pagamento: d });
  const r = varredura([c(1, '2026-12-10'), c(2, '2026-12-11'), c(3, '2026-10-01'), { ...c(4, '2026-12-10'), verificado: true }], [{ id: 'm', valor: 100, data: '2026-12-10' }, { id: 'n', valor: -100, data: '2026-12-11' }]);
  assert.deepEqual(r.map((x) => x.movimento?.id || null), ['m', null, null]);
});
test('lê o número do orçamento na descrição do Asaas', () => {
  assert.equal(numeroNaDescricao('Cobrança recebida - fatura nr. 812345678 Orçamento nº ORC-0195 | AE Patrimonio | Rua X, 1000 | 443677ac-96b7'), 'ORC-0195');
  assert.equal(numeroNaDescricao('pix orc 0195', 'ORC-0195 AE'), 'ORC-0195');
  assert.equal(numeroNaDescricao('ORC-0195 e ORC-0114'), null);
  assert.equal(numeroNaDescricao('Pix recebido de Maria', null), null);
});

test('comprovantes: entrada mais saldo somam, o repetido não, e nunca passa do total nem diminui', () => {
  const c = (id, valor, data_pagamento, verificado = false) => ({ id, valor, data_pagamento, verificado });
  const ent = c('a', 500, '2026-12-01', true);
  assert.equal(recebidoComComprovante(c('b', 500, '2026-12-20'), [ent], 500, 1000), 1000);
  assert.equal(recebidoComComprovante(c('b', 500, '2026-12-01'), [ent], 500, 1000), 500); // o mesmo enviado duas vezes
  assert.equal(recebidoComComprovante(c('b', 500, '2026-12-01'), [], 500, 1000), 500); // o Asaas já tinha dado baixa
  assert.equal(recebidoComComprovante(c('b', 900, '2026-12-20'), [ent], 500, 1000), 1000);
  assert.equal(recebidoComComprovante(c('b', 100, '2026-12-20'), [], 700, 1000), 700);
});
test('conta cancelada que recebeu dinheiro sempre vai para conferir', () => {
  assert.equal(decidir(mov, achado({ jaBaixado: true }, { status: 'cancelado' })).situacao, 'conferir');
});
test('ao confirmar vale o valor digitado; sem ele, o do envio', () => {
  assert.deepEqual(valorConferido('551,80', 2448, 2448), { valor: 551.8 });
  assert.deepEqual(valorConferido(undefined, 325, 650), { valor: 325 });
  for (const v of ['', '0', '-5', 'abc', '1,500', '24480', null]) assert.ok(valorConferido(v, 325, 2448).erro, String(v));
  // ORC-0026: 190 + 190 em datas diferentes, digitados como 210 e 420
  const a = { id: 'a', valor: 190, data_pagamento: '2026-10-08', verificado: true };
  assert.equal(recebidoComComprovante({ id: 'b', valor: 190, data_pagamento: '2026-12-02' }, [a], 190, 420), 380);
});
