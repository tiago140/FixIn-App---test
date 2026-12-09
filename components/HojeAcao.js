import Link from 'next/link';

// Faixa "o que pede ação hoje": só aparece o que tem número, cada item leva direto à lista certa.
export default function HojeAcao({ itens }) {
  const ativos = (itens || []).filter((i) => i.n > 0);
  return (
    <div className="card rounded-xl p-4 mb-4">
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="font-semibold">Pede ação hoje</h2>
        {!ativos.length && <span className="text-sm text-sucesso font-semibold">Tudo em dia</span>}
      </div>
      {ativos.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {ativos.map((i) => (
            <Link key={i.rotulo} href={i.href} className={`rounded-lg border px-3 py-2.5 hover:shadow-sm transition-shadow ${i.tom === 'erro' ? 'border-erro/40 bg-erro/5' : 'border-alerta/40 bg-alerta/10'}`}>
              <span className="block text-2xl font-bold leading-none">{i.n}</span>
              <span className="block text-xs mt-1 text-marinho/70">{i.rotulo}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
