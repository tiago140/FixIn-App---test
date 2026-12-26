import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import { MASTER_TABS } from '@/lib/navTabs';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function LaudosPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard'); // só o dono

  const { data: laudos, error } = await supabase
    .from('laudos')
    .select('id, numero, endereco, data_inspecao, publicado, fotos, clientes(nome_empresa)')
    .order('criado_em', { ascending: false });

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo="Laudos de inspeção"
        subtitulo="Fotos, descrição técnica e PDF no padrão FixIn. Só você cria e edita; a imobiliária lê o que você publicar"
        direita={<Link href="/master/laudos/novo" className="btn btn-primario">Novo laudo</Link>}
      />
      {error && <div className="mb-5 bg-erro/10 border border-erro text-erro rounded-lg px-4 py-3 text-sm"><b>Não consegui carregar os laudos.</b> {error.message}</div>}
      {!error && !laudos?.length && <Vazio>Nenhum laudo ainda. Comece em “Novo laudo”.</Vazio>}
      {[['Rascunhos', false], ['Publicados', true]].map(([titulo, pub]) => {
        const ls = (laudos || []).filter((l) => !!l.publicado === pub);
        return (
          <Grupo key={titulo} titulo={titulo} qtd={ls.length}>
            {ls.map((l) => <Linha key={l.id} href={`/master/laudos/${l.id}`} titulo={l.endereco} sub={l.numero} quem={l.clientes?.nome_empresa || ''} info={`Inspeção em ${fmtDate(l.data_inspecao)}`} valor={`${(l.fotos || []).length} foto(s)`} />)}
          </Grupo>
        );
      })}
    </AppShell>
  );
}
