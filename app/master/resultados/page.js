import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { MASTER_TABS } from '@/lib/navTabs';
import { Conta } from '@/components/financeiro/Financeiro';
import { Grupo, Linha } from '@/components/Lista';
import ToggleAtraso from '@/components/ToggleAtraso';
import { GraficoBarrasClientes, GraficoBarrasAprovadoReprovado } from '@/components/DashboardCharts';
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

  const dadosBarrasClientes = (clientes || [])
    .map((c) => ({
      nome: c.nome_empresa,
      valor: comTotal.filter((o) => o.cliente_id === c.id && ['aprovado', 'em_execucao', 'finalizado'].includes(o.status)).reduce((a, o) => a + o.total, 0),
    }))
    .filter((d) => d.valor > 0)
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 8);

  const dadosAprovadoReprovado = [
    { tipo: 'Rescisão', Aprovado: aprovados.filter((o) => (o.tipo || 'rescisao') === 'rescisao').reduce((a, o) => a + o.total, 0), Reprovado: reprovados.filter((o) => (o.tipo || 'rescisao') === 'rescisao').reduce((a, o) => a + o.total, 0) },
    { tipo: 'Manutenção', Aprovado: aprovados.filter((o) => o.tipo === 'manutencao').reduce((a, o) => a + o.total, 0), Reprovado: reprovados.filter((o) => o.tipo === 'manutencao').reduce((a, o) => a + o.total, 0) },
  ];

  const porCliente = (clientes || []).map((c) => {
    const os = aprovados.filter((o) => o.cliente_id === c.id);
    return { c, qtd: os.length, reprovadosQtd: reprovados.filter((o) => o.cliente_id === c.id).length, total: os.reduce((a, o) => a + o.total, 0), pago: os.reduce((a, o) => a + (Number(o.valor_pago) || 0), 0), atrasados: os.filter(estaAtrasado).length };
  }).sort((a, b) => b.total - a.total);

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo="Resultados"
        subtitulo="Totais aprovados, margem interna e desempenho por serviço e por imobiliária"
      />

      <div className="grid lg:grid-cols-[300px_minmax(0,1fr)_minmax(0,1fr)] gap-x-12 gap-y-8 items-start mb-10">
        <Conta linhas={[{ nome: 'Aprovado', valor: totalAprovadoGeral, nota: `margem FixIn de ${fmtBRL(margemGeral)}, só aqui` }, { nome: 'Já recebido', valor: -totalPagoGeral }]}
          total={{ nome: 'Falta receber', nota: atrasadosGeral.length ? `${atrasadosGeral.length} em atraso` : 'nada em atraso', valor: totalAprovadoGeral - totalPagoGeral }} />
        <section>
          <h2 className="text-sm font-semibold text-marinho mb-3">Valor aprovado por imobiliária</h2>
          <GraficoBarrasClientes dados={dadosBarrasClientes} />
        </section>
        <section>
          <h2 className="text-sm font-semibold text-marinho mb-3">Aprovado e reprovado por tipo</h2>
          <GraficoBarrasAprovadoReprovado dados={dadosAprovadoReprovado} />
        </section>
      </div>

      <Grupo titulo="Por imobiliária" qtd={porCliente.length} total={totalAprovadoGeral}>
        {porCliente.map(({ c, qtd, reprovadosQtd, total, pago, atrasados }) => (
          <Linha key={c.id} href={`/master/clientes/${c.id}`} titulo={c.nome_empresa} sub={`${qtd} aprovado(s), ${reprovadosQtd} reprovado(s)`}
            quem={`Pago ${fmtBRL(pago)}, falta ${fmtBRL(Math.max(0, total - pago))}`} info={atrasados ? <span className="font-semibold text-erro">{atrasados} em atraso</span> : ''} valor={fmtBRL(total)} />
        ))}
      </Grupo>

      {[['Aprovados em atraso', aprovados.filter(estaAtrasado)], ['Aprovados', aprovados.filter((o) => !estaAtrasado(o))], ['Reprovados', reprovados]].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.reduce((a, o) => a + o.total, 0)}>
          {ls.map((o) => (
            <Linha key={o.id} href={`/master/orcamentos/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${o.clientes?.nome_empresa || ''}`}
              quem={titulo === 'Reprovados' ? '' : <><span className="block">{PAGAMENTO_CLIENTE_LABEL[o.pagamento_cliente_status] || PAGAMENTO_CLIENTE_LABEL.aguardando}</span><span className="block text-xs">Pago {fmtBRL(o.valor_pago || 0)}, falta {fmtBRL(Math.max(0, o.total - (o.valor_pago || 0)))}</span></>}
              valor={fmtBRL(o.total)} larguraAcoes="120px" acoes={titulo === 'Reprovados' ? null : <ToggleAtraso orcamentoId={o.id} atrasado={estaAtrasado(o)} />} />
          ))}
        </Grupo>
      ))}
    </AppShell>
  );
}
