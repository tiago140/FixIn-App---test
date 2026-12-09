import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ordens = readFileSync('lib/ordens.js', 'utf8');
const api = readFileSync('app/api/ordens/[id]/route.js', 'utf8');

test('OS criada a partir do orçamento nasce como rascunho e não avisa o prestador', () => {
  const bloco = ordens.slice(ordens.indexOf('export async function garantirOrdemDoOrcamento'), ordens.indexOf('export async function enviarOrdemAoPrestador'));
  assert.match(bloco, /status: 'rascunho'/);
  assert.doesNotMatch(bloco, /avisarPrestadorOS\(os, 'liberada'\)/);
});

test('aprovação gera o rascunho e não libera sozinha', () => {
  assert.match(ordens, /liberarOrdensDoOrcamento[\s\S]*garantirOrdemDoOrcamento\(orcamentoId\)/);
});

test('enviar ao prestador só age sobre rascunho, com reserva atômica', () => {
  assert.match(ordens, /\.eq\('status', 'rascunho'\)\.select/);
  assert.match(api, /acao === 'enviar'/);
});

test('cancelar rascunho não avisa o prestador', () => {
  assert.match(api, /status !== 'rascunho'\) await avisarPrestadorOS\(os, 'cancelada'\)/);
});
