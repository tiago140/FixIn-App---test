import test from 'node:test';
import assert from 'node:assert/strict';
import { natureza, decidir } from '../lib/conciliacao.js';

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
