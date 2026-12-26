import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Vazio } from '@/components/Lista';
import EstornoCartao from '@/components/EstornoCartao';
import { imobiliariaTabs } from '@/lib/navTabs';

export const dynamic = 'force-dynamic';

export default async function ImobiliariaEstornos() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role === 'master') redirect('/master/estornos');
  if (profile.subrole === 'operacional') redirect('/imobiliaria/dashboard');

  const { data } = await supabase.from('estornos').select('*').order('criado_em', { ascending: false });
  const lista = data || [];

  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <PageHeader
        titulo="Estornos"
        etiqueta={profile.empresa}
        subtitulo="Peça a devolução de um valor e acompanhe a resposta da FixIn"
        direita={<Link href="/imobiliaria/estornos/novo" className="btn btn-primario">Pedir estorno</Link>}
      />
      {lista.length === 0 && <Vazio>Nenhum pedido de estorno ainda. Use “Pedir estorno” para enviar o primeiro.</Vazio>}
      <Grupo titulo="Seus pedidos" qtd={lista.length} total={lista.reduce((a, e) => a + Number(e.valor || 0), 0)}>{lista.map((e) => <EstornoCartao key={e.id} e={e} />)}</Grupo>
    </AppShell>
  );
}
