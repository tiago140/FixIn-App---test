import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (n) => readFileSync(new URL(`../supabase/${n}`, import.meta.url), 'utf8');
const sql = ler('auditoria_fixin.sql'), volta = ler('auditoria_fixin_desfazer.sql');

test('correções da auditoria: o que é novo tem como desfazer, e função de dinheiro não abre para usuário', () => {
  const novas = [...sql.matchAll(/^create or replace function public\.(\w+)/gm)].map((m) => m[1]);
  assert.ok(novas.length >= 8);
  for (const f of novas) {
    assert.match(volta, new RegExp(`drop function if exists public\\.${f}\\(`), f);
    assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`), f);
  }
  for (const f of ['ajustar_pago_prestador', 'ajustar_conta_do_orcamento', 'reservar_pix_prestador', 'trocar_itens_os', 'backup_tabelas']) assert.match(sql, new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role;`), f);
  for (const s of [sql, volta]) assert.doesNotMatch(s, /drop table|truncate/i);
});

test('toda tela da equipe que usa a chave de serviço confere quem entrou', async () => {
  const { globSync } = await import('node:fs');
  if (!globSync) return; // Node 20 (CI) não tem
  const raiz = new URL('../', import.meta.url).pathname;
  for (const f of globSync('app/{master,imobiliaria,prestador}/**/page.js', { cwd: raiz })) {
    const s = readFileSync(raiz + f, 'utf8');
    if (/supabase|createAdminClient/.test(s)) assert.match(s, /getProfile\(\)/, f);
  }
});
