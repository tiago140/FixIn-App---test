import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Filtros, Vazio } from '@/components/Lista';
import StatusOS from '@/components/StatusOS';
import { PRESTADOR_TABS } from '@/lib/navTabs';
import { STATUS_OS, ORIGEM_OS, totalItensOS } from '@/lib/ordensStatus';
import { fmtBRL, fmtDataHoraSP } from '@/lib/format';

export const dynamic = 'force-dynamic';

const GRUPOS = [
  ['Para aceitar', ['enviada']], ['Para enviar valores', ['aceita']], ['Para refazer', ['reprovada']], ['Em execução', ['em_execucao']],
  ['Com a FixIn', ['orcada', 'aplicada', 'conclusao_pendente']], ['Aprovadas, a receber', ['aprovada']], ['Pagas', ['paga']], ['Recusadas e canceladas', ['recusada', 'cancelada']],
];

export default async function PrestadorOrdens({ searchParams }) {
  const { profile, supabase } = await getProfile();
  const { data } = await supabase.from('ordens_servico').select('*, os_itens(mo, ma)').order('criado_em', { ascending: false }).limit(300);
  const todas = data || [];
  const filtro = STATUS_OS[searchParams?.status] ? searchParams.status : '';
  const lista = filtro ? todas.filter((o) => o.status === filtro) : todas;

  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <PageHeader titulo="Ordens de serviço" subtitulo="Aceite, envie valores e acompanhe cada ordem" />
      {filtro && <Filtros itens={[['/prestador/ordens', 'Todas', false, todas.length], [`/prestador/ordens?status=${filtro}`, STATUS_OS[filtro].rotulo, true, lista.length]]} />}
      {!lista.length && <Vazio>Nenhuma ordem {filtro ? 'nesta situação' : 'ainda'}.</Vazio>}
      {GRUPOS.map(([titulo, st]) => {
        const ls = lista.filter((o) => st.includes(o.status));
        return (
          <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.reduce((s, o) => s + totalItensOS(o.os_itens), 0)}>
            {ls.map((o) => {
              const soma = (k) => fmtBRL(o.os_itens.reduce((s, i) => s + (Number(i[k]) || 0), 0));
              return (
                <Linha key={o.id} href={`/prestador/ordens/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${ORIGEM_OS[o.origem] || ''}, ${fmtDataHoraSP(o.criado_em)}`}
                  quem={o.os_itens?.length ? `Mão de obra ${soma('mo')}, material ${soma('ma')}` : 'Sem valores ainda'} info={<StatusOS status={o.status} />} valor={o.os_itens?.length ? fmtBRL(totalItensOS(o.os_itens)) : ''} />
              );
            })}
          </Grupo>
        );
      })}
    </AppShell>
  );
}
