import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soMudancas, mesmosItens } from '../lib/mudancas.js';

const antes = { status: 'aprovado', prestador_id: 'p', valor_combinado_prestador: 600, garantia: null, comissao_percentual: null, atrasado: false };

test('reenviar a tela inteira sem mexer em nada não muda nada', () => {
  assert.deepEqual(soMudancas(antes, { status: 'aprovado', prestador_id: 'p', valor_combinado_prestador: '600.00', garantia: '', atrasado: false }), {});
});

test('só o campo mexido segue; zero não é o mesmo que vazio', () => {
  assert.deepEqual(soMudancas(antes, { ...antes, garantia: '90 dias' }), { garantia: '90 dias' });
  assert.deepEqual(soMudancas(antes, { comissao_percentual: 0 }), { comissao_percentual: 0 });
  assert.deepEqual(soMudancas(antes, { prestador_id: null }), { prestador_id: null });
});

test('itens iguais: ignora o id e aceita texto vazio ou nulo; repasse negociado é diferente', () => {
  const a = [{ id: 1, ambiente: 'Sala', servico: 'Pintar', descricao: null, mo: 1000, ma: 0, ordem: 1, responsavel: 'locador' }, { ambiente: 'Sala', servico: 'Lixar', mo: 5, ma: 1, ordem: 0 }];
  assert.ok(mesmosItens(a, [{ ambiente: 'Sala', servico: 'Lixar', descricao: '', mo: 5, ma: 1, ordem: 0 }, { ambiente: 'Sala', servico: 'Pintar', descricao: '', mo: 1000, ma: 0, ordem: 1, responsavel: 'locador' }]));
  assert.ok(!mesmosItens(a, a.map((i) => ({ ...i, mo: 700 }))));
  assert.ok(!mesmosItens(a, a.map(({ responsavel, ...i }) => i)));
  assert.ok(mesmosItens(a, a.map(({ responsavel, ...i }) => i), { responsavel: false }));
  assert.ok(!mesmosItens(a, a.slice(0, 1)));
});
