import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Filtros } from '@/components/Lista';
import ListaObras from '@/components/ListaObras';
import { imobiliariaTabs } from '@/lib/navTabs';
import { sincronizarAcompanhamentos } from '@/lib/acompanhamento';

export const dynamic = 'force-dynamic';

const FILTROS = [['', 'Em andamento'], ['concluida', 'Concluídas'], ['todas', 'Todas']];

export default async function AcompanhamentoImobiliaria({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role === 'master') redirect('/master/acompanhamento');
  await sincronizarAcompanhamentos(createAdminClient());

  const { data: acomps } = await supabase.from('acompanhamentos').select('*').order('atualizado_em', { ascending: false });
  const ids = (acomps || []).map((a) => a.orcamento_id);
  const { data: orcs } = ids.length ? await supabase.from('orcamentos_cliente').select('id, numero, endereco').in('id', ids) : { data: [] };
  const mapa = Object.fromEntries((orcs || []).map((o) => [o.id, o]));
  const f = FILTROS.some(([v]) => v === searchParams?.f) ? searchParams.f : '';
  const todas = (acomps || []).filter((a) => mapa[a.orcamento_id]);
  const lista = todas.filter((a) => (f === 'todas' ? true : f === 'concluida' ? a.etapa === 'concluida' : a.etapa !== 'concluida'));

  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <PageHeader titulo="Acompanhamento de obras" etiqueta={profile.empresa} subtitulo="Veja em que pé está cada obra, com fotos e o que foi feito" />
      <Filtros itens={FILTROS.map(([v, l]) => [v ? `/imobiliaria/acompanhamento?f=${v}` : '/imobiliaria/acompanhamento', l, f === v])} />
      <ListaObras base="/imobiliaria/acompanhamento" itens={lista.map((a) => ({ a, o: mapa[a.orcamento_id] })).filter((x) => x.o)} vazio="Nenhuma obra em acompanhamento. Quando uma obra sua começar, ela aparece aqui." />
    </AppShell>
  );
}
