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

test('comprovante do orçamento aceita PDF e imagem, com limite de tamanho', () => {
  const api2 = readFileSync('app/api/orcamentos/[id]/comprovantes/route.js', 'utf8');
  assert.match(api2, /image\/jpeg/);
  assert.match(api2, /image\/png/);
  assert.match(api2, /10 \* 1024 \* 1024/);
  assert.match(readFileSync('components/ComprovantesPagamento.js', 'utf8'), /accept="application\/pdf,image\/\*"/);
});

test('autocadastro de imobiliária: público, com isca anti-robô e aprovação só do master', () => {
  const pub = readFileSync('app/api/cadastro-imobiliaria/route.js', 'utf8');
  assert.match(pub, /b\.site/);
  assert.match(pub, /imobiliarias_cadastros/);
  const dec = readFileSync('app/api/imobiliarias/cadastros/[id]/route.js', 'utf8');
  assert.match(dec, /profile\?\.role !== 'master'/);
  assert.match(dec, /subrole: 'admin'/);
});
