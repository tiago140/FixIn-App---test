import AlvoRolagem from '@/components/AlvoRolagem';
import { Grupo } from '@/components/Lista';
import { fmtBRL } from '@/lib/format';
import { SITUACOES, resumoPorSituacao, visaoDoTodo } from '@/lib/painel';

// Quantos orçamentos (e quanto dinheiro) em cada situação, e há quanto tempo os enviados esperam resposta.
// Cada linha clica e leva à lista abaixo, destacando os orçamentos que entram na conta.
// veValores = false (operacional da imobiliária): só quantidades, nenhum R$.
export default function FunilOrcamentos({ orcamentos, papel = 'master', veValores = true, agora = new Date(), escopo = null }) {
  const lista = orcamentos || [];
  if (lista.length === 0) return null;
  const v = visaoDoTodo(lista, agora);
  const quem = papel === 'master' ? 'master' : 'imobiliaria';
  const linhas = resumoPorSituacao(lista).filter((l) => l.qtd > 0).map((l) => ({ ...l, rotulo: SITUACOES.find((x) => x.chave === l.chave).rotulo[quem] }));

  const linha = (alvo, rotulo, qtd, valor, { nota, erro } = {}) => (
    <li key={alvo} className="border-b border-linha" data-situacao={alvo.replace('st-', '')}>
      <AlvoRolagem alvo={alvo} n={qtd} dica={false} rotulo={`Ver ${qtd} orçamento(s): ${rotulo}`} className="block">
        <span className={`-mx-3 px-3 rounded-lg hover:bg-marinho/5 grid ${veValores ? 'grid-cols-[minmax(0,1fr)_2.5rem_8rem]' : 'grid-cols-[minmax(0,1fr)_2.5rem]'} gap-x-4 items-baseline py-2.5 text-sm ${erro ? 'text-erro' : 'text-marinho'}`}>
          <span>{rotulo}{nota && <span className="block text-xs text-marinho/75">{nota}</span>}</span>
          <span className="text-right tabular-nums">{qtd}</span>
          {veValores && <span className="text-right tabular-nums font-semibold whitespace-nowrap">{fmtBRL(valor)}</span>}
        </span>
      </AlvoRolagem>
    </li>
  );

  return (
    <div className="grid lg:grid-cols-2 gap-x-14" data-funil>
      <Grupo titulo={`Situação dos orçamentos${escopo ? `, ${escopo}` : ''}`} qtd={v.total.qtd} total={veValores ? v.total.valor : undefined}>
        {linhas.map((l) => linha(`st-${l.chave}`, l.rotulo, l.qtd, l.valor, { nota: l.semPreco > 0 && `${l.semPreco} sem preço` }))}
        {v.atraso.qtd > 0 && linha('atraso', 'Pagamento em atraso', v.atraso.qtd, v.atraso.valor, { nota: 'já contados nos aprovados', erro: true })}
      </Grupo>
      <Grupo titulo={papel === 'master' ? 'Sem resposta da imobiliária, há quanto tempo' : 'Esperando a sua resposta, há quanto tempo'} qtd={v.aguardando.qtd} total={veValores ? v.aguardando.valor : undefined}>
        {v.espera.filter((f) => f.qtd > 0).map((f) => linha(`espera-${f.chave}`, f.rotulo, f.qtd, f.valor))}
      </Grupo>
    </div>
  );
}
