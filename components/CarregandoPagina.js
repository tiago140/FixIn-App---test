// Esqueleto de carregamento: aparece na hora enquanto a página busca os dados (sensação de velocidade).
// Imita o desenho da tela (topo, título, cartões e lista) para a página não "pular" quando chega.
export default function CarregandoPagina({ cartoes = 4, linhas = 6 }) {
  const bloco = 'animate-pulse rounded-lg bg-slate-200';
  return (
    <div role="status" aria-live="polite" aria-label="Carregando" className="min-h-screen bg-papel">
      <div className="h-14 bg-white border-b border-linha flex items-center px-4">
        <div className={`${bloco} h-6 w-28`} />
        <div className={`${bloco} h-8 w-8 rounded-full ml-auto`} />
      </div>
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className={`${bloco} h-10 w-10`} />
          <div className="space-y-2"><div className={`${bloco} h-6 w-56`} /><div className={`${bloco} h-3.5 w-80 max-w-full`} /></div>
        </div>
        {cartoes > 0 && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: cartoes }, (_, i) => (
            <div key={i} className="card p-4 space-y-3"><div className={`${bloco} h-3.5 w-24`} /><div className={`${bloco} h-8 w-16`} /></div>
          ))}
        </div>}
        <div className="card divide-y divide-linha">
          {Array.from({ length: linhas }, (_, i) => (
            <div key={i} className="p-4 flex items-center gap-4">
              <div className={`${bloco} h-4 w-1/4`} /><div className={`${bloco} h-4 flex-1`} /><div className={`${bloco} h-6 w-20 rounded-full`} />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Carregando…</span>
    </div>
  );
}
