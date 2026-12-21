import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';

// Faixa "o que pede ação hoje": só aparece o que tem número, cada item leva direto à lista certa.
export default function HojeAcao({ itens }) {
  const ativos = (itens || []).filter((i) => i.n > 0);
  return (
    <section className="mb-5">
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-base font-semibold text-marinho">Pede ação hoje</h2>
        {!ativos.length && <span className="inline-flex items-center gap-1.5 text-sm text-sucesso font-semibold"><CheckCircle2 size={16} /> Tudo em dia</span>}
      </div>
      {ativos.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {ativos.map((i) => (
            <Link key={i.rotulo} href={i.href} className={`card card-link border-l-4 px-4 py-3 ${i.tom === 'erro' ? 'border-l-erro' : 'border-l-alerta'}`}>
              <span className="block text-3xl font-bold leading-none tabular-nums text-marinho">{i.n}</span>
              <span className="block text-sm mt-1.5 text-marinho/75">{i.rotulo}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
