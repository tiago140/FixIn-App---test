import Link from 'next/link';
import SecaoOrcamentos from '@/components/SecaoOrcamentos';
import BuscaOrcamento from '@/components/BuscaOrcamento';
import FunilOrcamentos from '@/components/FunilOrcamentos';
import PainelAnalitico from '@/components/PainelAnalitico';
import { agruparPorEtapa } from '@/lib/painel';

// `orcamentos`: lista já normalizada pela página (campos total, valor_pago, em_atraso, prestador_nome...).
// `veValores`: false para o operacional da imobiliária — nenhum valor em R$ é desenhado.
export default function PainelConteudo({ orcamentos, papel = 'master', veValores = true, agora, escopo = null, enxuto = false }) {
  const lista = orcamentos || [];
  const g = agruparPorEtapa(lista);

  const master = papel === 'master';
  const basePath = master ? '/master/orcamentos' : '/imobiliaria/orcamentos';
  const verTodosHref = master ? '/master/orcamentos' : '/imobiliaria/kanban';

  const secoes = master
    ? [
        ['Em atraso', g.atrasados],
        ['Novas solicitações, para orçar', g.solicitados],
        ['Em análise pela FixIn', g.emAnalise],
        ['Aguardando a imobiliária', g.aguardando],
        ['Aprovado / em execução', g.andamento],
        ['Finalizado', g.finalizados],
        ['Rejeitado', g.rejeitados],
      ]
    : [
        ['Em atraso', g.atrasados],
        ['Aguardando sua aprovação', g.aguardando],
        ['Solicitados (a FixIn vai orçar)', g.solicitados],
        ['Em análise pela FixIn', g.emAnalise],
        ['Aprovado / em execução', g.andamento],
        ['Finalizado', g.finalizados],
        ['Rejeitado', g.rejeitados],
      ];

  return (
    <>
      {master && veValores && !enxuto && <PainelAnalitico orcamentos={lista} escopo={escopo} agora={agora || new Date()} />}

      {!master && <Link href="/imobiliaria/solicitar" className="btn btn-primario mb-8">Nova solicitação</Link>}

      {lista.length > 5 && <BuscaOrcamento orcamentos={lista} basePath={basePath} mostrarCliente={master} />}

      <FunilOrcamentos orcamentos={lista} papel={papel} veValores={veValores && !enxuto} agora={agora || new Date()} escopo={escopo} />

      <div id="lista-orcamentos" className="scroll-mt-20">
      {secoes.map(([titulo, itens]) => (
        <SecaoOrcamentos
          key={titulo}
          titulo={titulo}
          lista={itens}
          basePath={basePath}
          verTodosHref={verTodosHref}
          mostrarCliente={master}
          veValores={veValores}
          papel={papel}
          limite={['Finalizado', 'Rejeitado'].includes(titulo) ? 3 : 5}
        />
      ))}

      {lista.length === 0 && (
        <div className="py-14 text-center text-sm text-marinho/75">
          {master ? 'Nenhum orçamento ainda. Crie um na aba Orçamentos.' : 'Nenhum orçamento ainda.'}
        </div>
      )}
      </div>
    </>
  );
}
