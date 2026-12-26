import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { MASTER_TABS } from '@/lib/navTabs';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import NovoCatalogoItemForm from '@/components/NovoCatalogoItemForm';
import { fmtBRL } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function CatalogoPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard'); // só o dono

  const { data: itens } = await supabase.from('catalogo_itens').select('*').order('ambiente').order('servico');

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo="Catálogo de itens"
        subtitulo="Valores de referência de mão de obra e material, reutilizáveis em qualquer orçamento"
      />

      <NovoCatalogoItemForm />

      {!itens?.length && <Vazio>Nenhum item cadastrado ainda.</Vazio>}
      {[...new Set((itens || []).map((i) => i.ambiente))].map((amb) => {
        const ls = itens.filter((i) => i.ambiente === amb);
        return (
          <Grupo key={amb} titulo={amb || 'Sem ambiente'} qtd={ls.length}>
            {ls.map((it) => <Linha key={it.id} titulo={it.servico} info={`Mão de obra ${fmtBRL(it.mo_padrao)}`} valor={fmtBRL(Number(it.mo_padrao || 0) + Number(it.ma_padrao || 0))} quem={`Material ${fmtBRL(it.ma_padrao)}`} />)}
          </Grupo>
        );
      })}
    </AppShell>
  );
}
