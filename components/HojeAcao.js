import Link from 'next/link';
import { CheckCircle2, ArrowUpRight } from 'lucide-react';

// Faixa "o que pede ação hoje": só aparece o que tem número, cada item leva direto à lista certa.
export default function HojeAcao({ itens }) {
  const ativos = (itens || []).filter((i) => i.n > 0);
  return (
    <section className="mb-5">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="text-base font-bold text-marinho flex items-center gap-2">
          <span className="relative flex w-2.5 h-2.5">
            <span className={`absolute inline-flex w-full h-full rounded-full opacity-60 ${ativos.length ? 'animate-ping bg-erro' : 'bg-sucesso'}`} />
            <span className={`relative inline-flex w-2.5 h-2.5 rounded-full ${ativos.length ? 'bg-erro' : 'bg-sucesso'}`} />
          </span>
          Pede ação hoje
        </h2>
        {!ativos.length && <span className="inline-flex items-center gap-1.5 text-sm text-sucesso font-semibold"><CheckCircle2 size={16} /> Tudo em dia</span>}
      </div>
      {ativos.length > 0 && (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3">
          {ativos.map((i) => {
            const erro = i.tom === 'erro';
            return (
              <Link key={i.rotulo} href={i.href} className="card card-link group relative overflow-hidden rounded-2xl px-4 py-3.5" style={{ borderColor: erro ? '#B4231855' : '#8A5A0055' }}>
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5" style={{ background: `linear-gradient(90deg, ${erro ? '#B42318' : '#D9A441'}, transparent)` }} />
                <span className="flex items-start justify-between gap-2">
                  <span className={`block font-slab text-4xl font-bold leading-none tabular-nums ${erro ? 'text-erro' : 'text-marinho'}`}>{i.n}</span>
                  <ArrowUpRight size={18} className="text-marinho/50 group-hover:text-marinho transition" aria-hidden="true" />
                </span>
                <span className="block text-sm mt-2 text-marinho/80 leading-snug">{i.rotulo}</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
