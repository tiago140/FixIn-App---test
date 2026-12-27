import { HandCoins, Hammer } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo, ESTAGIOS_APROVADO } from '@/lib/painel';
import { Colunas } from '@/components/PainelGraficos';
import { BarraPartida, Espera, Falta, Funil, inteiro, Numero, OrcamentosPorSituacao, Quadro, TaxaAprovacao } from '@/components/Quadros';
import BuscaOrcamento from '@/components/BuscaOrcamento';

const nv = (v) => Number(v) || 0;

// Painel da imobiliária, no mesmo desenho do painel do dono.
//  - administrador (veValores === true): valores a preço cheio e a comissão DELA. Nunca custo, margem nem nada da FixIn.
//  - operacional (veValores === false): só quantidades, nenhum R$.
export default function PainelImobiliaria({ orcamentos, veValores = false, agora = new Date() }) {
  const lista = orcamentos || [];
  const v = visaoDoTodo(lista, agora);
  const ver = veValores === true;
  const aprovados = lista.filter((o) => ESTAGIOS_APROVADO.includes(o.status));

  // comissão da imobiliária sobre os aprovados (a visão só entrega o percentual DELA)
  const comAprov = aprovados.filter((o) => o.comissao_percentual != null);
  const comissaoDe = (o, base) => (base * nv(o.comissao_percentual)) / 100;
  const comissaoTotal = comAprov.reduce((a, o) => a + comissaoDe(o, nv(o.total)), 0);
  const comissaoPaga = comAprov.reduce((a, o) => a + comissaoDe(o, Math.min(nv(o.valor_pago), nv(o.total))), 0);
  const pcts = [...new Set(comAprov.map((o) => nv(o.comissao_percentual)))];

  // últimos 6 meses (mês da aprovação; sem data, mês de criação)
  const serie = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1); serie.push({ a: d.getFullYear(), m: d.getMonth(), nome: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), Reparos: 0, 'Sua comissão': 0 }); }
  for (const o of aprovados) {
    const d = new Date(o.aprovado_em || o.criado_em);
    const k = serie.find((x) => x.a === d.getFullYear() && x.m === d.getMonth());
    if (k) { const c = comissaoDe(o, nv(o.total)); k.Reparos += nv(o.total) - c; k['Sua comissão'] += c; }
  }
  const emObra = lista.filter((o) => ['aprovado', 'em_execucao'].includes(o.status));

  return (
    <div className="space-y-4" data-painel-imobiliaria>
      <div className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(0,1fr))] xl:grid-flow-col xl:auto-cols-fr gap-4">
        <Espera nome="Esperando você" v={v} veValores={ver} />
        {ver && <Falta nome="Falta pagar" rotuloPago="Pago" pago={v.aprovados.recebido} falta={Math.max(0, v.aprovados.valor - v.aprovados.recebido)} atraso={v.atraso} />}
        {ver && comAprov.length > 0 && (
          <Numero icone={HandCoins} cor="var(--v2)" nome="Sua comissão" valor={inteiro(comissaoTotal)} nota={pcts.length === 1 ? `${String(pcts[0]).replace('.', ',')}% de cada orçamento aprovado` : 'percentual variado'}>
            <BarraPartida fmt={fmtBRL} partes={[{ nome: 'Sobre o já pago', valor: comissaoPaga, cor: 'var(--v3)' }, { nome: 'Quando pagarem', valor: Math.max(0, comissaoTotal - comissaoPaga), cor: 'var(--v2)' }]} />
          </Numero>
        )}
        {!ver && (
          <Numero icone={Hammer} cor="var(--v3)" nome="Em obra" valor={emObra.length} nota="orçamento(s) aprovados">
            <BarraPartida fmt={(n) => `${n} orçamento(s)`} partes={[{ nome: 'A iniciar', valor: emObra.filter((o) => o.status === 'aprovado').length, cor: 'var(--v2)' }, { nome: 'Em execução', valor: emObra.filter((o) => o.status === 'em_execucao').length, cor: 'var(--v3)' }]} />
          </Numero>
        )}
        <TaxaAprovacao v={v} nota={ver && aprovados.length ? `Ticket médio ${inteiro(v.aprovados.valor / aprovados.length)}` : null} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12 gap-4">
        {ver && <Quadro titulo="Valor aprovado por mês" sub="quanto é reparo e quanto é a sua comissão" className="lg:col-span-7"><Colunas dados={serie.map(({ a, m, ...d }) => d)} series={[['Reparos', 'var(--v1)'], ['Sua comissão', 'var(--v2)']]} /></Quadro>}
        <Funil orcamentos={lista} className={ver ? 'lg:col-span-5' : 'lg:col-span-12'} />
        <OrcamentosPorSituacao orcamentos={lista} papel="imobiliaria" veValores={ver} agora={agora} className="lg:col-span-12" />
      </div>
      {lista.length > 5 && <BuscaOrcamento orcamentos={lista} basePath="/imobiliaria/orcamentos" mostrarCliente={false} />}
    </div>
  );
}
