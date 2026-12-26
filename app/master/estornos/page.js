import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Filtros, Vazio } from '@/components/Lista';
import EstornoCartao from '@/components/EstornoCartao';
import EstornoAcoes from '@/components/EstornoAcoes';
import { MASTER_TABS } from '@/lib/navTabs';
import { STATUS_ESTORNO } from '@/lib/estornos';

export const dynamic = 'force-dynamic';

const FILTROS = [['abertos', 'Para analisar'], ['aprovado', 'A pagar'], ['pago', 'Pagos'], ['recusado', 'Recusados'], ['todos', 'Todos']];

export default async function EstornosPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const { data } = await supabase.from('estornos').select('*, clientes(nome_empresa)').order('criado_em', { ascending: false }).limit(300);
  const todos = data || [];
  const filtro = FILTROS.some(([v]) => v === searchParams?.status) ? searchParams.status : 'abertos';
  const casa = (e, f) => (f === 'todos' ? true : f === 'abertos' ? ['solicitado', 'em_analise'].includes(e.status) : e.status === f);
  const lista = todos.filter((e) => casa(e, filtro));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader titulo="Estornos" subtitulo="Pedidos de devolução das imobiliárias. Ao aprovar, vira conta a pagar no Financeiro" />
      <Filtros itens={FILTROS.map(([v, r]) => [`/master/estornos?status=${v}`, r, filtro === v, todos.filter((e) => casa(e, v)).length])} />
      {lista.length === 0 && <Vazio>Nenhum pedido {filtro === 'abertos' ? 'esperando análise' : 'neste filtro'}.</Vazio>}
      <Grupo titulo={FILTROS.find(([v]) => v === filtro)[1]} qtd={lista.length} total={lista.reduce((a, e) => a + Number(e.valor || 0), 0)}>
        {lista.map((e) => (
          <EstornoCartao key={e.id} e={e} mostrarImobiliaria>
            {e.orcamento_id && <Link href={`/master/orcamentos/${e.orcamento_id}`} className="font-semibold underline">Abrir o orçamento</Link>}
            <EstornoAcoes e={e} dono={!!profile.dono} />
            {!['solicitado', 'em_analise'].includes(e.status) && !(e.status === 'aprovado' && profile.dono) && <p className="text-marinho/75">{STATUS_ESTORNO[e.status]?.dica}</p>}
          </EstornoCartao>
        ))}
      </Grupo>
    </AppShell>
  );
}
