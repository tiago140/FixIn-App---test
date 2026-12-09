import { logErro } from '@/lib/logErro';
import BotaoVoltar from '@/components/BotaoVoltar';
import { urlArquivo } from '@/lib/arquivos';
import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import StatusTag from '@/components/StatusTag';
import Chat from '@/components/Chat';
import DocumentosFiscais from '@/components/DocumentosFiscais';
import ComprovantesPagamento from '@/components/ComprovantesPagamento';
import BotoesPdfOrcamento from '@/components/BotoesPdfOrcamento';
import ResponderOrcamentoButtons from '@/components/ResponderOrcamentoButtons';
import InteressadosObra from '@/components/InteressadosObra';
import { carregarObras } from '@/lib/obras';
import { createAdminClient } from '@/lib/supabase/admin';
import { imobiliariaTabs } from '@/lib/navTabs';
import { veValores } from '@/lib/permissoes';
import { fmtBRL, fmtDate, fmtDataHora } from '@/lib/format';

export const dynamic = 'force-dynamic';

const num = (v) => (v == null ? null : Number(v));

export default async function ImobiliariaOrcamentoDetalhe({ params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role === 'master') redirect('/master/dashboard');
  const ver = veValores(profile);

  // Tudo vem das visões protegidas: sem custo, margem ou comissão; valores só para o administrador.
  const { data: orcamento } = await supabase.from('orcamentos_cliente').select('*').eq('id', params.id).single();
  if (!orcamento) notFound();

  const { data: itens } = await supabase.from('orcamento_itens_cliente').select('*').eq('orcamento_id', params.id).order('ordem');
  const { data: mensagens } = await supabase.from('mensagens').select('*').eq('orcamento_id', params.id).order('criado_em');
  const { data: documentosRaw } = await supabase
    .from('orcamento_documentos_fiscais')
    .select('*')
    .eq('orcamento_id', params.id)
    .order('criado_em', { ascending: false });

  const documentos = (documentosRaw || []).map((d) => ({
    ...d,
    url: urlArquivo('documentos-fiscais', d.arquivo_path),
  }));

  const { data: comprovantesRaw } = await supabase
    .from('orcamento_comprovantes_cliente')
    .select('*')
    .eq('orcamento_id', params.id)
    .order('criado_em', { ascending: false });
  const comprovantes = (comprovantesRaw || []).map((c) => ({
    ...c,
    valor: num(c.valor),
    url: urlArquivo('comprovantes-pagamento', c.arquivo_path),
  }));

  // O PDF do orçamento pode ser impresso por qualquer usuário da imobiliária (a visão protegida o esconde do operacional, então lemos só esse campo no servidor, após a checagem acima).
  let pdfUrlImpressao = orcamento.pdf_url || null;
  if (!pdfUrlImpressao) {
    try { const { data: p } = await createAdminClient().from('orcamentos').select('pdf_url').eq('id', params.id).single(); pdfUrlImpressao = p?.pdf_url || null; } catch (e) { logErro('imobiliaria/orcamentos/[id]', e); }
  }
  // Seguro fiança: o segundo orçamento (PDF) também fica disponível para baixar/imprimir, quando já foi gerado.
  let pdf2Url = null;
  if (orcamento.seguro_fianca) {
    try { const { data: p2 } = await createAdminClient().from('orcamentos').select('pdf2_url').eq('id', params.id).single(); pdf2Url = p2?.pdf2_url || null; } catch (e) { logErro('imobiliaria/orcamentos/[id]', e); }
  }
  const obras = await carregarObras(params.id);
  const { data: acompRow } = await supabase.from('acompanhamentos').select('id').eq('orcamento_id', params.id).maybeSingle();
  const acompId = acompRow?.id || null;
  const total = num(orcamento.total);
  // Administrador: vê tudo. Operacional: só valor e PDF dos orçamentos que ELA mesma solicitou — o banco já devolve nulo nos outros.
  const verEste = ver || total != null;

  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <BotaoVoltar fallback="/imobiliaria/dashboard" />

      <div className="mt-3">
        <PageHeader
          icone="orcamentos"
          titulo={orcamento.numero}
          etiqueta={profile.empresa}
          subtitulo={`${orcamento.endereco} · criado em ${fmtDate(orcamento.criado_em)}`}
          direita={
            <>
              {orcamento.em_atraso && (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-full px-3 py-1 bg-erro/10 text-erro border border-erro/40">
                  <AlertTriangle size={14} /> Pagamento em atraso
                </span>
              )}
              <StatusTag status={orcamento.status} />
            </>
          }
        />
      </div>

      <div className="space-y-6">
        {['aprovado', 'em_execucao', 'finalizado'].includes(orcamento.status) && (
          <div className="card p-5">
            <div className="text-xs text-marinho/50">Aprovação</div>
            <div className="text-sm mt-1"><b className="text-sucesso">Aprovado</b>{orcamento.aprovado_em ? ` em ${fmtDataHora(orcamento.aprovado_em)}` : ''} por <b className="text-marinho">{orcamento.aprovado_por_nome || 'nome não registrado'}</b></div>
          </div>
        )}
        {['enviado', 'aprovado', 'em_execucao', 'finalizado', 'rejeitado'].includes(orcamento.status) && (
          <div className="card p-5">
            <div className="text-xs text-marinho/50">Orçamento em PDF</div>
            <BotoesPdfOrcamento pdfUrl={pdfUrlImpressao} nomeArquivo={`${orcamento.numero}.pdf`} orcamentoId={orcamento.id} />
          </div>
        )}
        {pdf2Url && ['enviado', 'aprovado', 'em_execucao', 'finalizado', 'rejeitado'].includes(orcamento.status) && (
          <div className="card p-5">
            <div className="text-xs text-marinho/50">Segundo orçamento em PDF (seguro fiança)</div>
            <BotoesPdfOrcamento pdfUrl={pdf2Url} nomeArquivo={`${orcamento.numero} - Orcamento 2.pdf`} />
          </div>
        )}
        <div className="card p-5">
          <div className="text-xs text-marinho/50 mb-1">Ambientes e serviços</div>
          {(() => {
            // Agrupa por ambiente/serviço (Pintura geral, Reparos, Faxina e limpeza…) e mostra o subtotal de cada grupo.
            const grupos = [];
            (itens || []).forEach((it) => {
              let g = grupos.find((x) => x.ambiente === it.ambiente);
              if (!g) { g = { ambiente: it.ambiente, itens: [] }; grupos.push(g); }
              g.itens.push(it);
            });
            return grupos.map((g) => {
              const subtotal = g.itens.reduce((acc, it) => acc + (Number(it.preco) || 0), 0);
              return (
                <div key={g.ambiente || 'geral'} className="mt-3 first:mt-1">
                  <div className="rounded bg-papel px-2 py-1 text-xs font-bold uppercase tracking-wide text-marinho">{g.ambiente || 'Geral'}</div>
                  {g.itens.map((it) => (
                    <div key={it.id} className="py-1.5 border-b border-linha text-sm flex justify-between gap-3">
                      <div>
                        <span className="font-medium">{it.servico}</span>
                        {it.descricao ? <span className="text-marinho/60"> — {it.descricao}</span> : null}
                      </div>
                      {verEste && it.preco != null && <span className="font-mono text-marinho/70 whitespace-nowrap">{fmtBRL(it.preco)}</span>}
                    </div>
                  ))}
                  {verEste && g.itens.some((it) => it.preco != null) && (
                    <div className="pt-1.5 text-right text-sm font-semibold text-marinho">Subtotal {g.ambiente || 'Geral'}: <span className="font-mono">{fmtBRL(subtotal)}</span></div>
                  )}
                </div>
              );
            });
          })()}
          {orcamento.garantia && (
            <div className="mt-3 text-sm"><span className="font-semibold">Garantia: </span>{orcamento.garantia}</div>
          )}
          {verEste && total != null && (
            <div className="mt-4 flex justify-between text-lg font-semibold">
              <span>Total</span>
              <span className="font-mono">{fmtBRL(total)}</span>
            </div>
          )}
        </div>

        {orcamento.status === 'enviado' && <ResponderOrcamentoButtons orcamentoId={orcamento.id} />}
        {['pendente', 'em_preparacao'].includes(orcamento.status) && (
          <ResponderOrcamentoButtons
            orcamentoId={orcamento.id}
            bloqueado="A FixIn ainda está preparando este orçamento. Os botões de aprovar e recusar liberam assim que ele for enviado para você (você será avisado por e-mail)."
          />
        )}

        {['aprovado', 'em_execucao', 'finalizado'].includes(orcamento.status) && (
          <ComprovantesPagamento
            orcamentoId={orcamento.id}
            comprovantes={comprovantes}
            role="imobiliaria"
            veValores={ver}
            total={total}
            valorPago={num(orcamento.valor_pago)}
            pagamentoClienteStatus={orcamento.pagamento_cliente_status}
          />
        )}

        {acompId && <Link href={`/imobiliaria/acompanhamento/${acompId}`} className="card rounded-xl p-4 flex items-center justify-between text-sm font-semibold">Acompanhar a obra: fotos e andamento <span aria-hidden>→</span></Link>}
        <InteressadosObra obras={obras} />
        <DocumentosFiscais orcamentoId={orcamento.id} documentos={documentos} role="imobiliaria" />
        <Chat orcamentoId={orcamento.id} profile={profile} mensagensIniciais={mensagens || []} />
      </div>
    </AppShell>
  );
}
