import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import AcoesRenova from '@/components/AcoesRenova';
import { totalRv } from '@/lib/rvOrcamentos';
import { fmtBRL } from '@/lib/format';

export const dynamic = 'force-dynamic';
const ROTULO = { recebido: 'Processando…', para_conferir: 'Para conferir', pronto: 'Pronto (a Renova já vê)', aprovado: 'Aprovado, virou orçamento FixIn' };

export default async function RenovaPage() {
  const { profile } = await getProfile();
  if (!profile) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  const admin = createAdminClient();
  const { data: lista } = await admin.from('rv_orcamentos').select('*, orcamentos(numero)').order('criado_em', { ascending: false }).limit(80);
  const abertos = (lista || []).filter((r) => r.status !== 'aprovado');
  const aprovados = (lista || []).filter((r) => r.status === 'aprovado');
  const dias = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
  const card = (r) => (
    <div key={r.id} className="rounded-lg border bg-white p-4 text-sm space-y-2">
      <div className="flex flex-wrap justify-between gap-2">
        <div><b>{r.codigo}</b>, {r.tipo === 'rescisao' ? 'Rescisão' : r.tipo}{r.orcamentos?.numero ? `, virou ${r.orcamentos.numero}` : ''}</div>
        <div className="text-marinho/75">{ROTULO[r.status] || r.status}{r.status !== 'aprovado' ? `, some em ${dias(r.expira_em)} dia(s)` : ''}</div>
      </div>
      <div className="text-marinho/75">{r.endereco}</div>
      {r.status !== 'aprovado' && <div>Total: <b>{fmtBRL(totalRv(r))}</b>, {(r.itens || []).length} item(ns)</div>}
      {(r.motivo_conferir || []).length > 0 && <ul className="list-disc pl-5 text-amber-700">{r.motivo_conferir.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      {r.status !== 'aprovado' && (r.itens || []).length > 0 && (
        <details><summary className="cursor-pointer text-xs underline">Ver itens</summary>
          <ul className="mt-1 space-y-0.5 text-xs">{r.itens.map((i, k) => <li key={k}>{i.servico} — MO {fmtBRL(i.mo)}, MA {fmtBRL(i.ma)}</li>)}</ul></details>
      )}
      {r.status !== 'aprovado' && <AcoesRenova id={r.id} status={r.status} />}
    </div>
  );
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Renova, pré-orçamentos (RV-ORC)</h1>
        <p className="text-sm text-marinho/75">Os pedidos do painel Renova ficam aqui, fora da lista de orçamentos e do caixa. Duram 15 dias; só o que a Renova aprovar vira orçamento FixIn. A Renova sempre recebe os dois orçamentos juntos (oficial + Orçamento 2).</p>
      </div>
      <section className="space-y-3"><h2 className="font-medium">Em aberto ({abertos.length})</h2>{abertos.length ? abertos.map(card) : <div className="text-sm text-marinho/75">Nada em aberto.</div>}</section>
      <section className="space-y-3"><h2 className="font-medium">Aprovados ({aprovados.length})</h2>{aprovados.map(card)}</section>
    </div>
  );
}
