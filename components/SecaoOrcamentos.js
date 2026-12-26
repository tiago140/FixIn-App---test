import Link from 'next/link';
import { Grupo } from '@/components/Lista';
import OrcamentoLinha from '@/components/OrcamentoLinha';
import ListaOrcamentos from '@/components/ListaOrcamentos';

const TETO_NA_PAGINA = 120; // acima disso o resto só no "ver todos" (evita página gigante)

// Um grupo do painel: título com a contagem e a soma, e uma linha por orçamento.
export default function SecaoOrcamentos({ titulo, lista, basePath, verTodosHref, mostrarCliente = true, limite = 5, veValores = false, papel = 'master' }) {
  if (!lista || lista.length === 0) return null;
  const naPagina = lista.slice(0, TETO_NA_PAGINA);

  return (
    <Grupo titulo={titulo} qtd={lista.length} total={veValores ? lista.reduce((a, o) => a + (Number(o.total) || 0), 0) : undefined}
      acao={lista.length > naPagina.length && <Link href={verTodosHref} className="text-xs font-medium text-marinho/75 underline">Ver todos</Link>}>
      <ListaOrcamentos limite={limite}>
        {naPagina.map((o) => (
          <OrcamentoLinha key={o.id} o={o} basePath={basePath} mostrarCliente={mostrarCliente} veValores={veValores} papel={papel} />
        ))}
      </ListaOrcamentos>
    </Grupo>
  );
}
