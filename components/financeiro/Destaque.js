import Link from 'next/link';
import { fmtBRL } from '@/lib/format';

// Topo comum das telas de dinheiro: um número grande, uma frase que o explica e, ao lado, o gráfico (children).
export function Destaque({ rotulo, valor, texto, children }) {
  return (
    <section className="grid lg:grid-cols-2 gap-x-12 gap-y-6 items-end mb-6">
      <div>
        <div className="text-sm text-marinho/75">{rotulo}</div>
        <div className={`font-bold tabular-nums leading-tight text-4xl sm:text-5xl ${valor < 0 ? 'text-erro' : 'text-sucesso'}`}>{fmtBRL(valor)}</div>
        <div className="text-sm text-marinho mt-1.5">{texto}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function Barra({ rotulo, valor, total, cor }) {
  const pct = total > 0 ? Math.min(100, (valor / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm text-marinho"><span className="min-w-0 truncate">{rotulo}</span><span className="tabular-nums whitespace-nowrap"><b>{fmtBRL(valor)}</b> de {fmtBRL(total)}</span></div>
      <div className="h-2 rounded-full overflow-hidden mt-1.5" style={{ background: 'var(--p-trilho)' }}><div className="h-full rounded-full" style={{ width: `${pct}%`, background: cor }} /></div>
    </div>
  );
}

// Barra única dividida em partes, com legenda. Partes: { nome, valor, cor }.
export function Divisao({ partes, formato = fmtBRL }) {
  const total = partes.reduce((a, p) => a + p.valor, 0);
  return (
    <div>
      <div className="flex h-8 rounded-lg overflow-hidden" style={{ background: 'var(--p-trilho)' }} aria-hidden="true">
        {total > 0 && partes.map((p) => <div key={p.nome} style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 mt-2.5 text-sm text-marinho">
        {partes.map((p) => <li key={p.nome} className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.cor }} />{p.nome} <b className="tabular-nums">{formato(p.valor)}</b></li>)}
      </ul>
    </div>
  );
}

const ABAS = [['movimento', 'Receber e pagar', '/master/financeiro'], ['resultado', 'Resultado (DRE)', '/master/financeiro/dre'], ['notas', 'Notas e recibos', '/master/financeiro/notas']];

export function TopoFinanceiro({ aba }) {
  return (
    <header className="flex flex-wrap items-end gap-x-8 gap-y-1 border-b border-linha mb-6">
      <h1 className="text-2xl font-bold text-marinho pb-2.5">Financeiro</h1>
      <nav aria-label="Financeiro" className="flex gap-6 overflow-x-auto">
        {ABAS.map(([k, nome, href]) => (
          <Link key={k} href={href} aria-current={aba === k ? 'page' : undefined} className={`whitespace-nowrap pb-3 pt-1 text-sm font-semibold border-b-[3px] ${aba === k ? 'border-verde text-marinho' : 'border-transparent text-marinho/75 hover:text-marinho'}`}>{nome}</Link>
        ))}
      </nav>
    </header>
  );
}
