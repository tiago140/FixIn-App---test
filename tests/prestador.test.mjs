import test from 'node:test';
import assert from 'node:assert/strict';
import { acaoPrestador, paraFazer } from '../lib/etapasObra.js';

test('início do prestador: só o que depende dele, atrasado primeiro', () => {
  const o = (id, status, prazo_em = null, temNota = false) => ({ id, status, prazo_em, temNota });
  const l = paraFazer([o('fixin', 'orcada'), o('nota', 'aprovada'), o('pronta', 'paga', null, true), o('obra', 'em_execucao', '2099-01-02'), o('obraAntes', 'em_execucao', '2099-01-01'), o('nova', 'enviada'), o('atrasada', 'em_execucao', '2020-01-01'), o('refazer', 'reprovada')]);
  assert.deepEqual(l.map((x) => x.id), ['atrasada', 'refazer', 'nova', 'obraAntes', 'obra', 'nota']);
  assert.deepEqual(acaoPrestador('em_execucao'), ['Enviar fotos', '#fotos']);
  assert.equal(acaoPrestador('conclusao_pendente'), null);
});
