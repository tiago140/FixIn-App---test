import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import NumerosPrestador from '@/components/NumerosPrestador';
import { Grupo, Linha } from '@/components/Lista';
import StatusOS from '@/components/StatusOS';
import { PRESTADOR_TABS } from '@/lib/navTabs';
import { totalItensOS } from '@/lib/ordensStatus';
import { urlArquivo } from '@/lib/arquivos';
import { fmtBRL } from '@/lib/format';
import { FileText } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PrestadorFinanceiro() {
  const { profile, supabase } = await getProfile();
  const [{ data: ordens }, { data: pags }, { data: notas }] = await Promise.all([
    supabase.from('ordens_servico').select('id, numero, endereco, status, os_itens(mo, ma)').in('status', ['em_execucao', 'reprovada', 'conclusao_pendente', 'aprovada', 'paga']).order('criado_em', { ascending: false }),
    supabase.from('pagamentos_prestador').select('*').order('data_pagamento', { ascending: false }),
    supabase.from('os_notas').select('os_id'),
  ]);
  const lista = (ordens || []).map((o) => {
    const total = totalItensOS(o.os_itens);
    const meus = (pags || []).filter((p) => p.os_id === o.id);
    const pago = meus.filter((p) => (p.status || 'confirmado') === 'confirmado').reduce((s, p) => s + Number(p.valor), 0);
    return { ...o, total, pago, saldo: Math.max(0, total - pago), pags: meus, temNota: (notas || []).some((n) => n.os_id === o.id) };
  });
  const precisamNota = lista.filter((o) => ['conclusao_pendente', 'aprovada', 'paga'].includes(o.status));
  const comNota = precisamNota.filter((o) => o.temNota).length;
  const fin = {
    aReceber: lista.filter((o) => ['aprovada', 'paga'].includes(o.status)).reduce((s, o) => s + o.saldo, 0),
    emExecucao: lista.filter((o) => ['em_execucao', 'reprovada', 'conclusao_pendente'].includes(o.status)).reduce((s, o) => s + o.total, 0),
    recebido: (pags || []).filter((p) => (p.status || 'confirmado') === 'confirmado').reduce((s, p) => s + Number(p.valor), 0),
    processando: (pags || []).filter((p) => p.status === 'processando').reduce((s, p) => s + Number(p.valor), 0),
    comNota, semNota: precisamNota.length - comNota,
  };

  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <PageHeader titulo="Dinheiro" subtitulo="O que você já recebeu, o que falta e os comprovantes" />
      <NumerosPrestador fin={fin} />
      {!lista.length ? <div className="py-14 text-center text-sm text-marinho/75">Quando um serviço for liberado, os valores e pagamentos aparecem aqui.</div> : (
        <Grupo titulo="Por serviço" qtd={lista.length}>
          {lista.map((o) => (
            <Linha key={o.id} href={`/prestador/ordens/${o.id}`} titulo={o.endereco} sub={`${o.numero}${o.temNota ? ', nota anexada' : ', falta a nota'}`} valor={fmtBRL(o.total)}
              info={<><StatusOS status={o.status} /><span className="block text-xs">{o.pago > 0 ? `${fmtBRL(o.pago)} pago` : 'nada pago'}{o.saldo > 0 && o.pago > 0 ? `, falta ${fmtBRL(o.saldo)}` : ''}</span></>}>
              {o.pags.some((p) => p.comprovante_url || p.comprovante_path) && <p className="pb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">{o.pags.flatMap((p) => [p.comprovante_url, p.comprovante_path && urlArquivo('ordens-arquivos', p.comprovante_path)].filter(Boolean).map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline"><FileText size={13} aria-hidden="true" /> Comprovante de {new Date(p.data_pagamento + 'T12:00:00').toLocaleDateString('pt-BR')}</a>))}</p>}
            </Linha>
          ))}
        </Grupo>
      )}
    </AppShell>
  );
}
