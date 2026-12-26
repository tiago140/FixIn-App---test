'use client';
import { useState } from 'react';
import { fmtBRL, fmtDate } from '@/lib/format';
import { somarDias } from '@/lib/lancamentos';

const DIAS = 30;
const dia = (d) => fmtDate(d).slice(0, 5);
const mil = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString('pt-BR'));

// Linha do saldo previsto (cheia) e a mesma linha se os clientes atrasados pagarem (tracejada). Cada ponto abre o dia na agenda.
export default function CaixaPrevisto({ caixa, hoje, saldo, onDia }) {
  const [sel, setSel] = useState(null);
  const extra = caixa.seAtrasados - caixa.fim;
  const alturas = [caixa.inicio, ...caixa.pontos.map((p) => p.saldo)];
  const max0 = Math.max(...alturas, ...alturas.map((v) => v + extra), 100), min = Math.min(0, ...alturas);
  const passo = [1, 2, 2.5, 5, 10].map((n) => n * 10 ** Math.floor(Math.log10((max0 - min) / 3))).find((n) => n * 4 >= max0 - min) || max0;
  const base = min * 1.2, topo = Math.ceil(max0 / passo) * passo; // abaixo de zero, só o espaço que a linha usa
  const linhasEixo = []; for (let v = Math.ceil(base / passo) * passo; v <= topo + 0.01; v += passo) linhasEixo.push(v || 0);
  const pos = (d) => Math.round((new Date(`${d}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 864e5) / DIAS * 100;
  const y = (v) => (1 - (v - base) / (topo - base)) * 100;
  const caminho = (soma) => {
    const jaHoje = caixa.pontos[0]?.data === hoje;
    let ant = jaHoje ? caixa.pontos[0].saldo : caixa.inicio, d = `M0 ${y(ant + soma)}`;
    for (const p of jaHoje ? caixa.pontos.slice(1) : caixa.pontos) { d += ` L${pos(p.data)} ${y(ant + soma)} L${pos(p.data)} ${y(p.saldo + soma)}`; ant = p.saldo; }
    return `${d} L100 ${y(ant + soma)}`;
  };
  const p = caixa.pontos[sel];
  return (
    <section className="painel p-5 sm:p-6" aria-label="Caixa previsto">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3 text-marinho">
        <div><h2 className="text-sm text-marinho/75">Caixa em {dia(caixa.data)}, {saldo == null ? 'sem o saldo do Asaas' : 'sem contar os atrasados'}</h2><p className={`text-3xl sm:text-4xl font-semibold tabular-nums whitespace-nowrap ${caixa.fim < 0 ? 'text-erro' : ''}`}>{fmtBRL(caixa.fim)}</p></div>
        <div><p className="text-xs text-marinho/75">Hoje no Asaas</p><p className="text-lg font-semibold tabular-nums whitespace-nowrap">{saldo == null ? 'Falta conferir' : fmtBRL(saldo)}</p></div>
        {extra > 0 && <div><p className="text-xs text-marinho/75">Se os atrasados pagarem</p><p className="text-lg font-semibold tabular-nums whitespace-nowrap text-verde">{fmtBRL(caixa.seAtrasados)}</p></div>}
      </div>
      <p aria-live="polite" className="mt-4 text-sm text-marinho min-h-[1.25rem]">{p ? <><b className="font-semibold">{dia(p.data)}: {fmtBRL(p.saldo)}</b> <span className="text-marinho/75">{[p.entra && `entra ${fmtBRL(p.entra)}`, p.sai && `sai ${fmtBRL(p.sai)}`].filter(Boolean).join(', ')} ({p.nomes.slice(0, 2).join(' e ')}{p.nomes.length > 2 ? ` e mais ${p.nomes.length - 2}` : ''})</span></> : <span className="text-marinho/75">{caixa.pontos.length ? 'Passe nos pontos para ver o que muda em cada dia.' : 'Nada vence nos próximos 30 dias. O caixa só cresce se os atrasados pagarem.'}</span>}</p>
      <div className="relative h-52 mt-4 mb-7 ml-14 mr-1">
        {linhasEixo.map((v) => <div key={v} aria-hidden="true" className="absolute inset-x-0 border-t" style={{ top: `${y(v)}%`, borderColor: v === 0 ? 'var(--p-mut)' : 'var(--p-trilho)' }}><span className="absolute right-full mr-2.5 -translate-y-1/2 text-xs tabular-nums whitespace-nowrap text-marinho/75">{mil(v)}</span></div>)}
        <svg role="img" aria-label={`Saldo previsto: de ${fmtBRL(caixa.inicio)} hoje para ${fmtBRL(caixa.fim)} em ${fmtDate(caixa.data)}`} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
          <path d={`${caminho(0)} L100 ${y(0)} L0 ${y(0)} Z`} fill="var(--t-entra)" />
          {extra > 0 && <path d={caminho(extra)} fill="none" stroke="var(--g-entra)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}
          <path d={caminho(0)} fill="none" stroke="var(--g-entra)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {extra > 0 && <span className="absolute right-0 -translate-y-full pb-1 text-xs font-medium text-verde whitespace-nowrap" style={{ top: `${y(caixa.seAtrasados)}%` }}>Com os atrasados pagos</span>}
        {caixa.pontos.map((x, n) => (
          <button key={x.data} type="button" onMouseEnter={() => setSel(n)} onFocus={() => setSel(n)} onClick={() => { setSel(n); onDia(x.data); }} aria-label={`${fmtDate(x.data)}: caixa de ${fmtBRL(x.saldo)}. Abrir o dia na agenda`} className="absolute w-8 h-8 -ml-4 -mt-4 grid place-items-center" style={{ left: `${pos(x.data)}%`, top: `${y(x.saldo)}%` }}>
            <span className={`rounded-full border-[3px] ${sel === n ? 'w-5 h-5' : 'w-4 h-4'}`} style={{ background: 'var(--g-entra)', borderColor: 'var(--card)' }} />
          </button>
        ))}
        {[0, 10, 20, 30].map((n) => <span key={n} aria-hidden="true" className={`absolute top-full mt-2 text-xs text-marinho/75 tabular-nums ${n === 0 ? '' : n === 30 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${n / DIAS * 100}%` }}>{n ? dia(somarDias(hoje, n)) : 'Hoje'}</span>)}
      </div>
    </section>
  );
}
