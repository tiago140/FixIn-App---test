import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { MASTER_TABS } from '@/lib/navTabs';
import { TopoFinanceiro } from '@/components/financeiro/Financeiro';
import ContasSecao from '@/components/lancamentos/ContasSecao';

export const dynamic = 'force-dynamic';

// ?f= vem dos links antigos da "Visão por orçamento" (inclusive os e-mails de atraso já enviados).
const FILA_DO_LINK = { atrasados: 'receber', abertos: 'receber', prestador: 'pagar', pagos: 'tudo', todos: 'tudo', receber: 'receber', pagar: 'pagar', tudo: 'tudo' };

// Financeiro = onde se paga e se recebe: uma linha por obra, com o próximo passo. Só o perfil de gestão (dono) vê.
export default async function FinanceiroPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard');

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <TopoFinanceiro aba="movimento" />
      <ContasSecao supabase={supabase} filaInicial={FILA_DO_LINK[searchParams?.f]} />
    </AppShell>
  );
}
