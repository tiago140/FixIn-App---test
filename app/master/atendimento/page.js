import { notFound, redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import Conecta from '@/components/conecta/Conecta';
import { MASTER_TABS } from '@/lib/navTabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FixIn Conecta', manifest: '/conecta.webmanifest' };

// Central de atendimento pelo WhatsApp. Só existe quando o endereço do servidor dela está configurado.
export default async function AtendimentoPage() {
  if (!process.env.NEXT_PUBLIC_CONECTA_URL) notFound();
  const { user, profile } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <Conecta dono={!!profile.dono} />
    </AppShell>
  );
}
