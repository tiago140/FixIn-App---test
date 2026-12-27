'use client';
import { fmtBRL, fmtDate } from '@/lib/format';
import { emAberto, saldoAberto, somarDias } from '@/lib/lancamentos';

const SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const dow = (d) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;
const inteiro = (v) => Math.round(v).toLocaleString('pt-BR');
const soma = (ls, tipo) => ls.filter((l) => l.tipo === tipo).reduce((a, l) => a + saldoAberto(l), 0);

// O que entra e sai em cada dia das próximas cinco semanas. dia: 'atrasados' ou 'AAAA-MM-DD'.
export default function Agenda({ lancamentos, caixa, hoje, dia, setDia, aberta, abrir, tituloDe }) {
  const abertos = lancamentos.filter(emAberto);
  const inicio = somarDias(hoje, -dow(hoje));
  const dias = Array.from({ length: 35 }, (_, n) => somarDias(inicio, n));
  const atrasados = abertos.filter((l) => l.vencimento < hoje);
  const doDia = dia === 'atrasados' ? atrasados : abertos.filter((l) => l.vencimento === dia);
  const saldoEm = (d) => caixa.pontos.filter((p) => p.data <= d).at(-1)?.saldo ?? caixa.inicio;
  const depois = abertos.filter((l) => l.vencimento > dias[34]).length;
  const frase = [soma(doDia, 'receber') && `Entra ${fmtBRL(soma(doDia, 'receber'))}`, soma(doDia, 'pagar') && `sai ${fmtBRL(soma(doDia, 'pagar'))}`].filter(Boolean).join(', ') || 'Nada vence neste dia';
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
      <section className="painel p-4 sm:p-5" aria-label="Calendário">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-4">
          <h3 className="text-sm font-semibold text-marinho">{fmtDate(dias[0]).slice(0, 5)} a {fmtDate(dias[34]).slice(0, 5)}</h3>
          {atrasados.length > 0 && <button type="button" aria-pressed={dia === 'atrasados'} onClick={() => setDia('atrasados')} className="rounded-lg px-3 py-2 text-sm font-semibold text-erro" style={{ background: 'var(--t-erro)', boxShadow: dia === 'atrasados' ? 'inset 0 0 0 1.5px var(--c-rosa)' : 'none' }}>{atrasados.length === 1 ? '1 conta atrasada' : `${atrasados.length} contas atrasadas`}</button>}
          <span className="flex-1" />
          <span className="flex gap-4 text-xs text-marinho/75">{[['Entra', '--g-entra'], ['Sai', '--g-sai']].map(([n, c]) => <span key={n} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: `var(${c})` }} />{n}</span>)}</span>
        </div>
        <div className="overflow-x-auto"><div className="min-w-[640px] grid gap-1.5" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr)) 88px' }}>
          {SEMANA.map((s) => <span key={s} className="text-xs text-center text-marinho/75">{s}</span>)}<span className="text-xs text-marinho/75 pl-3 whitespace-nowrap">Caixa no fim</span>
          {dias.flatMap((d, n) => {
            const ls = abertos.filter((l) => l.vencimento === d), e = soma(ls, 'receber'), s = soma(ls, 'pagar'), passou = d < hoje, on = dia === d;
            const celula = (
              <button key={d} type="button" aria-pressed={on} onClick={() => setDia(d)} aria-label={`${fmtDate(d)}${e ? `, entra ${fmtBRL(e)}` : ''}${s ? `, sai ${fmtBRL(s)}` : ''}`}
                className={`min-w-0 min-h-[84px] rounded-[10px] border p-2 text-left flex flex-col gap-1 text-xs hover:border-marinho/50 ${on ? 'border-marinho' : 'border-linha'}`} style={{ background: passou ? 'var(--papel)' : 'var(--card)', boxShadow: on ? 'inset 0 0 0 1px currentColor' : 'none' }}>
                <span className={d === hoje ? 'font-semibold text-verde' : passou && ls.length ? 'font-semibold text-erro' : 'text-marinho/75'}>{d === hoje ? `Hoje, ${Number(d.slice(8))}` : d.endsWith('-01') ? fmtDate(d).slice(0, 5) : Number(d.slice(8))}</span>
                <span className="flex-1" />
                {e > 0 && <span className="rounded px-1.5 py-0.5 font-semibold tabular-nums text-verde truncate" style={{ background: 'var(--t-entra)' }}>{inteiro(e)}</span>}
                {s > 0 && <span className="rounded px-1.5 py-0.5 font-semibold tabular-nums truncate" style={{ background: 'var(--t-sai)', color: 'var(--c-azul)' }}>−{inteiro(s)}</span>}
              </button>
            );
            return n % 7 === 6 ? [celula, <div key={`s${d}`} className="flex flex-col justify-center border-l-2 pl-3 text-marinho" style={{ borderColor: 'var(--g-entra)' }}><b className="text-sm font-semibold tabular-nums whitespace-nowrap">{inteiro(saldoEm(d))}</b><span className="text-xs text-marinho/75">{fmtDate(d).slice(0, 5)}</span></div>] : [celula];
          })}
        </div></div>
        <p className="mt-4 text-xs text-marinho/75">O caixa no fim da semana não conta os clientes atrasados nem os prestadores que esperam por eles.{depois > 0 && ` ${depois === 1 ? '1 conta vence' : `${depois} contas vencem`} depois deste período.`}</p>
      </section>
      <section className="painel overflow-hidden" aria-live="polite">
        <div className="px-5 py-4 border-b border-linha"><h3 className="text-base font-semibold text-marinho">{dia === 'atrasados' ? 'Atrasados' : dia === hoje ? `Hoje, ${fmtDate(dia).slice(0, 5)}` : `${SEMANA[dow(dia)]}, ${fmtDate(dia).slice(0, 5)}`}</h3><p className="text-xs text-marinho/75">{frase}</p></div>
        <ul tabIndex={doDia.length > 6 ? 0 : undefined} aria-label="Contas do dia" className="max-h-[500px] overflow-y-auto">
          {doDia.map((l) => (
            <li key={l.id} className="border-b border-linha last:border-0">
              <button type="button" aria-expanded={aberta === (l.orcamento_id || l.id)} onClick={() => abrir(l.orcamento_id || l.id)} className={`w-full px-5 py-3 text-left text-sm text-marinho hover:bg-marinho/5 ${aberta === (l.orcamento_id || l.id) ? 'bg-marinho/5' : ''}`}>
                <span className="flex items-baseline justify-between gap-3"><b className="font-semibold min-w-0 break-words">{tituloDe(l)}</b><b className="font-semibold tabular-nums whitespace-nowrap" style={{ color: l.tipo === 'receber' ? 'var(--c-verde)' : 'var(--c-azul)' }}>{l.tipo === 'pagar' && '−'}{fmtBRL(saldoAberto(l))}</b></span>
                <span className="flex justify-between gap-3 text-xs text-marinho/75"><span className="min-w-0 truncate">{l.clientes?.nome_empresa || l.prestadores?.nome || l.categoria}</span>{dia === 'atrasados' && <span className="text-erro whitespace-nowrap">{fmtDate(l.vencimento).slice(0, 5)}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
        {!doDia.length && <p className="px-5 py-12 text-center text-sm text-marinho/75">Dia livre.</p>}
      </section>
    </div>
  );
}
