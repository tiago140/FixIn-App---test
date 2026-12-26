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

const ABAS = [['movimento', 'Receber e pagar', '/master/financeiro'], ['resultado', 'Resultado', '/master/financeiro/dre'], ['notas', 'Notas e recibos', '/master/financeiro/notas']];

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
