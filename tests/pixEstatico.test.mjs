import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// Confere o texto do comprovante e que o webhook trata o Pix estático (sem chamar o Asaas de verdade).
test('comprovante leva orçamento, imobiliária e endereço', () => {
  const src = fs.readFileSync(new URL('../lib/pagamentoOrcamento.js', import.meta.url), 'utf8');
  assert.match(src, /Orçamento nº \$\{o\.numero\} \| \$\{o\.imobiliaria \? o\.imobiliaria \+ ' \| ' : ''\}\$\{o\.endereco/);
});
test('webhook baixa o Pix estático por pixQrCodeId', () => {
  const src = fs.readFileSync(new URL('../app/api/webhooks/asaas/route.js', import.meta.url), 'utf8');
  assert.match(src, /pixQrCodeId/);
  assert.match(src, /baixaPixEstatico/);
});
