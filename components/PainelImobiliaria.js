import { fmtBRL } from '@/lib/format';
import { visaoDoTodo, ESTAGIOS_APROVADO } from '@/lib/painel';
import { Conta } from '@/components/financeiro/Financeiro';
import { EvolucaoMensal } from '@/components/Graficos';

const nv = (v) => Number(v) || 0;

// Painel da imobiliária, no mesmo desenho do painel do dono.
//  - administrador (veValores === true): valores a preço cheio e a comissão DELA. Nunca custo, margem nem nada da FixIn.
//  - operacional (veValores === false): só quantidades, nenhum R$.
export default function PainelImobiliaria({ orcamentos, veValores = false, agora = new Date() }) {
  const lista = orcamentos || [];
  const v = visaoDoTodo(lista, agora);
  const ver = veValores === true;
  const aprovados = lista.filter((o) => ESTAGIOS_APROVADO.includes(o.status));
  const finalizados = lista.filter((o) => o.status === 'finalizado').length;
  const emExecucao = lista.filter((o) => o.status === 'em_execucao').length;

  // comissão da imobiliária sobre os aprovados (a visão só entrega o percentual DELA)
  const comAprov = aprovados.filter((o) => o.comissao_percentual != null);
  const comissaoDe = (o, base) => (base * nv(o.comissao_percentual)) / 100;
  const comissaoTotal = comAprov.reduce((a, o) => a + comissaoDe(o, nv(o.total)), 0);
  const comissaoPaga = comAprov.reduce((a, o) => a + comissaoDe(o, Math.min(nv(o.valor_pago), nv(o.total))), 0);
  const pcts = [...new Set(comAprov.map((o) => nv(o.comissao_percentual)))];
  const pctRot = pcts.length === 1 ? `${pcts[0]}%` : 'percentual variado';
  const ticket = aprovados.length ? v.aprovados.valor / aprovados.length : 0;

  // últimos 6 meses (mês da aprovação; sem data, mês de criação)
  const serie = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1); serie.push({ a: d.getFullYear(), m: d.getMonth(), mes: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), faturamento: 0, margem: 0, caixa: 0 }); }
  for (const o of comAprov) {
    const d = new Date(o.aprovado_em || o.criado_em);
    const k = serie.find((x) => x.a === d.getFullYear() && x.m === d.getMonth());
    if (k) { k.faturamento += nv(o.total); k.caixa += comissaoDe(o, nv(o.total)); }
  }

  const taxa = v.taxaAprovacao;

  const fatos = [
    ver && ['Ticket médio', fmtBRL(ticket)],
    ['Taxa de aprovação', taxa != null ? `${taxa}%` : 'sem dados', `${v.aprovados.qtd} aprovados de ${v.decididos} decididos`],
    ['Aguardando você', v.aguardando.qtd, ver ? fmtBRL(v.aguardando.valor) : v.aguardando.maisAntigoDias >= 8 && `o mais antigo há ${v.aguardando.maisAntigoDias} dias`],
    ['Sendo orçados pela FixIn', v.aOrcar.qtd],
    ['Em execução', emExecucao],
    ['Finalizados', finalizados],
    ['Recusados', v.recusados.qtd, ver && fmtBRL(v.recusados.valor)],
    ['Pagamento em atraso', v.atraso.qtd],
  ].filter(Boolean);

  return (
    <div className="mb-10 space-y-9" data-painel-imobiliaria>
      {ver && (
        <div className="grid lg:grid-cols-[300px_minmax(0,1fr)] gap-x-14 gap-y-9 items-start">
          <div className="space-y-8">
            <section>
              <h2 className="text-sm font-semibold text-marinho mb-2">Seus orçamentos aprovados</h2>
              <Conta linhas={[{ nome: 'Aprovado', nota: `${aprovados.length} orçamento(s)`, valor: v.aprovados.valor }, { nome: 'Já pago', valor: -v.aprovados.recebido }]} total={{ nome: 'Falta pagar', valor: Math.max(0, v.aprovados.valor - v.aprovados.recebido) }} />
            </section>
            {comAprov.length > 0 && <section data-sua-comissao>
              <h2 className="text-sm font-semibold text-marinho mb-2">Sua comissão, {pctRot} de cada orçamento aprovado</h2>
              <Conta linhas={[{ nome: 'Sobre o que já foi pago', valor: comissaoPaga }, { nome: 'Quando pagarem o resto', valor: Math.max(0, comissaoTotal - comissaoPaga) }]} total={{ nome: 'Comissão', valor: comissaoTotal }} />
            </section>}
          </div>
          <section className="min-w-0">
            <h2 className="text-sm font-semibold text-marinho mb-2">Valor aprovado e sua comissão por mês</h2>
            <EvolucaoMensal dados={serie} altura={300} semMargem nomeCaixa="Sua comissão" />
          </section>
        </div>
      )}
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-8 gap-y-5 text-sm text-marinho">
        {fatos.map(([nome, valor, nota]) => (
          <div key={nome}><dt className="text-marinho/75">{nome}</dt><dd className="text-base font-semibold tabular-nums">{valor}</dd>{nota && <dd className="text-xs text-marinho/75">{nota}</dd>}</div>
        ))}
      </dl>
    </div>
  );
}
