import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// O PDF da ordem usa o mesmo desenho do orçamento: o que protege a margem é nunca repassar o orçamento inteiro.
test('ordem do prestador: só passa campos escolhidos, nunca margem, acréscimo, link de pagamento ou observações', () => {
  const s = fs.readFileSync(new URL('../lib/gerarPdfPrestador.js', import.meta.url), 'utf8');
  assert.doesNotMatch(s, /\.\.\.orcamento|margem_percentual|acrescimo|pagar_token|observacoes/);
});
