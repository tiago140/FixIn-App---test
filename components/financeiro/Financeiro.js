import Link from 'next/link';
import { fmtBRL } from '@/lib/format';

// Uma conta armada, como no papel: as linhas, um traço e o resultado. Linhas: { nome, valor, nota, subtotal }.
export function Conta({ linhas, total }) {
  return (
    <dl className="text-sm text-marinho">
      {linhas.map((l) => (
        <div key={l.nome} className={`flex items-baseline justify-between gap-4 py-1.5 ${l.subtotal ? 'border-t border-linha font-semibold' : ''}`}>
          <dt>{l.nome}{l.nota && <span className="block text-xs font-normal text-marinho/75">{l.nota}</span>}</dt>
          <dd className="tabular-nums whitespace-nowrap">{fmtBRL(l.valor)}</dd>
        </div>
      ))}
      {total && (
        <div className="flex items-baseline justify-between gap-4 border-t-2 border-marinho mt-1.5 pt-2.5">
          <dt className="font-semibold">{total.nome}{total.nota && <span className="block text-xs font-normal text-marinho/75">{total.nota}</span>}</dt>
          <dd className={`tabular-nums whitespace-nowrap text-2xl font-semibold ${total.valor < 0 ? 'text-erro' : ''}`}>{fmtBRL(total.valor)}</dd>
        </div>
      )}
    </dl>
  );
}

