import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { MASTER_TABS } from '@/lib/navTabs';
import { TrendingUp } from 'lucide-react';
import { Colunas, RoscaComLista } from '@/components/PainelGraficos';
import { BarraPartida, BarrasEmPartes, Falta, inteiro, Numero, Quadro, TaxaAprovacao } from '@/components/Quadros';
import ListaOrcamentos from '@/components/ListaOrcamentos';
import { Linha } from '@/components/Lista';
import { visaoDoTodo } from '@/lib/painel';
import ToggleAtraso from '@/components/ToggleAtraso';
import { PAGAMENTO_CLIENTE_LABEL, fmtBRL, calcularTotalComMargem, calcularTotalItens, estaAtrasado } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ResultadosPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard'); // só o dono

  const { data: orcamentos } = await supabase.from('orcamentos').select('*, clientes(nome_empresa), orcamento_itens(mo,ma)');
  const { data: clientes } = await supabase.from('clientes').select('*').order('nome_empresa');

  const todos = orcamentos || [];
  const comTotal = todos.map((o) => ({
    ...o,
    total: calcularTotalComMargem(o.orcamento_itens, o.margem_percentual, o.acrescimo),
    base: calcularTotalItens(o.orcamento_itens),
  }));
  const aprovados = comTotal.filter((o) => ['aprovado', 'em_execucao', 'finalizado'].includes(o.status));
  const reprovados = comTotal.filter((o) => o.status === 'rejeitado');

  const totalAprovadoGeral = aprovados.reduce((a, o) => a + o.total, 0);
  const totalPagoGeral = aprovados.reduce((a, o) => a + (Number(o.valor_pago) || 0), 0);
  const margemGeral = aprovados.reduce((a, o) => a + (o.total - o.base), 0);
  const atrasadosGeral = comTotal.filter(estaAtrasado);

  const dadosAprovadoReprovado = [
    { nome: 'Rescisão', Aprovado: aprovados.filter((o) => (o.tipo || 'rescisao') === 'rescisao').reduce((a, o) => a + o.total, 0), Recusado: reprovados.filter((o) => (o.tipo || 'rescisao') === 'rescisao').reduce((a, o) => a + o.total, 0) },
    { nome: 'Manutenção', Aprovado: aprovados.filter((o) => o.tipo === 'manutencao').reduce((a, o) => a + o.total, 0), Recusado: reprovados.filter((o) => o.tipo === 'manutencao').reduce((a, o) => a + o.total, 0) },
  ];

  const falta = (os) => os.reduce((a, o) => a + Math.max(0, o.total - (Number(o.valor_pago) || 0)), 0);
  const porCliente = (clientes || []).map((c) => {
    const os = aprovados.filter((o) => o.cliente_id === c.id);
    const atrasado = falta(os.filter(estaAtrasado)), aberto = falta(os) - atrasado, total = os.reduce((a, o) => a + o.total, 0);
    return { chave: c.id, nome: c.nome_empresa, href: `/master/clientes/${c.id}`, valor: total, partes: [total - aberto - atrasado, aberto, atrasado] };
  }).filter((c) => c.valor > 0).sort((a, b) => b.valor - a.valor);
  const v = visaoDoTodo(comTotal);
  const linhas = (ls, recusado) => ls.map((o) => (
    <Linha key={o.id} href={`/master/orcamentos/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${o.clientes?.nome_empresa || ''}`}
      quem={recusado ? '' : <><span className="block">{PAGAMENTO_CLIENTE_LABEL[o.pagamento_cliente_status] || PAGAMENTO_CLIENTE_LABEL.aguardando}</span><span className="block text-xs">Falta {fmtBRL(Math.max(0, o.total - (o.valor_pago || 0)))}</span></>}
      valor={fmtBRL(o.total)} larguraAcoes="120px" acoes={recusado ? null : <ToggleAtraso orcamentoId={o.id} atrasado={estaAtrasado(o)} />} />
  ));
  const grupos = [
    ['atraso', 'Pagamento em atraso', 'var(--g-erro)', atrasadosGeral],
    ['prazo', 'Aprovados, em aberto', 'var(--v1)', aprovados.filter((o) => !estaAtrasado(o) && falta([o]) > 0)],
    ['pago', 'Aprovados e pagos', 'var(--v3)', aprovados.filter((o) => !estaAtrasado(o) && falta([o]) <= 0)],
    ['recusado', 'Recusados', 'var(--vn)', reprovados],
  ].filter((g) => g[3].length).map(([chave, rotulo, cor, ls]) => ({ chave, rotulo, cor, qtd: ls.length, valor: ls.reduce((a, o) => a + o.total, 0), conteudo: <ListaOrcamentos limite={6}>{linhas(ls, chave === 'recusado')}</ListaOrcamentos> }));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo="Resultados"
        subtitulo="Totais aprovados, margem interna e desempenho por serviço e por imobiliária"
      />

      <div className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-3 gap-4">
          <Falta nome="Falta receber" pago={totalPagoGeral} falta={totalAprovadoGeral - totalPagoGeral} atraso={v.atraso} />
          <Numero icone={TrendingUp} cor="var(--v3)" nome="Margem FixIn" valor={inteiro(margemGeral)} nota="só você vê este número">
            <BarraPartida fmt={fmtBRL} partes={[{ nome: 'Prestador', valor: totalAprovadoGeral - margemGeral, cor: 'var(--v1)' }, { nome: 'Margem', valor: margemGeral, cor: 'var(--v3)' }]} />
          </Numero>
          <TaxaAprovacao v={v} nota={`${inteiro(totalAprovadoGeral)} aprovados`} />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12 gap-4">
          <Quadro titulo="Aprovado por imobiliária" sub="clique no nome para abrir" className="lg:col-span-7"><BarrasEmPartes itens={porCliente} legenda={[['Pago', 'var(--v3)'], ['A receber', 'var(--v1)'], ['Em atraso', 'var(--g-erro)']]} /></Quadro>
          <Quadro titulo="Aprovado e recusado por tipo" className="lg:col-span-5"><Colunas empilhada={false} dados={dadosAprovadoReprovado} series={[['Aprovado', 'var(--v3)'], ['Recusado', 'var(--vn)']]} vazio="Nada decidido ainda" /></Quadro>
          <Quadro titulo="Orçamentos decididos" sub="clique numa cor para ver a lista" className="lg:col-span-12"><RoscaComLista grupos={grupos} inicial="atraso" total={aprovados.length + reprovados.length} nomeTotal="orçamentos" veTotais /></Quadro>
        </div>
      </div>
    </AppShell>
  );
}
