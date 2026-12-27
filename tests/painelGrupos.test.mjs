import { test } from 'node:test';
import assert from 'node:assert/strict';
import { funilDoPainel, gruposDoPainel, SITUACOES } from '../lib/painel.js';

test('painel da equipe: cada orçamento cai em um grupo só; o atraso é repetido à parte', () => {
  const agora = new Date('2026-12-27T12:00:00Z');
  const lista = SITUACOES.map((s, i) => ({ id: i, status: s.chave, total: 100, valor_pago: 0, criado_em: '2026-12-26T12:00:00Z' }));
  lista.push({ id: 'velho', status: 'enviado', total: 50, criado_em: '2026-12-01T12:00:00Z' });
  const g = Object.fromEntries(gruposDoPainel(lista, agora).map((x) => [x.chave, x]));
  const { atraso, ...resto } = g;
  assert.equal(Object.values(resto).reduce((a, x) => a + x.itens.length, 0), lista.length);
  assert.equal(Object.values(resto).reduce((a, x) => a + x.valor, 0), 750);
  assert.equal(g.aguardando.itens[0].id, 'velho'); // quem espera há mais tempo vem primeiro
  assert.equal(g.aguardando.nota, '1 há mais de 14 dias');
});

test('funil: cada etapa contém a seguinte', () => {
  const lista = SITUACOES.map((s) => ({ status: s.chave, total: 100, valor_pago: s.chave === 'finalizado' ? 100 : 0 }));
  assert.deepEqual(funilDoPainel(lista).map((e) => e.qtd), [7, 5, 3, 1, 1]);
});
