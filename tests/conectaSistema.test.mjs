// Contas e textos do painel ao lado da conversa.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cobrancaTexto, faixaDePreco, faixaTexto, linkFotos, mesmoTelefone, orcamentoTexto, ordemTexto, pagamentoTexto, situacaoOrc } from "../lib/conecta/sistema.js";

test("telefone: com ou sem +55 e com ou sem o 9", () => {
  assert.ok(mesmoTelefone("(15) 98888-0077", "+55 15 8888-0077"));
  assert.ok(!mesmoTelefone("(15) 98888-0077", "(11) 98888-0077"));
  assert.ok(!mesmoTelefone("", ""));
});
test("calculadora: usa a mesma conta do orçamento e não estima com menos de 3 serviços", () => {
  const itens = [[100, 50], [200, 0], [300, 100], [400, 0], [1000, 0]].map(([mo, ma]) => ({ mo, ma }));
  assert.equal(faixaDePreco(itens.slice(0, 2), 20), null);
  // 200 de mão de obra com 20% de margem = 240, mais 10 do custo de emissão
  assert.deepEqual(faixaDePreco(itens, 20), { de: 250, meio: 490, ate: 490, n: 5 });
  assert.doesNotMatch(faixaTexto("pintura", faixaDePreco(itens, 20)), /margem|%/);
});
test("mensagens nunca levam valor de orçamento, cobrança ou pagamento", () => {
  const o = { id: "1", numero: "ORC-1", endereco: "Rua A", status: "em_execucao", acompanhamentos: [{ etapa: "aguardando_material" }] };
  assert.equal(situacaoOrc(o), "obra: aguardando material");
  const textos = [orcamentoTexto(o), cobrancaTexto({ valor: 500, vencimento: "2026-12-30", lancamentos: {} }), pagamentoTexto({ status: "confirmado", valor: 800, data_pagamento: "2026-12-20", ordens_servico: { numero: "OS-1" } }), ordemTexto({ id: "1", numero: "OS-1", endereco: "Rua A", status: "aceita", prazo_em: null })];
  for (const t of textos) assert.doesNotMatch(t, /R\$|500|800/);
});
test("link de fotos vencido não vai para o prestador", () => {
  assert.equal(linkFotos({ token_fotos: "t", token_expira: new Date(Date.now() - 1).toISOString() }), null);
  assert.match(linkFotos({ token_fotos: "t", token_expira: null }), /\/foto\/t$/);
});
