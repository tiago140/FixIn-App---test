import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import { imobiliariaTabs } from '@/lib/navTabs';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

// Só leitura: o banco só devolve os laudos PUBLICADOS desta imobiliária.
export default async function LaudosImobiliariaPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role === 'master') redirect('/master/laudos');
  const { data: laudos } = await supabase.from('laudos').select('id, numero, endereco, data_inspecao, fotos, publicado_em').order('data_inspecao', { ascending: false });
  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <PageHeader titulo="Laudos de inspeção" etiqueta={profile.empresa} subtitulo="Laudos técnicos dos seus imóveis, com fotos e PDF" />
      {!laudos?.length && <Vazio>Nenhum laudo disponível por enquanto.</Vazio>}
      <Grupo titulo="Publicados" qtd={laudos?.length}>
        {(laudos || []).map((l) => <Linha key={l.id} href={`/imobiliaria/laudos/${l.id}`} titulo={l.endereco} sub={l.numero} info={`Inspeção em ${fmtDate(l.data_inspecao)}`} valor={`${(l.fotos || []).length} foto(s)`} />)}
      </Grupo>
    </AppShell>
  );
}
