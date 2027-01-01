import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import PrestadorForm from '@/components/PrestadorForm';
import Link from 'next/link';
import { contaPrestadorAtiva } from '@/lib/contaAsaas';
import { PRESTADOR_TABS } from '@/lib/navTabs';

export const dynamic = 'force-dynamic';

export default async function PrestadorDados() {
  const { profile, supabase } = await getProfile();
  const { data: p } = await supabase.from('prestadores').select('*').eq('id', profile.prestador_id).maybeSingle();
  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <PageHeader titulo="Meus dados" subtitulo="Contato, CPF ou CNPJ, conta bancária e Pix. Mantenha atualizado para receber seus pagamentos." />
      {p && contaPrestadorAtiva() && <Link href="/prestador/conta" className="block max-w-3xl rounded-xl border border-linha bg-white p-4 mb-5 text-sm text-marinho"><b className="font-semibold">{p.asaas_wallet_id ? 'Sua conta Asaas' : 'Quer uma conta digital para receber?'}</b> <span className="underline">{p.asaas_wallet_id ? 'Ver os próximos passos' : 'Abrir conta no Asaas'}</span></Link>}
      {p ? <PrestadorForm modo="proprio" inicial={p} /> : <p className="text-sm text-marinho/75">Seu cadastro não foi encontrado. Fale com a FixIn.</p>}
    </AppShell>
  );
}
