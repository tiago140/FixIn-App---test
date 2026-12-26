// Bloco que o dia a dia quase não usa: fica fechado, com título e um resumo; abre com um clique. O conteúdo continua na página.
export default function Recolhivel({ titulo, resumo, aberto = false, children }) {
  return (
    <details open={aberto} className="card group">
      <summary className="flex cursor-pointer select-none items-center justify-between gap-3 py-4 text-sm font-semibold text-marinho">
        <span>{titulo}</span>
        <span className="flex items-center gap-2 text-xs font-normal text-marinho/75">{resumo}<span className="underline group-open:hidden">Abrir</span><span className="underline hidden group-open:inline">Fechar</span></span>
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}
