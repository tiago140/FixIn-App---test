import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Filtros } from '@/components/Lista';
import ListaObras from '@/components/ListaObras';
import { MASTER_TABS } from '@/lib/navTabs';
import { sincronizarAcompanhamentos } from '@/lib/acompanhamento';

export const dynamic = 'force-dynamic';

const FILTROS = [['', 'Em andamento'], ['aguardando_material', 'Aguardando material'], ['concluida', 'Concluídas'], ['todas', 'Todas']];

export default async function AcompanhamentoMaster({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  await sincronizarAcompanhamentos(createAdminClient());

  const { data: acomps } = await supabase.from('acompanhamentos').select('*').order('atualizado_em', { ascending: false });
  const ids = (acomps || []).map((a) => a.orcamento_id);
  const { data: orcs } = ids.length ? await supabase.from('orcamentos').select('id, numero, endereco, clientes(nome_empresa)').in('id', ids) : { data: [] };
  const mapa = Object.fromEntries((orcs || []).map((o) => [o.id, o]));
  const f = FILTROS.some(([v]) => v === searchParams?.f) ? searchParams.f : '';
  const todas = acomps || [];
  const lista = todas.filter((a) => (f === 'todas' ? true : f === 'concluida' ? a.etapa === 'concluida' : f === 'aguardando_material' ? a.etapa === 'aguardando_material' : a.etapa !== 'concluida'));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader titulo="Acompanhamento de obras" subtitulo="Todas as obras iniciadas: etapa, fotos e o que foi feito, com link para o locador" />
      <Filtros itens={FILTROS.map(([v, l]) => [v ? `/master/acompanhamento?f=${v}` : '/master/acompanhamento', l, f === v])} />
      <ListaObras base="/master/acompanhamento" itens={lista.map((a) => ({ a, o: mapa[a.orcamento_id] })).filter((x) => x.o)} vazio="Nenhuma obra por aqui. O acompanhamento abre sozinho quando a obra começa, ou pelo botão dentro do orçamento aprovado." />
    </AppShell>
  );
}
