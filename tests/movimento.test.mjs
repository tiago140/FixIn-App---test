import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparMovimento, previsao30, FILAS } from '../lib/movimento.js';

const hoje = '2026-12-26';
const rec = (o) => ({ id: 'r', tipo: 'receber', orcamento_id: 'A', descricao: 'Orçamento ORC-1 — Rua X, 10', status: 'previsto', valor: 1000, valor_pago: 0, vencimento: '2027-01-05', ...o });
const pag = (o) => ({ id: 'p', tipo: 'pagar', orcamento_id: 'A', descricao: 'Prestador', status: 'previsto', valor: 400, valor_pago: 0, vencimento: '2027-01-05', ...o });
const um = (ls, comps = []) => { const g = agruparMovimento(ls, comps, hoje); assert.equal(g.length, 1); return g[0]; };

test('obra junta cliente e prestador numa linha, com os saldos', () => {
  const i = um([pag({}), rec({ valor_pago: 250 })]);
  assert.deepEqual([i.numero, i.titulo, i.faltaReceber, i.faltaPagar, i.passo], ['ORC-1', 'Rua X, 10', 750, 400, 'aguardar']);
});
test('próximo passo: conferir, cobrar, liberar, pagar, concluído, cancelado', () => {
  assert.equal(um([rec({})], [{ orcamento_id: 'A', verificado: false }]).passo, 'conferir');
  assert.equal(um([rec({ vencimento: '2026-12-25' }), pag({})]).passo, 'cobrar');
  assert.equal(um([rec({ status: 'pago', valor_pago: 1000 }), pag({})]).passo, 'liberar');
  assert.equal(um([rec({ status: 'pago', valor_pago: 1000 }), pag({ status: 'aprovado' })]).passo, 'pagar');
  assert.equal(um([rec({ status: 'pago', valor_pago: 1000 }), pag({ status: 'pago', valor_pago: 400 })]).passo, 'concluido');
  assert.equal(um([rec({ status: 'cancelado' })]).passo, 'cancelado');
});
test('prestador nunca é liberado sem o cliente quitar; vence hoje não se cobra', () => {
  assert.equal(um([rec({ valor_pago: 999 }), pag({ vencimento: '2026-12-01' })]).passo, 'aguardar');
  assert.equal(um([rec({ vencimento: hoje })]).passo, 'aguardar');
});
test('cancelado não soma e conta avulsa vira linha própria', () => {
  const g = agruparMovimento([rec({}), pag({ status: 'cancelado' }), pag({ id: 'x', orcamento_id: null, descricao: 'Aluguel', vencimento: '2026-12-30' })], [], hoje);
  assert.equal(g.length, 2);
  assert.equal(g.find((i) => i.key === 'A').faltaPagar, 0);
  assert.equal(g.find((i) => i.key === 'x').passo, 'liberar');
  assert.deepEqual(FILAS.resolver(g).map(([, l]) => l.length), [0, 1, 0]);
});
test('filas por data: grupos, saldo da parte certa e nenhuma conta perdida', () => {
  const g = agruparMovimento([rec({ valor_pago: 250, vencimento: '2026-12-25' }), pag({ vencimento: '2027-01-02' }), rec({ id: 'r2', orcamento_id: 'B', vencimento: '2027-03-01' })], [], hoje);
  assert.deepEqual(FILAS.receber(g, hoje).map(([, l]) => l.map((x) => x.valor)), [[750], [], [], [1000]]);
  assert.deepEqual(FILAS.pagar(g, hoje).map(([, l]) => l.map((x) => x.valor)), [[], [400], [], []]);
  assert.equal(FILAS.tudo(g, hoje).flatMap(([, l]) => l).length, 2);
});
test('previsão: vencido num bloco, dia 30 entra, dia 31 fica de fora', () => {
  const d = previsao30([rec({ vencimento: '2026-11-01' }), pag({ vencimento: hoje }), pag({ vencimento: '2027-01-25' }), rec({ vencimento: '2027-01-26' })], hoje);
  assert.equal(d.length, 32);
  assert.deepEqual([d[0].entra, d[1].sai, d[31].sai], [1000, 400, 400]);
  assert.equal(d.reduce((a, x) => a + x.entra, 0), 1000);
});