const curto = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) < 100000 ? 1 : 0 })} mil` : Math.round(v).toLocaleString('pt-BR'));

// Topo do eixo: o primeiro número redondo que cobre o maior valor e divide em quatro.
function topoEixo(max) {
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((n) => n * p).find((n) => n >= max);
}

// Colunas lado a lado. series: [{ chave, nome, cor }]; grupos: [{ nome, curto (no celular), nota, ...valores }]; faixas: [{ nome, tamanho, erro }] divide o eixo em trechos.
export function Colunas({ grupos, series, faixas, valores = true, altura = 240 }) {
  const max = Math.max(0, ...grupos.flatMap((g) => series.map((s) => g[s.chave])));
  if (!max) return <p className="py-14 text-center text-sm text-marinho/75">Sem valores para mostrar neste período.</p>;
  const topo = topoEixo(max);
  return (
    <figure>
      {series.length > 1 && (
        <figcaption className="flex gap-5 text-xs text-marinho mb-5">
          {series.map((s) => <span key={s.chave} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: s.cor }} />{s.nome}</span>)}
        </figcaption>
      )}
      <div className="relative pl-[3.25rem]">
        {[4, 3, 2, 1, 0].map((n) => (
          <div key={n} aria-hidden="true" className="absolute left-0 right-0 flex items-center gap-2" style={{ top: altura * (1 - n / 4), height: 0 }}>
            <span className="w-11 text-right text-xs tabular-nums whitespace-nowrap text-marinho/75">{n ? curto((topo * n) / 4) : 0}</span>
            <span className="flex-1 border-t" style={{ borderColor: n ? 'var(--p-trilho)' : 'var(--p-mut)' }} />
          </div>
        ))}
        <ul className="relative grid" style={{ gridTemplateColumns: `repeat(${grupos.length}, minmax(0, 1fr))` }}>
          {grupos.map((g, n) => (
            <li key={g.nome} tabIndex={0} aria-label={`${g.nome}: ${series.map((s) => `${s.nome} ${fmtBRL(g[s.chave])}`).join(', ')}`} className="group relative rounded-lg">
              <div className="flex items-end justify-center gap-0.5 px-[10%] rounded-t-lg group-hover:bg-marinho/5" style={{ height: altura }}>
                {series.map((s, k) => (
                  <div key={s.chave} className="relative w-full" style={{ maxWidth: series.length > 1 ? 34 : 48, height: g[s.chave] > 0 ? `max(3px, ${(g[s.chave] / topo) * 100}%)` : 0, background: s.cor, borderRadius: '5px 5px 0 0' }}>
                    {valores && g[s.chave] > 0 && <span className={`absolute bottom-full pb-1 text-xs font-semibold tabular-nums whitespace-nowrap text-marinho ${series.length === 1 ? 'left-1/2 -translate-x-1/2' : k ? 'hidden sm:block left-0' : 'hidden sm:block right-0'}`}>{curto(g[s.chave])}</span>}
                  </div>
                ))}
              </div>
              <div className="pt-2 px-0.5 text-center text-xs text-marinho leading-tight"><span className="sm:hidden">{g.curto || g.nome}</span><span className="hidden sm:inline">{g.nome}</span>{g.nota && <span className="hidden sm:block text-marinho/75 mt-0.5 whitespace-nowrap">{g.nota}</span>}</div>
              <div role="presentation" className={`pointer-events-none absolute z-20 top-2 hidden group-hover:block group-focus:block rounded-lg border border-linha bg-white px-3 py-2 text-xs text-marinho shadow-lg whitespace-nowrap ${n < grupos.length / 2 ? 'left-1/2' : 'right-1/2'}`}>
                <b className="block font-semibold mb-1">{g.nome}</b>
                {series.map((s) => <span key={s.chave} className="flex items-center justify-between gap-4 tabular-nums"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-[2px]" style={{ background: s.cor }} />{s.nome}</span>{fmtBRL(g[s.chave])}</span>)}
              </div>
            </li>
          ))}
        </ul>
        {faixas && (
          <div className="grid gap-x-3 mt-3" style={{ gridTemplateColumns: faixas.map((f) => `${f.tamanho}fr`).join(' ') }}>
            {faixas.map((f) => <div key={f.nome} className={`border-t-2 pt-1.5 text-center text-xs font-semibold ${f.erro ? 'text-erro' : 'text-marinho'}`} style={{ borderColor: f.erro ? 'var(--c-rosa)' : 'var(--p-mut)' }}>{f.nome}</div>)}
          </div>
        )}
      </div>
    </figure>
  );
}

// Barras deitadas, da maior para a menor. itens: [{ chave, nome, valor, nota, erro }]
export function Barras({ itens, cor }) {
  const max = Math.max(...itens.map((x) => x.valor), 1);
  return (
    <ul className="space-y-3 text-sm text-marinho">
      {itens.map((x) => (
        <li key={x.chave}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate" title={x.nome}>{x.nome}</span><span className="font-semibold tabular-nums whitespace-nowrap">{fmtBRL(x.valor)}</span></div>
          <div className="h-2 mt-1.5 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }}><div className="h-full rounded-full" style={{ width: `${Math.max(1, (x.valor / max) * 100)}%`, background: cor }} /></div>
          {x.nota && <p className={`mt-1 text-xs ${x.erro ? 'text-erro' : 'text-marinho/75'}`}>{x.nota}</p>}
        </li>
      ))}
    </ul>
  );
}

export const ENTRA = { chave: 'entra', nome: 'A receber', cor: 'var(--g-entra)' };
export const SAI = { chave: 'sai', nome: 'A pagar', cor: 'var(--g-sai)' };

const ABAS = [['movimento', 'Receber e pagar', '/master/financeiro'], ['conciliacao', 'Conciliação', '/master/financeiro/conciliacao'], ['resultado', 'Resultado', '/master/financeiro/dre'], ['notas', 'Notas e recibos', '/master/financeiro/notas']];

export function TopoFinanceiro({ aba }) {
  return (
    <header className="flex flex-wrap items-end gap-x-8 gap-y-1 border-b border-linha mb-7">
      <h1 className="text-xl font-semibold text-marinho pb-3">Financeiro</h1>
      <nav aria-label="Financeiro" className="flex gap-6 overflow-x-auto">
        {ABAS.map(([k, nome, href]) => (
          <Link key={k} href={href} aria-current={aba === k ? 'page' : undefined} className={`whitespace-nowrap pb-3 pt-1 text-sm font-medium border-b-2 ${aba === k ? 'border-marinho text-marinho' : 'border-transparent text-marinho/75 hover:text-marinho'}`}>{nome}</Link>
        ))}
      </nav>
    </header>
  );
}
