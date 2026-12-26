import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import StatusTag from '@/components/StatusTag';
import { MASTER_TABS } from '@/lib/navTabs';
import { fmtBRL, fmtDate, calcularTotalComMargem } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ClienteDetalhePage({ params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const { data: cliente } = await supabase.from('clientes').select('*').eq('id', params.id).single();
  if (!cliente) notFound();

  const { data: orcamentosRaw } = await supabase
    .from('orcamentos')
    .select('*, orcamento_itens(mo, ma)')
    .eq('cliente_id', params.id)
    .order('criado_em', { ascending: false });
  const orcamentos = (orcamentosRaw || []).map((o) => ({ ...o, total: calcularTotalComMargem(o.orcamento_itens, o.margem_percentual, o.acrescimo) }));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <Link href="/master/clientes" className="text-sm text-marinho/75">Voltar</Link>

      <PageHeader
        titulo={cliente.nome_empresa}
        subtitulo={[cliente.nome, cliente.email, cliente.cnpj && `CNPJ ${cliente.cnpj}`].filter(Boolean).join(', ')}
        direita={cliente.ativo === false ? <span className="text-sm font-bold rounded-lg px-3 py-1.5 bg-erro text-white">Desativada</span> : null}
      />

      {orcamentos.length === 0 && <Vazio>Nenhum orçamento ainda.</Vazio>}
      <Grupo titulo="Orçamentos" qtd={orcamentos.length}>
        {orcamentos.map((o) => <Linha key={o.id} href={`/master/orcamentos/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${fmtDate(o.criado_em)}`} info={<StatusTag status={o.status} />} valor={fmtBRL(o.total)} />)}
      </Grupo>
    </AppShell>
  );
}
