import { Grupo, Linha, Vazio } from '@/components/Lista';
import { ETAPAS } from '@/lib/etapasAcomp';
import { fmtDate } from '@/lib/format';

// O que está travado vem primeiro; o que terminou, por último.
const ORDEM = ['aguardando_material', 'em_execucao', 'iniciada', 'aprovado', 'concluida'];

// Obras em acompanhamento, por etapa. itens: { a: acompanhamento, o: orçamento }
export default function ListaObras({ itens, base, vazio }) {
  if (!itens.length) return <Vazio>{vazio}</Vazio>;
  return ORDEM.map((id) => {
    const ls = itens.filter(({ a }) => a.etapa === id);
    return (
      <Grupo key={id} titulo={ETAPAS.find((e) => e.id === id).label} qtd={ls.length}>
        {ls.map(({ a, o }) => (
          <Linha key={a.id} href={`${base}/${a.id}`} titulo={o.endereco} sub={o.numero} quem={o.clientes?.nome_empresa || ''} info={`Atualizado em ${fmtDate(a.atualizado_em)}`}
            valor={<span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-14 h-1 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }}><span className="block h-full" style={{ width: `${a.percentual}%`, background: 'var(--c-verde)' }} /></span>{a.percentual}%</span>} />
        ))}
      </Grupo>
    );
  });
}
