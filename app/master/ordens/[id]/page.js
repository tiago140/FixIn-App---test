import { logErro } from '@/lib/logErro';
import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import EditarChaves from '@/components/EditarChaves';
import EditarValoresRepasse from '@/components/EditarValoresRepasse';
import ImprimirOS from '@/components/ImprimirOS';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import StatusOS from '@/components/StatusOS';
import OrdemMasterAcoes from '@/components/OrdemMasterAcoes';
import OrdemMasterExecucao from '@/components/OrdemMasterExecucao';
import AcompanhamentoOS from '@/components/AcompanhamentoOS';
import InteressadosObra from '@/components/InteressadosObra';
import { carregarObras } from '@/lib/obras';
import PrazoOS from '@/components/PrazoOS';
import MensagensOS from '@/components/MensagensOS';
import GaleriaFotosOS from '@/components/GaleriaFotosOS';
import RegistrarPagamentoOS from '@/components/RegistrarPagamentoOS';
import { createAdminClient } from '@/lib/supabase/admin';
import PagarPixOS from '@/components/PagarPixOS';
import { pixPrestadorAtivo, chaveMascarada, atualizarPixDaOrdem } from '@/lib/pixPrestador';
import { urlArquivo } from '@/lib/arquivos';
import { urlSite } from '@/lib/chamados';
import { FileText } from 'lucide-react';
import { MASTER_TABS } from '@/lib/navTabs';
import { ORIGEM_OS, totalItensOS } from '@/lib/ordensStatus';
import { fmtBRL, fmtDataHoraSP, calcularTotalComMargem } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function OrdemPage({ params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const { data: os } = await supabase.from('ordens_servico').select('*, prestadores(nome, telefone, email, pix_tipo, pix_chave), os_itens(*)').eq('id', params.id).maybeSingle();
  if (!os) notFound();
  if (profile.dono && os.status === 'aprovada') { try { await atualizarPixDaOrdem(createAdminClient(), os.id); } catch (e) { logErro('master/ordens/[id]', e); } }
  const itens = (os.os_itens || []).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  const total = totalItensOS(itens);
  // Tudo em paralelo (antes eram consultas em fila e a tela demorava para abrir).
  const [{ data: laudoAss }, { data: fotos }, { data: notas }, { data: pagamentos }, { data: mensagens }, { data: clientes }, { data: orc }, { count: nOrd }] = await Promise.all([
    supabase.from('os_laudos_finalizacao').select('id').eq('os_id', os.id).eq('rodada', os.rodada || 0).maybeSingle(),
    supabase.from('os_fotos').select('*').eq('os_id', os.id).order('criado_em', { ascending: true }),
    supabase.from('os_notas').select('*').eq('os_id', os.id).order('criado_em', { ascending: true }),
    supabase.from('pagamentos_prestador').select('*').eq('os_id', os.id).order('data_pagamento', { ascending: true }),
    supabase.from('os_mensagens').select('*').eq('os_id', os.id).order('criado_em', { ascending: true }),
    supabase.from('clientes').select('id, nome_empresa').eq('ativo', true).order('nome_empresa'),
    os.orcamento_id ? supabase.from('orcamentos').select('margem_percentual, acrescimo, orcamento_itens(mo, ma)').eq('id', os.orcamento_id).maybeSingle() : Promise.resolve({ data: null }),
    os.orcamento_id ? supabase.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('orcamento_id', os.orcamento_id).not('status', 'in', '(cancelada,recusada)') : Promise.resolve({ count: 0 }),
  ]);
  const recebido = orc ? calcularTotalComMargem(orc.orcamento_itens || [], orc.margem_percentual, orc.acrescimo) : null;
  const variasOrdens = (nOrd || 0) > 1;
  const editavelValores = itens.length > 0 && !['paga', 'cancelada', 'recusada'].includes(os.status);
  const pago = (pagamentos || []).filter((p) => (p.status || 'confirmado') === 'confirmado').reduce((s, p) => s + Number(p.valor), 0);
  const emProcesso = (pagamentos || []).filter((p) => p.status === 'processando').reduce((s, p) => s + Number(p.valor), 0);
  const rodada = os.rodada || 0;
  const fotosAtuais = (fotos || []).filter((f) => f.rodada === rodada && f.tipo !== 'reprovacao');
  const fotosReprov = (fotos || []).filter((f) => f.tipo === 'reprovacao' && f.rodada <= rodada);
  const fotosAnteriores = (fotos || []).filter((f) => f.rodada < rodada && f.tipo !== 'reprovacao');
  const linkAtual = os.token_fotos && (!os.token_expira || new Date(os.token_expira) > new Date()) ? `${urlSite()}/foto/${os.token_fotos}` : null;
  const emFasePagamento = ['em_execucao', 'conclusao_pendente', 'aprovada', 'paga'].includes(os.status);

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        titulo={`${os.numero}, ${os.prestadores?.nome || ''}`}
        subtitulo={os.endereco}
        direita={<StatusOS status={os.status} />}
      />
      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="min-w-0 space-y-5">
          <div className="card p-5 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div><span className="text-xs text-marinho/75 block">Origem</span>{ORIGEM_OS[os.origem]}</div>
            <div><span className="text-xs text-marinho/75 block">Criada em</span>{fmtDataHoraSP(os.criado_em)}</div>
            <div><span className="text-xs text-marinho/75 block">Prestador</span><Link className="hover:underline" href={`/master/prestadores/${os.prestador_id}`}>{os.prestadores?.nome}</Link>{os.prestadores?.telefone ? `, ${os.prestadores.telefone}` : ''}</div>
            {os.orcamento_id && <div><span className="text-xs text-marinho/75 block">Orçamento</span><Link className="hover:underline font-semibold" href={`/master/orcamentos/${os.orcamento_id}`}>Abrir orçamento</Link></div>}
            {os.aceito_em && <div><span className="text-xs text-marinho/75 block">Aceita em</span>{fmtDataHoraSP(os.aceito_em)}</div>}
            {os.liberado_em && <div><span className="text-xs text-marinho/75 block">Liberada para execução</span>{fmtDataHoraSP(os.liberado_em)}</div>}
            <EditarChaves osId={os.id} valor={os.chaves} />
            {laudoAss && <div className="sm:col-span-2"><a href={`/api/ordens/${os.id}/laudo-final`} target="_blank" rel="noreferrer" className="btn btn-primario">Abrir laudo de finalização assinado (PDF)</a></div>}
            {os.descricao && <div className="sm:col-span-2"><span className="text-xs text-marinho/75 block">Instruções</span><p className="whitespace-pre-wrap">{os.descricao}</p></div>}
            {os.recusa_motivo && <div className="sm:col-span-2 bg-erro/10 border border-erro/30 rounded-lg p-3"><span className="text-xs text-erro block font-semibold">Motivo da recusa</span>{os.recusa_motivo}</div>}
          </div>

          {editavelValores && <EditarValoresRepasse osId={os.id} endereco={os.endereco} itens={itens.map((i) => ({ id: i.id, ambiente: i.ambiente, servico: i.servico, descricao: i.descricao, mo: i.mo, ma: i.ma }))} recebido={recebido} varias={variasOrdens} />}
          {!editavelValores && <div className="card rounded-xl overflow-x-auto">
            <div className="py-3 border-b border-linha font-semibold flex flex-wrap items-center justify-between gap-3">Valores do prestador (custo)<ImprimirOS osId={os.id} endereco={os.endereco} /></div>
            {!itens.length ? <p className="p-5 text-sm text-marinho/75">O prestador ainda não enviou valores.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-marinho/75 border-b border-linha">
                  <th className="px-0 py-2">Ambiente</th><th className="px-3 py-2">Serviço</th><th className="px-3 py-2 text-right">Mão de obra</th><th className="px-3 py-2 text-right">Material</th><th className="px-0 py-2 text-right">Subtotal</th>
                </tr></thead>
                <tbody>
                  {itens.map((i) => (
                    <tr key={i.id} className="border-b border-linha last:border-0">
                      <td className="px-0 py-2.5">{i.ambiente || '—'}</td>
                      <td className="px-3 py-2.5"><b>{i.servico}</b>{i.descricao && <span className="block text-xs text-marinho/75">{i.descricao}</span>}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{fmtBRL(i.mo)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{fmtBRL(i.ma)}</td>
                      <td className="px-0 py-2.5 text-right font-mono font-semibold">{fmtBRL((Number(i.mo) || 0) + (Number(i.ma) || 0))}</td>
                    </tr>
                  ))}
                  <tr className="bg-papel"><td colSpan={4} className="px-0 py-3 text-right font-semibold">Total do prestador</td><td className="px-0 py-3 text-right font-mono font-bold">{fmtBRL(total)}</td></tr>
                </tbody>
              </table>
            )}
          </div>}

          {(fotosAtuais.length > 0 || os.status === 'conclusao_pendente') && (
            <div className="card p-5 rounded-xl space-y-3">
              <div className="flex items-baseline justify-between"><h3 className="font-semibold">Fotos da execução</h3>{os.conclusao_obs && <span className="text-xs text-marinho/75">Obs.: {os.conclusao_obs}</span>}</div>
              <GaleriaFotosOS fotos={fotosAtuais} vazio="O prestador ainda não enviou fotos." />
            </div>
          )}
          {os.reprovacao_motivo && os.status === 'reprovada' && (
            <div className="card p-5 rounded-xl space-y-3"><h3 className="font-semibold text-erro">Reprovada — aguardando o prestador refazer</h3><p className="text-sm whitespace-pre-wrap">{os.reprovacao_motivo}</p><GaleriaFotosOS fotos={fotosReprov.filter((f) => f.rodada === rodada)} vazio="" /></div>
          )}
          {fotosAnteriores.length > 0 && <details className="card p-4 rounded-xl"><summary className="text-sm font-semibold cursor-pointer">Fotos de envios anteriores ({fotosAnteriores.length})</summary><div className="mt-3"><GaleriaFotosOS fotos={fotosAnteriores} /></div></details>}

          {(notas || []).length > 0 && (
            <div className="card p-5 rounded-xl space-y-2"><h3 className="font-semibold">Notas fiscais do prestador</h3>
              {notas.map((n) => <a key={n.id} href={urlArquivo('ordens-arquivos', n.path)} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm underline"><FileText size={15} /> {n.numero ? `NF ${n.numero}` : n.nome_arquivo || 'Nota fiscal'}{n.valor ? `, ${fmtBRL(n.valor)}` : ''}</a>)}
            </div>
          )}

          {emFasePagamento && (
            <div className="card p-5 rounded-xl space-y-3">
              <div className="flex items-baseline justify-between"><h3 className="font-semibold">Pagamento ao prestador</h3><span className="text-sm text-marinho/75">Pago <b className="font-mono text-marinho">{fmtBRL(pago)}</b> de <b className="font-mono text-marinho">{fmtBRL(total)}</b></span></div>
              {(pagamentos || []).length > 0 && (
                <ul className="space-y-1.5">
                  {pagamentos.map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-sm border border-linha rounded-lg px-3 py-2">
                      <span><b className="font-mono">{fmtBRL(p.valor)}</b><span className="text-marinho/75">, {new Date(p.data_pagamento + 'T12:00:00').toLocaleDateString('pt-BR')}{p.forma ? `, ${p.forma}` : ''}</span>{p.status && p.status !== 'confirmado' && <span className="ml-2 text-xs font-semibold">{{ processando: 'Processando', falhou: 'Falhou', cancelado: 'Cancelado' }[p.status]}{p.erro ? ` — ${p.erro}` : ''}</span>}</span>
                      {p.comprovante_url && <a href={p.comprovante_url} target="_blank" rel="noreferrer" className="underline flex items-center gap-1"><FileText size={14} /> Comprovante</a>}
                      {p.comprovante_path && <a href={urlArquivo('ordens-arquivos', p.comprovante_path)} target="_blank" rel="noreferrer" className="underline flex items-center gap-1"><FileText size={14} /> Comprovante</a>}
                    </li>
                  ))}
                </ul>
              )}
              {profile.dono && os.status === 'aprovada' && <PagarPixOS osId={os.id} saldo={Math.max(0, total - pago - emProcesso)} chaveMasc={os.prestadores?.pix_chave ? chaveMascarada(os.prestadores.pix_tipo, os.prestadores.pix_chave) : ''} ativo={pixPrestadorAtivo()} motivo="O Pix automático ainda não foi ligado no sistema. Use o registro abaixo, com comprovante." temProcessando={emProcesso > 0} />}
              {profile.dono ? <RegistrarPagamentoOS osId={os.id} saldo={Math.max(0, total - pago - emProcesso)} /> : <p className="text-xs text-marinho/75">O registro de pagamentos é feito pelo perfil de gestão.</p>}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <OrdemMasterExecucao os={{ id: os.id, status: os.status, endereco: os.endereco }} linkAtual={linkAtual} telefone={os.prestadores?.telefone} />
          <PrazoOS osId={os.id} prazo={os.prazo_em || ''} />
          <MensagensOS osId={os.id} mensagens={mensagens || []} lado="equipe" api={`/api/ordens/${os.id}/mensagens`} />
          <AcompanhamentoOS osId={os.id} status={os.status} ativo={!!os.acompanhamento_ativo} linkAtual={os.token_acompanhamento ? `${urlSite()}/acompanhar/${os.token_acompanhamento}` : null} />
          <InteressadosObra obras={await carregarObras(os.orcamento_id, { osId: os.id })} />
          <OrdemMasterAcoes os={{ id: os.id, status: os.status, orcamento_id: os.orcamento_id, cliente_id: os.cliente_id }} clientes={clientes || []} />
        </div>
      </div>
    </AppShell>
  );
}
