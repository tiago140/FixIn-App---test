import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { limparTermoBusca, padraoBusca, juntarUnicos } from '../lib/busca.js';

const rota = fs.readFileSync('app/api/busca/route.js', 'utf8');

test('a busca exige login e bloqueia prestador e outros perfis', () => {
  assert.match(rota, /if \(!user \|\| !profile\) return NextResponse\.json\(\{ error: 'sem permissão' \}, \{ status: 403 \}\)/);
  assert.match(rota, /profile\.role !== 'master' && profile\.role !== 'imobiliaria'\) return NextResponse\.json\(\{ error: 'sem permissão' \}, \{ status: 403 \}\)/);
});

test('imobiliária busca só pelas visões *_cliente e nunca em ordens ou prestadores', () => {
  const trecho = rota.slice(rota.indexOf("profile.role === 'imobiliaria'"), rota.indexOf('// equipe FixIn'));
  assert.match(trecho, /orcamentos_cliente/);
  assert.doesNotMatch(trecho, /ordens_servico|prestadores|from\('orcamentos'\)/);
});

test('a busca não devolve valores em R$', () => {
  assert.doesNotMatch(rota, /\btotal\b|valor_pago|valor\b|preco/);
});

test('o termo é sanitizado: sem curingas, vírgula, parênteses, aspas', () => {
  assert.equal(limparTermoBusca('ORC-0123'), 'ORC-0123');
  assert.equal(limparTermoBusca('  a%b_c,d(e)f"g\'h\\i  '), 'a b c d e f g h i');
  assert.equal(limparTermoBusca('x'.repeat(200)).length, 60);
  assert.equal(limparTermoBusca(null), '');
  assert.equal(padraoBusca('rua'), '%rua%');
  assert.match(rota, /limparTermoBusca\(/);
});

test('juntarUnicos não repete id e respeita o limite', () => {
  const r = juntarUnicos([[{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }, { id: 4 }]], 3);
  assert.deepEqual(r.map((x) => x.id), [1, 2, 3]);
});

test('AppShell mostra a busca rápida e o componente abre com Ctrl/Cmd+K', () => {
  assert.match(fs.readFileSync('components/AppShell.js', 'utf8'), /<BuscaRapida role=\{profile\.role\}/);
  const comp = fs.readFileSync('components/BuscaRapida.js', 'utf8');
  assert.match(comp, /e\.ctrlKey \|\| e\.metaKey/);
  assert.match(comp, /role="dialog"/);
  assert.match(comp, /Escape/);
});

test('caracteres de controle (NUL, quebra de linha) não passam', () => {
  assert.equal(limparTermoBusca('ab\u0000c\u001fd'), 'ab c d');
});
