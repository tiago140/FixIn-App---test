import test from 'node:test';
import assert from 'node:assert/strict';
import { situacaoPagamento as s } from '../lib/quemPagou.js';

const c = (id, valor, data_pagamento, verificado = false) => ({ id, valor, data_pagamento, verificado });
const r = (o) => { const x = s(o); return [x.grupo, x.pago, x.aConferir, x.falta]; };

test('separa o que está confirmado do que só tem comprovante', () => {
  assert.deepEqual(r({ total: 650, pago: 0, comprovantes: [c('a', 325, '2026-10-09')] }), ['parte', 0, 325, 325]);
  assert.deepEqual(r({ total: 420, pago: 0, comprovantes: [c('a', 210, '2026-10-08'), c('b', 420, '2026-12-02')] }), ['tudo', 0, 420, 0]);
  assert.deepEqual(r({ total: 2448, pago: 1224, comprovantes: [c('a', 1224, '2026-11-09', true), c('b', 2448, '2026-12-17')] }), ['tudo', 1224, 1224, 0]);
  assert.deepEqual(r({ total: 1414, pago: 707 }), ['saldo', 707, 0, 707]);
  assert.deepEqual(r({ total: 6160, pago: 0 }), ['nada', 0, 0, 6160]);
  assert.deepEqual(r({ total: 0, pago: 0 }), ['nada', 0, 0, 0]);
});
test('comprovante e Asaas do mesmo dinheiro não somam', () => {
  assert.deepEqual(r({ total: 1235, pago: 0, comprovantes: [c('a', 617.5, '2026-12-11')], banco: [{ valor: 1235 }] }), ['tudo', 0, 1235, 0]);
});
test('quitado não pede mais conferência', () => {
  const x = s({ total: 520, pago: 520, comprovantes: [c('a', 260, '2026-09-30')] });
  assert.deepEqual([x.grupo, x.conferir.length], ['pago', 0]);
});
