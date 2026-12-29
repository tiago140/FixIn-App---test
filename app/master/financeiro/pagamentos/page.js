import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CheckCircle2, Clock, FileText, Search } from 'lucide-react';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { MASTER_TABS } from '@/lib/navTabs';
import { TopoFinanceiro } from '@/components/financeiro/Financeiro';
import ConfirmarComprovante from '@/components/financeiro/ConfirmarComprovante';
import { inteiro, Medidor, Numero, Quadro } from '@/components/Quadros';
import { ESTAGIOS_APROVADO } from '@/lib/painel';
import { situacaoPagamento } from '@/lib/quemPagou';
import { urlArquivo } from '@/lib/arquivos';
import { calcularTotalComMargem, fmtBRL, fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Quem pagou' };

const GRUPOS = [
  ['tudo', 'Confirme: parece pago por inteiro', 'abra o comprovante, veja se o dinheiro entrou e confirme'],
  ['parte', 'Confirme: parece paga a entrada', 'depois de confirmar, ainda falta cobrar o resto'],
  ['saldo', 'Falta a segunda parte', 'a entrada já foi confirmada'],
  ['nada', 'Sem nenhum pagamento', 'nenhum comprovante enviado; cobre ou, se já recebeu, dê a baixa em Receber e pagar'],
  ['pago', 'Quitados', 'pagamento total confirmado'],
];
const CORES = { pago: 'var(--v3)', conferir: 'var(--v2)' };

// Todos os orçamentos aprovados, separados pelo pagamento do cliente. Só o dono vê.
export default async function QuemPagouPage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard');

  const [{ data: orcs }, { data: comps }, { data: movs }] = await Promise.all([
    supabase.from('orcamentos').select('id, numero, endereco, status, valor_pago, margem_percentual, acrescimo, aprovado_em, clientes(nome_empresa), orcamento_itens(mo, ma)').in('status', ESTAGIOS_APROVADO).order('aprovado_em', { ascending: true }),
    supabase.from('orcamento_comprovantes').select('id, orcamento_id, valor, tipo_pagamento, data_pagamento, verificado, arquivo_path').order('data_pagamento'),
    supabase.from('asaas_extrato').select('id, data, valor, lancamentos(orcamento_id)').eq('situacao', 'confirmar').gt('valor', 0),
  ]);
  const linhas = (orcs || []).filter((o) => !/^TESTE/i.test(o.numero || '')).map((o) => {
    const total = calcularTotalComMargem(o.orcamento_itens || [], o.margem_percentual, o.acrescimo);
    return { ...o, total, ...situacaoPagamento({ total, pago: Number(o.valor_pago) || 0, comprovantes: (comps || []).filter((c) => c.orcamento_id === o.id), banco: (movs || []).filter((m) => m.lancamentos?.orcamento_id === o.id) }) };
  });
  const soma = (k, ls = linhas) => ls.reduce((a, o) => a + o[k], 0);
  const total = soma('total') || 1;
  const cartao = (nome, k, cor, icone, nota) => <Numero icone={icone} cor={cor} nome={nome} valor={inteiro(soma(k))} nota={nota}><Medidor pct={(soma(k) / total) * 100} cor={cor} /></Numero>;
  const qtd = (...gs) => linhas.filter((o) => gs.includes(o.grupo)).length;

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <TopoFinanceiro aba="pagamentos" />
      <div className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-3 gap-4">
          {cartao('Confirmado', 'pago', 'var(--v3)', CheckCircle2, `${qtd('pago')} orçamento(s) quitados`)}
          {cartao('Esperando você confirmar', 'aConferir', 'var(--v2)', Search, `${qtd('tudo', 'parte')} orçamento(s) com comprovante ou Pix`)}
          {cartao('Sem comprovante', 'falta', 'var(--vn)', Clock, 'o que falta cobrar')}
        </div>
        {GRUPOS.map(([chave, titulo, sub]) => {
          const ls = linhas.filter((o) => o.grupo === chave);
          if (!ls.length) return null;
          return (
            <Quadro key={chave} titulo={`${titulo}: ${ls.length}`} sub={sub}>
              <ul className="border-t border-linha">
                {ls.map((o) => (
                  <li key={o.id} data-pagamento={chave} className="grid lg:grid-cols-[minmax(0,1fr)_280px_300px] gap-x-8 gap-y-2.5 items-center py-3.5 border-b border-linha text-sm text-marinho">
                    <div className="min-w-0">
                      <Link href={`/master/orcamentos/${o.id}`} className="font-medium hover:underline">{o.endereco}</Link>
                      <div className="text-xs text-marinho/75">{o.numero}, {o.clientes?.nome_empresa}, aprovado em {fmtDate(o.aprovado_em)}</div>
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between"><b className="font-semibold tabular-nums">{fmtBRL(o.total)}</b><span className={`text-xs ${o.falta > 0 ? 'text-erro font-semibold' : 'text-marinho/75'}`}>{o.total ? (o.falta > 0 ? `falta ${fmtBRL(o.falta)}` : 'nada a cobrar') : 'orçamento sem valores'}</span></div>
                      <div className="flex h-3 mt-1.5 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }} aria-hidden="true">
                        {['pago', 'conferir'].map((k) => <span key={k} style={{ width: `${o.total ? ((k === 'pago' ? o.pago : o.aConferir) / o.total) * 100 : 0}%`, background: CORES[k] }} />)}
                      </div>
                      <div className="text-xs text-marinho/75 mt-1">{[o.pago > 0 && `${fmtBRL(o.pago)} confirmado`, o.aConferir > 0 && `${fmtBRL(o.aConferir)} para confirmar`].filter(Boolean).join(', ') || 'nada recebido'}</div>
                    </div>
                    <div className="space-y-2">
                      {o.banco.map((m) => <div key={m.id} className="text-xs"><b className="font-semibold">O Asaas recebeu {fmtBRL(m.valor)}</b> em {fmtDate(m.data)}. <Link href="/master/financeiro/conciliacao" className="underline font-semibold">Confirmar na Conciliação</Link></div>)}
                      {o.conferir.map((c) => (
                        <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <a href={urlArquivo('comprovantes-pagamento', c.arquivo_path)} target="_blank" rel="noreferrer" className="flex-1 min-w-[150px] inline-flex items-start gap-1.5 text-xs underline"><FileText size={14} className="shrink-0 mt-0.5" aria-hidden="true" />{c.tipo_pagamento === 'integral' ? 'Integral' : 'Entrada'} {fmtBRL(c.valor)}, {fmtDate(c.data_pagamento)}</a>
                          {/* com o Pix já no Asaas, a baixa é por lá: confirmar os dois lados confunde a conciliação */}
                          {!o.banco.length && <ConfirmarComprovante orcamentoId={o.id} comprovanteId={c.id}>Confirmar</ConfirmarComprovante>}
                        </div>
                      ))}
                      {!o.banco.length && !o.conferir.length && o.falta > 0 && <Link href={`/master/financeiro?f=${o.pago > 0 ? 'abertos' : 'atrasados'}`} className="text-xs font-semibold underline">Cobrar ou dar baixa</Link>}
                    </div>
                  </li>
                ))}
              </ul>
            </Quadro>
          );
        })}
      </div>
    </AppShell>
  );
}
