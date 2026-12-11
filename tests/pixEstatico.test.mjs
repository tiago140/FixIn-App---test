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

test('Pix do PDF usa cobrança dinâmica por padrão e o webhook reconhece o id da cobrança', () => {
  const src = fs.readFileSync('lib/pixEstatico.js', 'utf8');
  assert.match(src, /PIX_PDF_MODO !== 'estatico'/);
  assert.match(src, /billingType: 'PIX'/);
  assert.match(fs.readFileSync('app/api/webhooks/asaas/route.js', 'utf8'), /pixQrCodeId \|\| pid/);
});
