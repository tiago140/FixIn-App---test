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

// Da receita até o que sobrou, uma etapa por coluna. etapas: [{ nome, valor (negativo tira, positivo soma), total, cor }]; total mostra a coluna inteira desde o zero.
export function Cascata({ etapas }) {
  let atual = 0;
  const cols = etapas.map((e) => {
    const de = e.total ? 0 : atual, ate = e.total ? e.valor : atual + e.valor;
    atual = ate;
    return { ...e, baixo: Math.min(de, ate), alto: Math.max(de, ate) };
  });
  const max = Math.max(...cols.map((c) => c.alto), 1), min = Math.min(0, ...cols.map((c) => c.baixo)), pct = (v) => ((v - min) / (max - min)) * 86; // sobra 14% no topo para o valor
  return (
    <div className="overflow-x-auto"><ul className="flex gap-2 min-w-[400px] text-xs text-marinho">
      {cols.map((c) => (
        <li key={c.nome} className="flex-1 min-w-0 text-center">
          <div className="relative h-56">
            <span aria-hidden="true" className="absolute inset-x-0 border-t" style={{ bottom: `${pct(0)}%`, borderColor: 'var(--p-mut)' }} />
            <span aria-hidden="true" className="absolute inset-x-0 rounded-[5px]" style={{ bottom: `${pct(c.baixo)}%`, height: `max(2px, ${pct(c.alto) - pct(c.baixo)}%)`, background: c.cor ? c.cor : c.total && c.valor < 0 ? 'var(--g-erro)' : c.total ? 'var(--g-entra)' : 'var(--g-sai)' }} />
            <b className="absolute inset-x-0 pb-1 font-semibold tabular-nums whitespace-nowrap" style={{ bottom: `${pct(c.alto)}%` }}>{Math.round(c.valor).toLocaleString('pt-BR').replace('-', '−')}</b>
          </div>
          <span className="block pt-2 text-marinho/75">{c.nome}</span>
        </li>
      ))}
    </ul></div>
  );
}

// Barras deitadas, da maior para a menor. itens: [{ chave, nome, valor, nota, erro, href }]
export function Barras({ itens, cor }) {
  const max = Math.max(...itens.map((x) => x.valor), 1);
  return (
    <ul className="space-y-3 text-sm text-marinho">
      {itens.map((x) => (
        <li key={x.chave}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate" title={x.nome}>{x.href ? <Link href={x.href} className="hover:underline">{x.nome}</Link> : x.nome}</span><span className="font-semibold tabular-nums whitespace-nowrap">{fmtBRL(x.valor)}</span></div>
          <div className="h-2 mt-1.5 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }}><div className="h-full rounded-full" style={{ width: `${Math.max(1, (x.valor / max) * 100)}%`, background: cor }} /></div>
          {x.nota && <p className={`mt-1 text-xs ${x.erro ? 'text-erro' : 'text-marinho/75'}`}>{x.nota}</p>}
        </li>
      ))}
    </ul>
  );
}

export const ENTRA = { cor: 'var(--g-entra)' };

const ABAS = [['movimento', 'Receber e pagar', '/master/financeiro'], ['pagamentos', 'Quem pagou', '/master/financeiro/pagamentos'], ['conciliacao', 'Conciliação', '/master/financeiro/conciliacao'], ['resultado', 'Resultado', '/master/financeiro/dre'], ['notas', 'Notas e recibos', '/master/financeiro/notas']];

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
