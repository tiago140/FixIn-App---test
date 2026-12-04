import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarResponsavel, ordenarPorArea, temAreas } from '../lib/areasResponsavel.js';
import { consolidarItens, tipoExplicito } from '../lib/consolidarItens.js';

test('responsável normaliza e ordena locatário antes do locador', () => {
  assert.equal(normalizarResponsavel('Locatário'), 'locatario');
  assert.equal(normalizarResponsavel('locador'), 'locador');
  assert.equal(normalizarResponsavel(''), null);
  const it = [{ id: 1, responsavel: 'locador' }, { id: 2, responsavel: 'locatario' }, { id: 3, responsavel: 'locador' }, { id: 4 }];
  assert.ok(temAreas(it));
  assert.deepEqual(ordenarPorArea(it).map((i) => i.id), [2, 1, 3, 4]);
  const sem = [{ id: 1 }, { id: 2 }];
  assert.equal(ordenarPorArea(sem), sem);
});

test('fechadura só se junta à porta do mesmo responsável', () => {
  const m = (id, ambiente, servico, responsavel) => ({ id, ambiente, servico, descricao: '', mo: 0, ma: 0, responsavel });
  const c = consolidarItens([m('1', 'Quarto', 'Reparar porta empenada', 'locatario'), m('2', 'Quarto', 'Fechadura com folga', 'locador')]);
  assert.equal(c.itens.length, 2);
  const d = consolidarItens([m('1', 'Quarto', 'Reparar porta empenada', 'locatario'), m('2', 'Quarto', 'Fechadura com folga', 'locatario')]);
  assert.equal(d.itens.length, 1);
});

test('tipo_imovel e padrao explícitos mandam na faxina', () => {
  assert.equal(tipoExplicito('apartamento', 'alto'), 'apartamento');
  assert.equal(tipoExplicito('casa', 'alto'), 'casa_alto');
  assert.equal(tipoExplicito('casa', 'medio'), 'casa_medio');
  assert.equal(tipoExplicito('', ''), null);
  const f = (i, r) => ({ id: i, ambiente: 'Sala', servico: 'Limpeza', descricao: 'fazer faxina', mo: 0, ma: 0, responsavel: r });
  const c = consolidarItens([f('1', 'locatario'), f('2', 'locatario')], { endereco: 'Rua A, 1', tipoImovel: 'casa', padrao: 'alto' });
  const fx = c.itens.find((i) => /Faxina/.test(i.servico));
  assert.equal(fx.mo, 950);
  assert.equal(fx.responsavel, 'locatario');
});

import { responsavelUnico, temAreas as temAreas2 } from '../lib/areasResponsavel.js';
test('áreas só com dois responsáveis; responsável único aparece como campo', () => {
  assert.equal(temAreas2([{ responsavel: 'locador' }, { responsavel: 'locador' }]), false);
  assert.equal(temAreas2([{ responsavel: 'locador' }, { responsavel: 'locatario' }]), true);
  assert.equal(responsavelUnico([{ responsavel: 'locador' }, {}], null), 'locador');
  assert.equal(responsavelUnico([{ responsavel: 'locador' }, { responsavel: 'locatario' }], null), null);
  assert.equal(responsavelUnico([{}], 'locatario'), 'locatario');
});

test('orçamento do locador não cria faxina geral (a faxina fica com o do locatário)', () => {
  const f = (i) => ({ id: i, ambiente: 'Sala', servico: 'Limpeza', descricao: 'fazer faxina', mo: 0, ma: 0, responsavel: 'locador' });
  const c = consolidarItens([f('1'), f('2')], { faxina: false });
  assert.equal(c.itens.length, 2);
  assert.ok(!c.itens.some((i) => /Faxina geral/.test(i.servico)));
});
