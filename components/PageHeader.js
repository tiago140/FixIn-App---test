// Cabeçalho padrão de todas as telas: título, de quem é (imobiliária), uma linha de explicação e o botão principal à direita.
export default function PageHeader({ titulo, subtitulo, etiqueta, direita }) {
  return (
    <header className="page-header mb-7 border-b border-linha pb-3 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-xl font-semibold leading-tight text-marinho">{titulo}{etiqueta && <span className="font-normal text-marinho/75">, {etiqueta}</span>}</h1>
        {subtitulo && <p className="text-sm text-marinho/75 mt-1">{subtitulo}</p>}
      </div>
      {direita && <div className="flex flex-wrap items-center gap-2">{direita}</div>}
    </header>
  );
}
