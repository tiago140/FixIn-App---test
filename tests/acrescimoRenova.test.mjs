import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { precosFinais, calcularTotalComMargem } from '../lib/format.js';

// A função publicada tem a própria cópia da conta (Deno não importa lib/). As duas precisam dar o mesmo valor.
const fonte = readFileSync(new URL('../supabase/functions/renova-garantia/index.ts', import.meta.url), 'utf8');
const trecho = fonte.slice(fonte.indexOf('const f = 1 + (Number(rv.margem_percentual)'), fonte.indexOf('const status = pronto ?')).replace(' as any[]', '');
const valoresDaRenova = new Function('rv', `${trecho}; return valores;`);

test('o valor que a Renova vê é o mesmo do PDF e da cobrança', () => {
  for (const itens of [[{ mo: 600, ma: 400 }], [{ mo: 0, ma: 50.2 }, { mo: 33.3, ma: 1 }], [{ mo: 0, ma: 80 }], [{ mo: 0, ma: 0 }], []]) for (const margem_percentual of [0, 33.333333]) for (const acrescimo of [0, 10]) {
    const v = valoresDaRenova({ itens, margem_percentual, acrescimo });
    assert.deepEqual(v, precosFinais(itens, margem_percentual, acrescimo).map((l) => l.mo + l.ma));
    assert.equal(v.reduce((a, b) => a + b, 0), calcularTotalComMargem(itens, margem_percentual, acrescimo));
  }
});
