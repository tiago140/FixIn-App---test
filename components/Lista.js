import Link from 'next/link';
import { fmtBRL } from '@/lib/format';

// Lista agrupada, o jeito padrão de mostrar qualquer coleção no app: título do grupo, traço e uma linha por item.
export function Grupo({ titulo, qtd, total, acao, children }) {
  if (!qtd) return null;
  return (
    <section aria-label={titulo} className="mb-9">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-marinho pb-2">
        <h2 className="text-sm font-semibold text-marinho flex-1">{titulo} <span className="font-normal text-marinho/75">{qtd}</span></h2>
        {acao}
        {total != null && <span className="text-sm font-semibold tabular-nums text-marinho">{fmtBRL(total)}</span>}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

// Colunas: título (com sub embaixo), quem, info, valor e ações. Só ocupa espaço a coluna que a tela passar (use null para "vazio").
// larguraAcoes: fixa quando o número de botões muda de uma linha para outra, senão as colunas desalinham.
export function Linha({ href, titulo, sub, quem, info, valor, acoes, larguraAcoes = 'minmax(104px,auto)', children, ...resto }) {
  const colunas = ['minmax(0,1.5fr)', quem !== undefined && 'minmax(0,1fr)', info !== undefined && 'minmax(0,170px)', valor !== undefined && '120px', acoes !== undefined && larguraAcoes].filter(Boolean).join(' ');
  return (
    <li className="border-b border-linha" {...resto}>
      <div style={{ '--colunas': colunas }} className={`relative grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[var(--colunas)] gap-x-4 gap-y-1 items-center py-3 text-sm text-marinho ${href ? '-mx-3 px-3 rounded-lg hover:bg-marinho/5' : ''}`}>
        <span className={`min-w-0 ${valor !== undefined ? 'row-start-1 md:row-auto' : 'col-span-2 md:col-span-1'}`}>
          {href ? <Link href={href} className="block font-medium break-words after:absolute after:inset-0">{titulo}</Link> : <span className="block font-medium break-words">{titulo}</span>}
          {sub && <span className="block text-xs text-marinho/75 break-words">{sub}</span>}
        </span>
        {quem !== undefined && <span className="min-w-0 text-marinho/75 break-words">{quem}</span>}
        {info !== undefined && <span className="min-w-0 text-right md:text-left text-marinho/75">{info}</span>}
        {valor !== undefined && <span className="col-start-2 row-start-1 md:col-auto md:row-auto text-right tabular-nums font-semibold whitespace-nowrap">{valor}</span>}
        {acoes !== undefined && <span className="relative z-10 col-span-2 md:col-span-1 flex flex-wrap gap-2 md:justify-end">{acoes}</span>}
      </div>
      {children}
    </li>
  );
}

// Filtros da tela: até quatro ou cinco opções por linha. itens: [href, rótulo, ativo, quantidade?]
export function Filtros({ itens, rotulo, className = 'mb-6' }) {
  return (
    <nav aria-label={rotulo || 'Filtros'} className={`flex items-center gap-1 overflow-x-auto -ml-3 ${className}`}>
      {rotulo && <span className="pl-3 pr-1 text-xs text-marinho/75 whitespace-nowrap">{rotulo}</span>}
      {itens.map(([href, nome, ativo, qtd]) => (
        <Link key={href + nome} href={href} aria-current={ativo ? 'true' : undefined} className={`rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${ativo ? 'bg-marinho/10 text-marinho' : 'text-marinho/75 hover:text-marinho'}`}>{nome}{qtd != null && <span className="font-normal tabular-nums"> {qtd}</span>}</Link>
      ))}
    </nav>
  );
}

export const Vazio = ({ children }) => <p className="py-14 text-center text-sm text-marinho/75">{children}</p>;
