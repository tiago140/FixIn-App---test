import Link from 'next/link';
import { CheckCircle2, ArrowUpRight } from 'lucide-react';

// Faixa "o que pede ação hoje": só aparece o que tem número, cada item leva direto à lista certa.
export default function HojeAcao({ itens, escuro = false }) {
  const ativos = (itens || []).filter((i) => i.n > 0);
  return (
    <section className="mb-5">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className={`text-base font-bold flex items-center gap-2 ${escuro ? 'text-white' : 'text-marinho'}`}>
          <span className="relative flex w-2.5 h-2.5">
            <span className={`absolute inline-flex w-full h-full rounded-full opacity-60 ${ativos.length ? 'animate-ping bg-erro' : 'bg-sucesso'}`} />
            <span className={`relative inline-flex w-2.5 h-2.5 rounded-full ${ativos.length ? 'bg-erro' : 'bg-sucesso'}`} />
          </span>
          Pede ação hoje
        </h2>
        {!ativos.length && <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${escuro ? 'text-emerald-300' : 'text-sucesso'}`}><CheckCircle2 size={16} /> Tudo em dia</span>}
      </div>
      {ativos.length > 0 && (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3">
          {ativos.map((i) => {
            const erro = i.tom === 'erro';
            return (
              <Link key={i.rotulo} href={i.href} className={`group relative overflow-hidden rounded-2xl px-4 py-3.5 ${escuro ? 'bg-[#122038] border hover:bg-[#19294A] transition' : 'card card-link'}`} style={{ borderColor: escuro ? (erro ? 'rgba(251,113,133,.45)' : 'rgba(251,191,36,.35)') : (erro ? '#B4231855' : '#8A5A0055') }}>
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5" style={{ background: `linear-gradient(90deg, ${erro ? '#B42318' : '#D9A441'}, transparent)` }} />
                <span className="flex items-start justify-between gap-2">
                  <span className={`block font-slab text-4xl font-bold leading-none tabular-nums ${erro ? (escuro ? 'text-rose-400' : 'text-erro') : (escuro ? 'text-white' : 'text-marinho')}`}>{i.n}</span>
                  <ArrowUpRight size={18} className={escuro ? 'text-slate-300 group-hover:text-white transition' : 'text-marinho/50 group-hover:text-marinho transition'} aria-hidden="true" />
                </span>
                <span className={`block text-sm mt-2 leading-snug ${escuro ? 'text-slate-100' : 'text-marinho/80'}`}>{i.rotulo}</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
