import { createAdminClient } from '@/lib/supabase/admin';
import AcoesRenova from '@/components/AcoesRenova';
import { autoEnvioLigado } from '@/lib/renova';

export const dynamic = 'force-dynamic';

const ROTULO = { recebido: 'Recebido', processando: 'Processando…', para_conferir: 'Para conferir', pronto: 'Pronto (aguardando envio)', enviado: 'Devolvido à Renova', erro: 'Erro' };

export default async function RenovaPage() {
  const admin = createAdminClient();
  const { data: lista } = await admin.from('renova_entradas').select('*, orcamentos(numero)').order('criado_em', { ascending: false }).limit(60);
  const pendentes = (lista || []).filter((e) => e.status !== 'enviado');
  const feitos = (lista || []).filter((e) => e.status === 'enviado');
  const card = (e) => (
    <div key={e.id} className="rounded-lg border bg-white p-4 text-sm space-y-2">
      <div className="flex flex-wrap justify-between gap-2">
        <div><b>{e.orcamentos?.numero || 'Laudo ' + e.laudo_id}</b> · {e.imobiliaria_nome || '—'} · {e.tipo === 'fianca' ? 'Fiança' : 'Rescisão'}</div>
        <div className="text-marinho/70">{ROTULO[e.status] || e.status}</div>
      </div>
      <div className="text-marinho/70">{e.endereco || 'Endereço não identificado'}</div>
      {(e.motivo_conferir || []).length > 0 && <ul className="list-disc pl-5 text-amber-700">{e.motivo_conferir.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      {e.erro && <div className="text-red-600">{e.erro}</div>}
      <AcoesRenova id={e.id} status={e.status} orcamentoId={e.orcamento_id} />
    </div>
  );
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Renova → Orçamentos automáticos</h1>
        <p className="text-sm text-marinho/70">Modo atual: {autoEnvioLigado() ? 'AUTOMÁTICO — o que está sem dúvida já volta sozinho para a Renova; só aparece aqui o que precisa de você.' : 'CONFERÊNCIA — nada volta para a Renova até você clicar em "Liberar".'} Os dois orçamentos (oficial + Orçamento 2) sempre voltam juntos.</p>
      </div>
      <section className="space-y-3"><h2 className="font-medium">Para conferir / em andamento ({pendentes.length})</h2>{pendentes.length ? pendentes.map(card) : <div className="text-sm text-marinho/60">Nada pendente.</div>}</section>
      <section className="space-y-3"><h2 className="font-medium">Já devolvidos ({feitos.length})</h2>{feitos.map(card)}</section>
    </div>
  );
}
