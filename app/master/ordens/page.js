import { redirect } from 'next/navigation';
import EnviarOrdemRapido from '@/components/EnviarOrdemRapido';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Filtros, Vazio } from '@/components/Lista';
import StatusOS from '@/components/StatusOS';
import { MASTER_TABS } from '@/lib/navTabs';
import { STATUS_OS, ORIGEM_OS, totalItensOS } from '@/lib/ordensStatus';
import { fmtBRL, fmtDataHoraSP } from '@/lib/format';

export const dynamic = 'force-dynamic';

// Primeiro o que depende da equipe; depois o que está com o prestador ou a imobiliária.
const GRUPOS = [
  ['Prontas para enviar', ['rascunho']], ['Conclusão para aprovar', ['conclusao_pendente']], ['Valores para aplicar ao orçamento', ['orcada']], ['Recusadas, escolha outro prestador', ['recusada']],
  ['Finalizadas a pagar', ['aprovada']], ['Em execução', ['em_execucao', 'reprovada']], ['Esperando o prestador', ['enviada', 'aceita']], ['Esperando a imobiliária', ['aplicada']], ['Pagas', ['paga']], ['Canceladas', ['cancelada']],
];

export default async function OrdensPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const { data: ordens } = await supabase
    .from('ordens_servico')
    .select('*, prestadores(nome), os_itens(mo, ma)')
    .order('criado_em', { ascending: false })
    .limit(300);
  const todas = ordens || [];
  const filtro = STATUS_OS[searchParams?.status] ? searchParams.status : '';
  const lista = filtro ? todas.filter((o) => o.status === filtro) : todas;
  const conta = (s) => todas.filter((o) => o.status === s).length;

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo="Ordens de serviço"
        subtitulo="O que foi enviado aos prestadores, o que eles aceitaram e os valores que devolveram"
        direita={<Link href="/master/ordens/nova" className="btn btn-primario">Nova ordem</Link>}
      />
      <Filtros itens={[['/master/ordens', 'Tudo', !filtro, todas.length], ...(filtro ? [[`/master/ordens?status=${filtro}`, STATUS_OS[filtro].rotulo, true, conta(filtro)]] : [])]} />
      {!lista.length && <Vazio>Nenhuma ordem {filtro ? 'nesta situação' : 'ainda'}.</Vazio>}
      {GRUPOS.map(([titulo, st]) => {
        const ls = lista.filter((o) => st.includes(o.status));
        return (
          <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.reduce((s, o) => s + totalItensOS(o.os_itens), 0)}
            acao={!filtro && st.length === 1 && <Link href={`/master/ordens?status=${st[0]}`} className="text-xs font-medium text-marinho/75 underline">Só estas</Link>}>
            {ls.map((o) => (
              <Linha key={o.id} href={`/master/ordens/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${ORIGEM_OS[o.origem] || ''}, ${fmtDataHoraSP(o.criado_em)}`}
                quem={o.prestadores?.nome || 'Sem prestador'} info={<StatusOS status={o.status} />} valor={o.os_itens?.length ? fmtBRL(totalItensOS(o.os_itens)) : 'sem valor'}
                acoes={o.status === 'rascunho' ? <EnviarOrdemRapido id={o.id} numero={o.numero} /> : null} />
            ))}
          </Grupo>
        );
      })}
    </AppShell>
  );
}
