import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import ChipIndicador from '@/components/ChipIndicador';
import PainelConteudo from '@/components/PainelConteudo';
import { MASTER_TABS } from '@/lib/navTabs';
import { calcularTotalComMargem, estaAtrasado } from '@/lib/format';
import { contagensFunil } from '@/lib/painel';
import { montarLinhaDoTempo } from '@/lib/linhaTempoOrcamento';
import HojeAcao from '@/components/HojeAcao';
import FiltroImobiliaria from '@/components/FiltroImobiliaria';
import { resolverFiltro, opcoesFiltro, resolverPeriodo, mesesComOrcamento } from '@/lib/filtroPainel';

export const dynamic = 'force-dynamic';

export default async function MasterDashboard({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  // Consultas independentes saem todas de uma vez (antes eram uma atrás da outra)
  const contar = async (q) => (await q).count || 0;
  const apoioP = Promise.all([
    supabase.from('auditoria').select('acao, detalhe, alvo_id, autor_nome, autor_role, criado_em').eq('alvo_tipo', 'orcamento').in('acao', ['Aprovou o orçamento', 'Recusou o orçamento', 'Mudou status', 'Enviou orçamento (PDF e e-mail)']).limit(5000),
    supabase.from('ordens_servico').select('orcamento_id, criado_em, iniciada_em, concluido_em, prazo_em').not('orcamento_id', 'is', null).limit(5000),
    supabase.from('acompanhamentos').select('id, orcamento_id, percentual, iniciado_em, concluido_em').limit(5000),
    supabase.from('acompanhamento_eventos').select('acompanhamento_id, etapa, criado_em, autor_nome').eq('tipo', 'etapa').limit(5000),
    supabase.from('lancamentos').select('orcamento_id, status, data_pagamento').eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').limit(5000),
  ]);
  const contagensP = Promise.all([
    contar(supabase.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('status', 'rascunho')),
    contar(supabase.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('status', 'conclusao_pendente')),
    contar(supabase.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('status', 'orcada')),
    contar(supabase.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('status', 'aprovada')),
  ]);

  // Filtro por imobiliária (?cliente=<id>): só vale se for o id de uma imobiliária que existe.
  const [{ data: clientes }, { data: contagem }] = await Promise.all([
    supabase.from('clientes').select('id, nome_empresa, ativo'),
    supabase.from('orcamentos').select('cliente_id, criado_em').limit(5000),
  ]);
  const filtro = resolverFiltro(searchParams?.cliente, clientes);
  const opcoes = opcoesFiltro(clientes, contagem);
  const periodo = resolverPeriodo(searchParams?.de, searchParams?.ate);

  let consulta = supabase
    .from('orcamentos')
    .select('*, clientes(nome_empresa), prestadores(nome), orcamento_itens(mo, ma)')
    .order('criado_em', { ascending: false })
    .limit(1000);
  if (filtro) consulta = consulta.eq('cliente_id', filtro.id);
  if (periodo.inicio) consulta = consulta.gte('criado_em', periodo.inicio);
  if (periodo.fim) consulta = consulta.lt('criado_em', periodo.fim);
  const { data: orcamentos } = await consulta;

  // Quem decidiu, quanto tempo está em cada etapa e a previsão de entrega de cada orçamento (mesma conta da tela do orçamento)
  const [{ data: aud }, { data: oss }, { data: acs }, { data: evs }, { data: lancs }] = await apoioP;
  const por = (arr, k) => { const m = new Map(); for (const x of arr || []) { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); } return m; };
  const audPor = por(aud, 'alvo_id'), osPor = por(oss, 'orcamento_id'), evPor = por(evs, 'acompanhamento_id');
  const acPor = new Map((acs || []).map((a) => [a.orcamento_id, a])), lancPor = new Map((lancs || []).map((l) => [l.orcamento_id, l]));
  const agora = new Date();

  const lista = (orcamentos || []).map((o) => {
    const total = calcularTotalComMargem(o.orcamento_itens, o.margem_percentual);
    const acomp = acPor.get(o.id) || null;
    const lt = montarLinhaDoTempo({ orcamento: o, auditoria: audPor.get(o.id) || [], ordens: osPor.get(o.id) || [], acomp, eventosEtapa: acomp ? evPor.get(acomp.id) || [] : [], lancamento: lancPor.get(o.id) || null }, agora);
    const ult = lt.marcos[lt.marcos.length - 1];
    const tempo = { decisao: lt.decisao, etapa: ult?.rotulo || null, diasNaEtapa: ult?.emAndamento ? ult.dias : null, previsao: lt.previsao, atrasoDias: lt.atrasoDias, percentual: lt.percentual, totalDias: lt.totalDias, encerrado: lt.encerrado };
    return { ...o, total, em_atraso: estaAtrasado({ ...o, total }), prestador_nome: o.prestadores?.nome || null, tempo };
  });
  const n = contagensFunil(lista);
  const [nRascunho, nConclusao, nValores, nAPagar] = await contagensP;
  const hoje = [
    { n: nRascunho, rotulo: 'ordens prontas para enviar ao prestador', href: '/master/ordens?status=rascunho' },
    { n: nConclusao, rotulo: 'conclusões para aprovar', href: '/master/ordens?status=conclusao_pendente' },
    { n: nValores, rotulo: 'prestadores com valores para aplicar', href: '/master/ordens?status=orcada' },
    { n: n.atrasados, rotulo: 'orçamentos em atraso', href: '/master/dashboard?foco=atraso', tom: 'erro' },
    ...(profile.dono ? [{ n: nAPagar, rotulo: 'serviços finalizados a pagar', href: '/master/ordens?status=aprovada' }] : []),
  ];

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <div data-theme={profile.dono ? 'dark' : undefined} className={profile.dono ? '-mx-4 sm:-mx-6 lg:-mx-8 -mt-5 -mb-16 px-4 sm:px-6 lg:px-8 pt-5 pb-16 bg-[#060B16] min-h-[calc(100vh-3.5rem)]' : ''}>
      <PageHeader
        escuro={!!profile.dono}
        icone="painel"
        titulo="Painel geral"
        subtitulo="Resultado, margem e caixa livre de todas as imobiliárias"
        direita={
          <>
            <ChipIndicador escuro={!!profile.dono} n={n.aguardando} texto="aguardando aprovação" tom="info" alvo="aguardando" />
            <ChipIndicador escuro={!!profile.dono} n={n.atrasados} texto="em atraso" tom="erro" alvo="atraso" />
          </>
        }
      />
      <HojeAcao escuro={!!profile.dono} itens={hoje} />
      <FiltroImobiliaria opcoes={opcoes} selecionado={filtro?.id || null} totalGeral={(contagem || []).length} meses={mesesComOrcamento(contagem)} de={periodo.de} ate={periodo.ate} qtdNoPeriodo={lista.length} escuro={!!profile.dono} />
      <PainelConteudo orcamentos={lista} papel="master" veValores enxuto={!profile.dono} escopo={filtro?.nome_empresa || null} />
      </div>
    </AppShell>
  );
}
