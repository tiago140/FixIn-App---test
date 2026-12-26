import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { MASTER_TABS } from '@/lib/navTabs';
import { hojeSP, somarDias } from '@/lib/lancamentos';
import { urlArquivo } from '@/lib/arquivos';
import { TopoFinanceiro } from '@/components/financeiro/Financeiro';
import Conciliacao from '@/components/financeiro/Conciliacao';

export const dynamic = 'force-dynamic';

// O extrato do Asaas lado a lado com as contas do sistema. Só o dono vê (o banco também bloqueia os demais).
export default async function ConciliacaoPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard');

  const desde = somarDias(hojeSP(), -30);
  const conta = 'id, descricao, valor, valor_pago, status, orcamento_id, clientes(nome_empresa), orcamentos(aprovado_em)';
  const [{ data: estado }, { data: pendentes }, { data: recentes }, { data: contas }, { data: cobrancas }, { data: comprovantes }, { data: tikpag }] = await Promise.all([
    supabase.from('asaas_conciliacao').select('*').eq('id', 1).maybeSingle(),
    supabase.from('asaas_extrato').select(`*, cobrancas(tipo_cobranca), lancamentos(${conta})`).in('situacao', ['confirmar', 'conferir']).order('data', { ascending: false }),
    supabase.from('asaas_extrato').select(`*, cobrancas(tipo_cobranca), lancamentos(${conta})`).in('situacao', ['conciliado', 'neutro']).gte('data', desde).order('data', { ascending: false }).limit(500),
    supabase.from('lancamentos').select(conta).eq('tipo', 'receber').in('status', ['previsto', 'aprovado', 'pago']).order('vencimento', { ascending: false }),
    supabase.from('cobrancas').select(`id, valor, pago_em, status, externo_id, lancamentos(${conta})`).eq('provedor', 'asaas').eq('status', 'aprovado'),
    supabase.from('orcamento_comprovantes').select('id, orcamento_id, valor, data_pagamento, verificado, arquivo_path').eq('verificado', false).order('data_pagamento', { ascending: false }),
    // boletos do TikPag que o cliente abriu na última semana e ainda não foram pagos
    supabase.from('cobrancas').select(`id, valor, atualizado_em, lancamentos(${conta})`).eq('tipo_cobranca', 'TIKPAG').in('status', ['pendente', 'vencida']).gte('atualizado_em', `${somarDias(hojeSP(), -7)}T00:00:00-03:00`).order('atualizado_em', { ascending: false }),
  ]);

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <TopoFinanceiro aba="conciliacao" />
      <Conciliacao estado={estado || {}} pendentes={pendentes || []} recentes={recentes || []} contas={contas || []} aCair={cobrancas || []} tikpag={tikpag || []}
        comprovantes={(comprovantes || []).map((c) => ({ ...c, url: urlArquivo('comprovantes-pagamento', c.arquivo_path) }))} />
    </AppShell>
  );
}
