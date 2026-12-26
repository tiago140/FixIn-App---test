import { logErro } from '@/lib/logErro';
import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { TopoFinanceiro } from '@/components/financeiro/Financeiro';
import { MASTER_TABS } from '@/lib/navTabs';
import { valoresMoMa } from '@/lib/nfse';
import { asaasBase } from '@/lib/asaas';
import Link from 'next/link';
import NotasFiscais from '@/components/notas/NotasFiscais';
import AtualizarPdfs from '@/components/notas/AtualizarPdfs';
import ReciboForm from '@/components/notas/ReciboForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Notas e recibos' };

export default async function NotasPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard');

  const aba = ['recibos', 'ajustes'].includes(searchParams?.aba) ? searchParams.aba : 'notas';
  let historico = [];
  if (aba === 'recibos') {
    const { data: h } = await supabase.from('recibos').select('id, criado_em, valor, dados').gte('criado_em', new Date(Date.now() - 30 * 86400000).toISOString()).order('id', { ascending: false }).limit(200);
    historico = h || [];
  }
  const { data: cfg } = await supabase.from('nf_config').select('*').eq('id', 1).maybeSingle();
  const { data: notas } = await supabase.from('notas_fiscais').select('id, criado_em, orcamento_id, tomador, descricao, valor, valor_material, nota_fiscal').order('id', { ascending: false }).limit(200);
  const { data: orcs } = await supabase.from('orcamentos').select('id, numero, endereco, status, cliente_id, margem_percentual, acrescimo, clientes(nome_empresa, nf_tomador), orcamento_itens(mo, ma)').in('status', ['aprovado', 'em_execucao', 'finalizado']).order('criado_em', { ascending: false }).limit(300);
  const numPorId = {};
  const opcoes = (orcs || []).map((o) => {
    const v = valoresMoMa(o.orcamento_itens, o.margem_percentual, o.acrescimo);
    numPorId[o.id] = o.numero;
    return { id: o.id, numero: o.numero, endereco: o.endereco, cliente: o.clientes?.nome_empresa || '', tomador: o.clientes?.nf_tomador || null, mo: v.mo, ma: v.ma };
  });
  let ambiente = 'producao'; try { ambiente = asaasBase().includes('sandbox') ? 'sandbox' : 'producao'; } catch (e) { logErro('master/financeiro/notas', e); }
  const lista = (notas || []).map((n) => ({ ...n, numero_orc: numPorId[n.orcamento_id] || '' }));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <TopoFinanceiro aba="notas" />
      <nav aria-label="Notas e recibos" className="flex sm:gap-1 overflow-x-auto -ml-2 sm:-ml-3 mb-5">
        {[['notas', 'Notas fiscais'], ['recibos', 'Recibos'], ['ajustes', 'Ajustes fiscais']].map(([k, l]) => (
          <Link key={k} href={`/master/financeiro/notas?aba=${k}`} aria-current={aba === k ? 'page' : undefined} className={`rounded-lg px-2 sm:px-3 py-2 text-sm font-medium whitespace-nowrap ${aba === k ? 'bg-marinho/10 text-marinho' : 'text-marinho/75 hover:text-marinho'}`}>{l}</Link>
        ))}
      </nav>
      {aba === 'recibos'
        ? <ReciboForm historico={historico} />
        : <NotasFiscais key={aba} ajustes={aba === 'ajustes'} cfg={cfg || {}} opcoes={opcoes} notas={lista} ambiente={ambiente} orcInicial={searchParams?.orc || ''} />}
      {aba === 'ajustes' && <div className="mt-5"><AtualizarPdfs /></div>}
    </AppShell>
  );
}
