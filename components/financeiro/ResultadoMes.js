'use client';
import { useEffect, useRef, useState } from 'react';
import { fmtBRL } from '@/lib/format';
import { Conta } from '@/components/financeiro/Financeiro';

const NOMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const mil = (v) => (v === 0 ? '–' : `${v > 0 ? '+' : '−'}${Math.abs(v) >= 1000 ? `${Math.abs(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.round(Math.abs(v))}`);

// Os 12 meses do ano; o mês tocado abre a conta dele. meses: [{ curto, entra, sai, linhas: [{ nome, valor }], sobra }]
export default function ResultadoMes({ meses, ano, inicial, children }) {
  const [n, setN] = useState(inicial);
  const rolo = useRef(null);
  useEffect(() => { const r = rolo.current; r.scrollLeft = (r.scrollWidth * (inicial + 1)) / 12 - r.clientWidth; }, [inicial]); // no celular, abre já no mês escolhido
  const max = Math.max(1, ...meses.flatMap((m) => [m.entra, m.sai])), m = meses[n];
  return (<>
    <section className="painel p-5 sm:p-6" aria-label={`Meses de ${ano}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 mb-5 text-marinho">
        <div><h2 className="text-sm font-semibold">{ano}, mês a mês</h2><p className="text-xs text-marinho/75">Toque em um mês para ver a conta dele</p></div>
        <span className="flex gap-4 text-xs">{[['Entrou', '--g-entra'], ['Saiu', '--g-sai']].map(([t, c]) => <span key={t} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: `var(${c})` }} />{t}</span>)}</span>
      </div>
      <div ref={rolo} className="overflow-x-auto"><div className="flex gap-1.5 min-w-[680px]">
        {meses.map((x, i) => (
          <button key={x.curto} type="button" aria-pressed={i === n} onClick={() => setN(i)} aria-label={`${NOMES[i]}: entrou ${fmtBRL(x.entra)}, saiu ${fmtBRL(x.sai)}, sobrou ${fmtBRL(x.sobra)}`} className={`flex-1 min-w-0 rounded-[10px] border-2 px-1 py-2.5 text-xs text-marinho ${i === n ? 'border-marinho bg-marinho/5' : 'border-transparent hover:bg-marinho/5'}`}>
            <span className="flex items-end justify-center gap-0.5 h-44 border-b border-linha">
              {[[x.entra, '--g-entra'], [x.sai, '--g-sai']].map(([v, c]) => <span key={c} className="w-[38%] max-w-[24px] rounded-t" style={{ height: v > 0 ? `max(3px, ${(v / max) * 100}%)` : 0, background: `var(${c})` }} />)}
            </span>
            <b className="block pt-2 font-semibold">{x.curto}</b><span className="block tabular-nums whitespace-nowrap text-marinho/75">{mil(x.sobra)}</span>
          </button>
        ))}
      </div></div>
    </section>
    <div className="grid md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)] gap-5">
      <section className="painel p-5 sm:p-6" aria-live="polite"><h2 className="text-sm font-semibold text-marinho mb-3">{NOMES[n]}</h2>
        <Conta linhas={m.linhas} total={{ nome: m.sobra >= 0 ? 'Sobrou' : 'Faltou', nota: m.entra > 0 ? `${((m.sobra / m.entra) * 100).toFixed(1).replace('.', ',')}% da receita` : 'sem receita no mês', valor: m.sobra }} />
      </section>
      {children}
    </div>
  </>);
}
