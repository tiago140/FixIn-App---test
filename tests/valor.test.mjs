import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerValor } from '../lib/valor.js';

test('lê o valor do jeito que se escreve no Brasil e do jeito que o computador manda', () => {
  const casos = [['1.500', 1500], ['1.500,00', 1500], ['1500', 1500], ['1500,5', 1500.5], ['1234.56', 1234.56], ['1.234,56', 1234.56], ['1.234.567,89', 1234567.89], ['R$ 2.000,10', 2000.1], ['0,99', 0.99], ['0.125', 0.13], ['100,', 100], [1500, 1500], [10.005, 10.01], ['500,04999999999995', 500.05]];
  for (const [t, v] of casos) assert.equal(lerValor(t), v, String(t));
});

test('na dúvida não adivinha: devolve NaN para a tela pedir de novo', () => {
  for (const t of ['', null, undefined, 'abc', '1,500', '1.2.3', '1.50,00', '-5', '1e3', '12,34,56', '1,500.00']) assert.ok(Number.isNaN(lerValor(t)), String(t));
});
