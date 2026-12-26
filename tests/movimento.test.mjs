import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparMovimento, porPrazo, maiores, FILAS, preverCaixa } from '../lib/movimento.js';
import { somarDias } from '../lib/lancamentos.js';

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
test('prazo: cada vencimento cai na faixa certa e a soma fecha', () => {
  const datas = ['2026-09-26', '2026-09-27', '2026-10-26', '2026-11-25', '2026-11-26', '2026-12-25', hoje, '2027-01-02', '2027-01-03', '2027-01-25', '2027-01-26'];
  const f = porPrazo([...datas.map((vencimento) => rec({ vencimento })), pag({ vencimento: hoje }), rec({ status: 'pago' }), rec({ status: 'cancelado' })], hoje);
  assert.deepEqual(f.map((x) => x.entra / 1000), [1, 2, 1, 2, 2, 2, 1]);
  assert.equal(f[4].sai, 400);
  assert.equal(f.reduce((a, x) => a + x.qtd, 0), datas.length + 1);
});
test('maiores: soma por imobiliária, separa o vencido e junta o resto sem perder valor', () => {
  const ls = ['a', 'b', 'c', 'd'].map((n, i) => rec({ id: n, orcamento_id: n, valor: (i + 1) * 100, clientes: { nome_empresa: n }, vencimento: i ? '2027-01-05' : '2026-12-01' }));
  const g = agruparMovimento([...ls, rec({ id: 'a2', orcamento_id: 'a2', valor: 900, clientes: { nome_empresa: 'a' } })], [], hoje);
  assert.deepEqual(maiores(g, 'receber', hoje, 2).map((x) => [x.nome, x.valor, x.vencido]), [['a', 1000, 100], ['d', 400, 0], ['Outras 2', 500, 0]]);
});
test('comprovante que sobrou em conta quitada não pede conferência', () => {
  const comp = [{ id: 'c', orcamento_id: 'o1', valor: 500, verificado: false }];
  const passo = (o) => agruparMovimento([rec({ orcamento_id: 'o1', ...o })], comp, hoje)[0].passo;
  assert.equal(passo({}), 'conferir');
  assert.equal(passo({ status: 'pago', valor_pago: 1000 }), 'concluido');
});

test('previsão do caixa: atrasado fica de fora, prestador espera o cliente dele', () => {
  const p = preverCaixa([
    rec({ id: 'a', orcamento_id: 'o1', valor: 1000, vencimento: '2020-01-01' }), pag({ id: 'b', orcamento_id: 'o1', valor: 400, vencimento: '2020-01-01' }),
    rec({ id: 'c', orcamento_id: 'o2', valor: 500, vencimento: somarDias(hoje, 5) }), pag({ id: 'd', orcamento_id: 'o2', valor: 200, vencimento: hoje }),
    pag({ id: 'e', orcamento_id: null, valor: 50, vencimento: '2020-01-01' }), rec({ id: 'f', orcamento_id: 'o3', valor: 9, vencimento: somarDias(hoje, 31) }),
  ], 100, hoje);
  assert.deepEqual(p.pontos.map((x) => [x.data, x.saldo]), [[hoje, 50], [somarDias(hoje, 5), 350]]);
  assert.equal(p.fim, 350);
  assert.equal(p.atrasado, 1000);
  assert.equal(p.seAtrasados, 950);
  // Pix que já está no saldo e só espera a baixa não entra de novo
  assert.equal(preverCaixa([rec({ id: 'a', orcamento_id: 'o1', valor: 1000, vencimento: hoje })], 1000, hoje, { a: 1000 }).fim, 1000);
});
