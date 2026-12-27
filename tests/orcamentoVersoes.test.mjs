import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// A regra em si roda no banco: tests/orcamento_versoes.teste.sql. Aqui só garantimos que ninguém contorna a função.
const api = readFileSync('app/api/orcamentos/[id]/route.js', 'utf8');
const patch = api.slice(api.indexOf('export async function PATCH'));

test('itens existentes só são trocados pela função do banco', () => {
  for (const dir of ['app', 'lib']) {
    for (const f of readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.js'))) {
      assert.doesNotMatch(readFileSync(`${dir}/${f}`, 'utf8'), /from\('orcamento_itens'\)\s*\.(delete|update|upsert)\(/, f);
    }
  }
});

test('margem, acréscimo, confirmação e motivo não vão no update comum, e os valores são gravados antes dele', () => {
  assert.match(patch, /const \{ itens, margem_percentual, acrescimo, confirmacao, motivo, valor_pago_antes, \.\.\.camposOrcamento \} = body/);
  assert.ok(patch.indexOf("rpc('salvar_valores_orcamento'") < patch.indexOf(".update(camposOrcamento)"));
});

test('recusa do banco vira pedido de confirmação, e a mudança aceita avisa a imobiliária', () => {
  assert.match(patch, /error\?\.code === 'PT409'[\s\S]*?exige_confirmacao: true[\s\S]*?status: 409/);
  assert.match(patch, /total_aprovado_mudou\) avisoTotal = await avisarMudancaDeTotal/);
});

test('a tela só confirma pelo botão próprio, com número e motivo', () => {
  const tela = readFileSync('components/GestaoOrcamentoForm.js', 'utf8');
  assert.match(tela, /opcoes\.confirmado \? \{ confirmacao: mudanca\.numero, motivo: mudanca\.motivo \}/);
  assert.match(tela, /!mudanca\.motivo\.trim\(\) \|\| !numeroConfere\(mudanca\.numero, orcamento\.numero\)/);
});
