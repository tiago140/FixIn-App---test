'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BellRing, SearchCheck, Banknote, ChevronDown } from 'lucide-react';
import { Conta, Barras, ENTRA } from '@/components/financeiro/Financeiro';
import CaixaPrevisto from '@/components/financeiro/CaixaPrevisto';
import Agenda from '@/components/financeiro/Agenda';
import { fmtBRL, fmtDate } from '@/lib/format';
import { STATUS_LANC, CATEGORIAS_RECEBER, CATEGORIAS_PAGAR, emAberto, saldoAberto, vencido, somarDias } from '@/lib/lancamentos';
import { agruparMovimento, porPrazo, maiores, preverCaixa, semCusto, FILAS } from '@/lib/movimento';

const VERBO = { conferir: 'Conferir', liberar: 'Liberar', pagar: 'Pagar', cobrar: 'Cobrar' };
const ABAS = [['resolver', 'Para resolver'], ['receber', 'A receber'], ['pagar', 'A pagar'], ['tudo', 'Tudo']];
const SITUACAO = { conferir: ['Comprovante enviado', 'var(--c-ambar)'], liberar: ['Pronto para liberar', 'var(--c-azul)'], pagar: ['Pronto para pagar', 'var(--c-azul)'], cobrar: ['Cliente atrasado', 'var(--c-rosa)'], aguardar: ['No prazo', 'var(--c-cinza)'], concluido: ['Concluído', 'var(--c-verde)'], cancelado: ['Cancelado', 'var(--c-cinza)'] };
const PASSOS = [['cobrar', BellRing, '--c-rosa', '--t-erro', (n) => `Cobrar ${n} ${n === 1 ? 'conta atrasada' : 'contas atrasadas'}`], ['conferir', SearchCheck, '--c-ambar', '--t-alerta', (n) => `Conferir ${n} ${n === 1 ? 'comprovante' : 'comprovantes'}`], ['pagar', Banknote, '--c-azul', '--t-sai', (n) => `Pagar ${n} ${n === 1 ? 'conta liberada' : 'contas liberadas'}`]];
const passoDe = (i) => (i.passo === 'liberar' ? 'pagar' : i.passo);
const campo = 'border border-linha-forte rounded px-3 py-2 bg-white text-sm w-full';

export default function PainelLancamentos({ lancamentos, clientes, prestadores, comprovantes = [], cobrancas = [], negociados = [], extrato = [], extratoPendente = 0, jaEntrou, asaasPronto = false, tikpagPronto = false, ambiente = 'sandbox', saldo = null, hoje, filaInicial = 'resolver' }) {
  const router = useRouter();
  const [fila, setFila] = useState(filaInicial);
  const [sel, setSel] = useState(null); // a obra aberta na lista
  const [foco, setFoco] = useState(null); // dentro de "Para resolver", só um dos passos
  const [dia, setDia] = useState(null); // com um dia escolhido, a lista vira agenda
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [atribuindo, setAtribuindo] = useState(null); // { id, prestador_id, valor }
  const [pagando, setPagando] = useState(null);
  const [copiado, setCopiado] = useState('');
  const [negociando, setNegociando] = useState(null); // { id, data }
  const [gerando, setGerando] = useState(null); // { id, parcela, avulso, nome, documento, email } // { id, valor, data }

  const pagarDoOrcamento = useMemo(() => {
    const m = {};
    lancamentos.forEach((x) => { if (x.tipo === 'pagar' && x.orcamento_id && x.status !== 'cancelado') m[x.orcamento_id] = x; });
    return m;
  }, [lancamentos]);

  const compsDoOrc = useMemo(() => {
    const m = {};
    comprovantes.forEach((c) => { (m[c.orcamento_id] = m[c.orcamento_id] || []).push(c); });
    return m;
  }, [comprovantes]);

  // Confere o comprovante: usa o mesmo caminho que a tela do orçamento (valor pago acumulado e status).
  async function conferir(c) {
    const rec = lancamentos.find((l) => l.orcamento_id === c.orcamento_id && l.tipo === 'receber' && l.status !== 'cancelado');
    if (!rec) return;
    const jaConferido = (compsDoOrc[c.orcamento_id] || []).filter((x) => x.verificado).reduce((a, x) => a + Number(x.valor || 0), 0);
    const acumulado = Math.min(Number(rec.valor), Math.round((jaConferido + Number(c.valor || 0)) * 100) / 100);
    if (!confirm(`Confirmar que ${fmtBRL(c.valor)} entraram? O recebido deste orçamento ficará em ${fmtBRL(acumulado)}.`)) return;
    setOcupado(c.id); setMsg('');
    try {
      const r = await fetch(`/api/orcamentos/${c.orcamento_id}/comprovantes`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ comprovante_id: c.id, valor_pago: acumulado, pagamento_cliente_status: acumulado >= Number(rec.valor) ? 'pago_total' : 'entrada_paga' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error || 'Não foi possível confirmar.'); }
      else {
        const filha = pagarDoOrcamento[c.orcamento_id];
        if (filha && filha.status === 'previsto' && confirm(`Recebido! Enviar agora para Contas a pagar: ${filha.prestadores?.nome || 'prestador'}, ${fmtBRL(filha.valor)}?`)) {
          await fetch(`/api/lancamentos/${filha.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'aprovar' }) });
        }
        router.refresh();
      }
    } catch (e) { setMsg('Falha de conexão. Tente de novo.'); }
    setOcupado('');
  }

  const cobrDoLanc = useMemo(() => {
    const m = {};
    cobrancas.forEach((c) => { (m[c.lancamento_id] = m[c.lancamento_id] || []).push(c); });
    return m;
  }, [cobrancas]);

  async function gerarCobranca(id, parcela, pagador, provedor = 'asaas') {
    setOcupado(id); setMsg('');
    try {
      const r = await fetch(`/api/lancamentos/${id}/${provedor === 'tikpag' ? 'tikpag' : 'cobranca'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parcela, pagador }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'Não foi possível gerar a cobrança.');
      else { setGerando(null); router.refresh(); }
    } catch (e) { setMsg('Falha de conexão. Tente de novo.'); }
    setOcupado('');
  }
  async function cancelarCobranca(id) {
    if (!confirm('Cancelar a cobrança em aberto?')) return;
    setOcupado(id); setMsg('');
    try {
      const r = await fetch(`/api/lancamentos/${id}/cobranca`, { method: 'DELETE' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'Não foi possível cancelar.');
      else router.refresh();
    } catch (e) { setMsg('Falha de conexão.'); }
    setOcupado('');
  }
  async function ligarAvisos() {
    setOcupado('aviso'); setMsg('');
    try {
      const r = await fetch('/api/asaas/webhook', { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok ? 'Avisos do Asaas ligados. Pode gerar uma cobrança de teste.' : (j.error || 'Não foi possível ligar.'));
    } catch (e) { setMsg('Falha de conexão.'); }
    setOcupado('');
  }
  async function negociar(id, ativo, data) {
    setOcupado(id); setMsg('');
    try {
      const r = await fetch(`/api/lancamentos/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'negociar', ativo, saldo_vencimento: data }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'Não foi possível salvar.'); else { setNegociando(null); router.refresh(); }
    } catch (e) { setMsg('Falha de conexão.'); }
    setOcupado('');
  }
  async function copiar(url) {
    try { await navigator.clipboard.writeText(url); setCopiado(url); setTimeout(() => setCopiado(''), 2000); } catch (e) { window.prompt('Copie o link:', url); }
  }

  const itens = useMemo(() => agruparMovimento(lancamentos, comprovantes, hoje), [lancamentos, comprovantes, hoje]);
  const q = busca.trim().toLowerCase();
  const achados = itens.filter((i) => !q || i.lancs.some((l) => `${l.descricao} ${l.categoria || ''} ${l.clientes?.nome_empresa || ''} ${l.prestadores?.nome || ''}`.toLowerCase().includes(q)));
  const gruposDe = (k) => FILAS[k](achados, hoje).filter(([, linhas]) => linhas.length);
  const grupos = gruposDe(fila).map(([nome, ls]) => [nome, fila === 'resolver' && foco ? ls.filter((x) => passoDe(x.item) === foco) : ls]).filter(([, ls]) => ls.length);
  const caixa = useMemo(() => preverCaixa(lancamentos, saldo, hoje, jaEntrou), [lancamentos, saldo, hoje, jaEntrou]);
  const faltaCusto = semCusto(itens);
  const resolver = FILAS.resolver(itens).flatMap(([, ls]) => ls);
  const nomes = (ls, k) => [...new Set(ls.map((l) => l[k]?.nome_empresa || l[k]?.nome).filter(Boolean))].join(', ');

  function trocarFila(k, passo = null) {
    setFila(k); setFoco(passo); setDia(null); setSel(null);
    window.history.replaceState(null, '', k === 'resolver' ? '/master/financeiro' : `/master/financeiro?f=${k}`); // recarregar ou voltar mantém a lista
  }

  async function acao(id, corpo) {
    setOcupado(id); setMsg('');
    try {
      const r = await fetch(`/api/lancamentos/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'Não foi possível concluir.');
      else {
        setPagando(null); setAtribuindo(null);
        const origem = lancamentos.find((x) => x.id === id);
        const filha = origem && origem.tipo === 'receber' && corpo.acao === 'pagar' ? pagarDoOrcamento[origem.orcamento_id] : null;
        if (filha && filha.status === 'previsto' && confirm(`Recebido! Enviar agora para Contas a pagar: ${filha.prestadores?.nome || 'prestador'}, ${fmtBRL(filha.valor)}?`)) {
          await fetch(`/api/lancamentos/${filha.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'aprovar' }) });
        }
        router.refresh();
      }
    } catch (e) { setMsg('Falha de conexão. Tente de novo.'); }
    setOcupado('');
  }

  const abrirPagamento = (l) => setPagando({ id: l.id, valor: String(saldoAberto(l)).replace('.', ','), data: hoje });

  // A decisão da vez para a obra: o porquê e um botão.
  function decisao(i) {
    const l = i.alvo;
    const c = i.conferir[0];
    if (i.passo === 'conferir') return [`Chegou um comprovante de ${fmtBRL(c.valor)}. Abra, confira na conta e confirme.`, 'Confirmar que o dinheiro entrou', () => conferir(c), c.id];
    if (i.passo === 'liberar') return [i.recs.length ? `O cliente já pagou tudo. Falta liberar ${fmtBRL(saldoAberto(l))}${l.prestadores?.nome ? ` para ${l.prestadores.nome}` : ''}.` : `${fmtBRL(saldoAberto(l))} vence em ${fmtDate(l.vencimento)} e ainda não foi aprovado.`, 'Aprovar para pagar', () => acao(l.id, { acao: 'aprovar' }), l.id];
    if (i.passo === 'pagar') return [`${fmtBRL(saldoAberto(l))} já aprovado${l.prestadores?.nome ? ` para ${l.prestadores.nome}` : ''}. Pague e registre aqui.`, 'Marcar como pago', () => abrirPagamento(l), l.id];
    if (i.passo === 'cobrar') {
      const aberta = (cobrDoLanc[l.id] || []).find((x) => x.status === 'pendente' && x.url);
      const frase = `Faltam ${fmtBRL(saldoAberto(l))}, vencidos em ${fmtDate(l.vencimento)}.`;
      if (aberta) return [`${frase} A cobrança já foi criada: envie o link de novo.`, copiado === aberta.url ? 'Link copiado' : 'Copiar link da cobrança', () => copiar(aberta.url), l.id];
      if (asaasPronto && l.orcamento_id) return [frase, 'Gerar cobrança', () => setGerando({ id: l.id, parcela: Number(l.valor_pago || 0) > 0 ? 'saldo' : negociados.includes(l.orcamento_id) ? 'entrada' : 'total', avulso: false, nome: '', documento: '', email: '' }), l.id];
      return [frase, 'Marcar recebido', () => abrirPagamento(l), l.id];
    }
    return [i.passo === 'concluido' ? 'Tudo pago. Nada pendente aqui.' : i.passo === 'cancelado' ? 'Lançamento cancelado.' : `Nada para fazer agora. O próximo vencimento é ${fmtDate(i.vencimento)}.`];
  }

  function lancamento(l) {
    return (
      <div key={l.id} className="py-3 border-t border-linha">
        <div className="flex items-baseline justify-between gap-3 text-sm text-marinho">
          <span className="min-w-0">{(l.tipo === 'receber' ? l.clientes?.nome_empresa : l.prestadores?.nome) || l.categoria || l.descricao}</span>
          <b className="tabular-nums whitespace-nowrap font-semibold">{fmtBRL(l.valor)}</b>
        </div>
        <div className="text-xs text-marinho/75 mt-0.5">
          {vencido(l, hoje) ? <b className="font-semibold text-erro">Venceu em {fmtDate(l.vencimento)}</b> : l.status === 'pago' ? <>{l.tipo === 'receber' ? 'Recebido' : 'Pago'} em {fmtDate(l.data_pagamento)}</> : <>{STATUS_LANC[l.status]}, vence em {fmtDate(l.vencimento)}</>}
          {Number(l.valor_pago) > 0 && l.status !== 'pago' && <>. Já {l.tipo === 'receber' ? 'recebido' : 'pago'}: {fmtBRL(l.valor_pago)}</>}
          {l.tipo === 'receber' && negociados.includes(l.orcamento_id) && '. Combinado em 50% + 50%'}
        </div>
        {extrato.filter((e) => e.lancamento_id === l.id).map((e) => <p key={e.id} className="text-xs font-semibold text-verde mt-1">✓ {fmtBRL(e.valor)} conferido no extrato do Asaas em {fmtDate(e.data)}</p>)}
                {l.tipo === 'receber' && (compsDoOrc[l.orcamento_id] || []).length > 0 && (
                  <div className="mt-2 space-y-1">
                    {compsDoOrc[l.orcamento_id].map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center gap-2 text-xs py-1.5">
                        <a href={c.url} target="_blank" rel="noreferrer" className="underline text-marinho">Comprovante, {c.tipo_pagamento === 'integral' ? 'integral' : 'entrada 50%'}</a>
                        <span className="text-marinho/75">{fmtBRL(c.valor)}, pago em {fmtDate(c.data_pagamento)}</span>
                        <span className="flex-1" />
                        {c.verificado
                          ? <span className="text-verde font-semibold">✓ Conferido</span>
                          : <><span className="text-amber-700 font-semibold">Aguardando conferência</span>{compsDoOrc[l.orcamento_id].filter((x) => !x.verificado).length > 1 && <Btn onClick={() => conferir(c)} off={ocupado === c.id}>Confirmar este</Btn>}</>}
                      </div>
                    ))}
                  </div>
                )}

        {l.tipo === 'receber' && (cobrDoLanc[l.id] || []).length > 0 && (
          <div className="mt-2 space-y-1">
                    {(cobrDoLanc[l.id] || []).map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center gap-2 text-xs py-1.5">
                        <span className="font-semibold">Cobrança {c.parcela === 'entrada' ? 'entrada 50%' : c.parcela === 'saldo' ? 'saldo' : 'integral'}</span>
                        <span className="text-marinho/75">{fmtBRL(c.valor)}, vence {fmtDate(c.vencimento)}</span>
                        {c.observacao && <span className="basis-full text-xs text-marinho/75 break-all">Ref. do comprovante: {c.observacao}</span>}
                        <span className="flex-1" />
                        {c.status === 'no_caixa' && <span className="text-verde font-semibold">✓ No caixa</span>}
                        {c.status === 'aprovado' && <span className="text-verde font-semibold">Aprovado (aguardando repasse)</span>}
                        {c.status === 'pendente' && (<>
                          <span className="text-amber-700 font-semibold">Cobrança enviada</span>
                          {c.url && <><Btn onClick={() => copiar(c.url)}>{copiado === c.url ? 'Copiado!' : 'Copiar link'}</Btn><a href={c.url} target="_blank" rel="noreferrer" className="underline text-marinho">Abrir</a></>}
                          <Btn suave onClick={() => cancelarCobranca(l.id)} off={ocupado === l.id}>Cancelar</Btn>
                        </>)}
                        {['vencida', 'cancelada', 'estornada'].includes(c.status) && <span className="text-marinho/75">{c.status}</span>}
                      </div>
                    ))}
          </div>
        )}
                {negociando?.id === l.id && (
                  <div className="mt-2 bg-papel rounded p-3 space-y-2 text-xs">
                    <div className="font-semibold">Negociar 50% + 50%</div>
                    <p className="text-marinho/75">O link do orçamento passa a cobrar 50% agora ({fmtBRL(Number(l.valor) / 2)}). Os outros 50% ficam em aberto e aparecem como atrasados se passarem da data abaixo.</p>
                    <label className="block">Saldo (50%) vence em
                      <input type="date" value={negociando.data} onChange={(e) => setNegociando({ ...negociando, data: e.target.value })} className="ml-2 border border-linha-forte rounded px-2 py-1 bg-white" />
                    </label>
                    <div className="flex gap-2"><Btn onClick={() => negociar(l.id, true, negociando.data)} off={ocupado === l.id}>Confirmar negociação</Btn><Btn suave onClick={() => setNegociando(null)}>Cancelar</Btn></div>
                  </div>
                )}

                {gerando?.id === l.id && (
                  <div className="mt-2 bg-papel rounded p-3 space-y-2 text-xs">
                    <div className="font-semibold">Gerar cobrança: {gerando.parcela === 'entrada' ? 'entrada 50%' : gerando.parcela === 'saldo' ? 'saldo' : '100%'}</div>
                    <label className="flex items-center gap-2"><input type="radio" checked={!gerando.avulso} onChange={() => setGerando({ ...gerando, avulso: false })} /> Quem paga é a imobiliária{l.clientes?.nome_empresa ? ` (${l.clientes.nome_empresa})` : ''}</label>
                    <label className="flex items-center gap-2"><input type="radio" checked={gerando.avulso} onChange={() => setGerando({ ...gerando, avulso: true })} /> Quem paga é outra pessoa ou empresa</label>
                    {gerando.avulso && (
                      <div className="grid sm:grid-cols-3 gap-2">
                        <label>Nome<input className={campo + ' mt-1'} value={gerando.nome} onChange={(e) => setGerando({ ...gerando, nome: e.target.value })} /></label>
                        <label>CPF ou CNPJ<input className={campo + ' mt-1'} value={gerando.documento} onChange={(e) => setGerando({ ...gerando, documento: e.target.value })} inputMode="numeric" /></label>
                        <label>E-mail (opcional)<input className={campo + ' mt-1'} value={gerando.email} onChange={(e) => setGerando({ ...gerando, email: e.target.value })} /></label>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Btn onClick={() => gerarCobranca(l.id, gerando.parcela, gerando.avulso ? { nome: gerando.nome, documento: gerando.documento, email: gerando.email } : undefined)} off={ocupado === l.id}>Gerar link (Pix, boleto ou cartão)</Btn>
                      <BotaoTikpag pronto={tikpagPronto} off={ocupado === l.id} onClick={() => gerarCobranca(l.id, gerando.parcela, gerando.avulso ? { nome: gerando.nome, documento: gerando.documento, email: gerando.email } : undefined, 'tikpag')} />
                      <Btn suave onClick={() => setGerando(null)}>Fechar</Btn>
                    </div>
                  </div>
                )}

                {atribuindo?.id === l.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 bg-papel rounded p-3">
                    <label className="text-xs">Prestador
                      <select className={campo + ' mt-1'} value={atribuindo.prestador_id} onChange={(e) => setAtribuindo({ ...atribuindo, prestador_id: e.target.value })}>
                        <option value="">Escolha</option>{prestadores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </select>
                    </label>
                    <label className="text-xs">Valor que ele cobra (R$)<input className={campo + ' mt-1'} value={atribuindo.valor} onChange={(e) => setAtribuindo({ ...atribuindo, valor: e.target.value })} inputMode="decimal" /></label>
                    <Btn onClick={() => acao(l.id, { acao: 'atribuir', prestador_id: atribuindo.prestador_id, valor: atribuindo.valor })} off={ocupado === l.id}>Salvar</Btn>
                    <Btn suave onClick={() => setAtribuindo(null)}>Fechar</Btn>
                  </div>
                )}

                {pagando?.id === l.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 bg-papel rounded p-3">
                    <label className="text-xs">Valor (R$)<input className={campo + ' mt-1'} value={pagando.valor} onChange={(e) => setPagando({ ...pagando, valor: e.target.value })} inputMode="decimal" /></label>
                    <label className="text-xs">Data<input type="date" className={campo + ' mt-1'} value={pagando.data} onChange={(e) => setPagando({ ...pagando, data: e.target.value })} /></label>
                    <Btn onClick={() => acao(l.id, { acao: 'pagar', valor: pagando.valor, data: pagando.data })} off={ocupado === l.id}>Confirmar</Btn>
                    <Btn suave onClick={() => setPagando(null)}>Fechar</Btn>
                  </div>
                )}
        <details className="mt-1">
          <summary className="cursor-pointer text-sm font-medium text-marinho py-2">Outras ações</summary>
          <div className="flex flex-wrap gap-2">
                  {l.tipo === 'pagar' && l.status === 'previsto' && <Btn onClick={() => acao(l.id, { acao: 'aprovar' })} off={ocupado === l.id}>Aprovar para pagar</Btn>}
                  {emAberto(l) && !(l.tipo === 'pagar' && l.status !== 'aprovado') && (
                    <Btn onClick={() => setPagando({ id: l.id, valor: String(saldoAberto(l)).replace('.', ','), data: hoje })} off={ocupado === l.id}>{l.tipo === 'receber' ? 'Marcar recebido' : 'Marcar pago'}</Btn>
                  )}
                  {l.tipo === 'receber' && l.status !== 'cancelado' && (
                    <Btn suave onClick={() => setAtribuindo({ id: l.id, prestador_id: pagarDoOrcamento[l.orcamento_id]?.prestador_id || '', valor: pagarDoOrcamento[l.orcamento_id] ? String(pagarDoOrcamento[l.orcamento_id].valor).replace('.', ',') : '' })}>
                      {pagarDoOrcamento[l.orcamento_id] ? 'Alterar prestador' : 'Atribuir prestador'}
                    </Btn>
                  )}
                  {l.tipo === 'receber' && l.status === 'pago' && pagarDoOrcamento[l.orcamento_id]?.status === 'previsto' && (
                    <Btn onClick={() => acao(pagarDoOrcamento[l.orcamento_id].id, { acao: 'aprovar' })} off={ocupado === pagarDoOrcamento[l.orcamento_id].id}>Enviar para contas a pagar</Btn>
                  )}
                  {emAberto(l) && <Btn suave onClick={() => confirm('Cancelar este lançamento?') && acao(l.id, { acao: 'cancelar' })} off={ocupado === l.id}>Cancelar</Btn>}
                  {!emAberto(l) && <Btn suave onClick={() => acao(l.id, { acao: 'reabrir' })} off={ocupado === l.id}>Reabrir</Btn>}
          </div>
          {l.tipo === 'receber' && asaasPronto && l.orcamento_id && (
            <div className="mt-2">
                    {emAberto(l) && !(cobrDoLanc[l.id] || []).some((c) => c.status === 'pendente') && (
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="text-xs text-marinho/75">Gerar cobrança{ambiente === 'sandbox' ? ' (teste)' : ''}:</span>
                        {negociados.includes(l.orcamento_id) && Number(l.valor_pago || 0) === 0 && <Btn onClick={() => setGerando({ id: l.id, parcela: 'entrada', avulso: false, nome: '', documento: '', email: '' })} off={ocupado === l.id}>Cobrar entrada 50%</Btn>}
                        {Number(l.valor_pago || 0) > 0 && <Btn onClick={() => setGerando({ id: l.id, parcela: 'saldo', avulso: false, nome: '', documento: '', email: '' })} off={ocupado === l.id}>Cobrar saldo</Btn>}
                        {!negociados.includes(l.orcamento_id) && Number(l.valor_pago || 0) === 0 && <Btn onClick={() => setGerando({ id: l.id, parcela: 'total', avulso: false, nome: '', documento: '', email: '' })} off={ocupado === l.id}>Cobrar 100%</Btn>}
                        {Number(l.valor_pago || 0) === 0 && !negociados.includes(l.orcamento_id) && <Btn suave onClick={() => setNegociando({ id: l.id, data: somarDias(hoje, 30) })} off={ocupado === l.id}>Negociar 50% + 50%</Btn>}
                        {Number(l.valor_pago || 0) === 0 && negociados.includes(l.orcamento_id) && <Btn suave onClick={() => negociar(l.id, false)} off={ocupado === l.id}>Voltar para à vista</Btn>}
                      </div>
                    )}
            </div>
          )}
          {l.tipo === 'pagar' && l.status === 'previsto' && l.orcamento_id && <p className="text-xs text-marinho/75 mt-2">Quando o cliente quitar, esta conta aparece sozinha em “Para resolver”. Aqui dá para aprovar antes.</p>}
        </details>
      </div>
    );
  }

  function detalhe(i) {
    const [frase, rotulo, fazer, chave] = decisao(i);
    const lados = [['O cliente paga', i.lancs.filter((l) => l.tipo === 'receber')], ['Você paga', i.lancs.filter((l) => l.tipo === 'pagar')]].filter(([, ls]) => ls.length);
    return (
      <div className="pb-6 pt-1">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pb-5">
          <p className="text-sm text-marinho flex-1 min-w-[240px]">{frase}</p>
          {rotulo && <button type="button" disabled={ocupado === chave} onClick={fazer} className="btn btn-primario">{ocupado === chave ? 'Aguarde…' : rotulo}</button>}
        </div>
        {msg && <p role="alert" className="text-sm font-semibold text-erro pb-4">{msg}</p>}
        <div className="grid md:grid-cols-2 xl:grid-cols-[1fr_1fr_300px] gap-x-10 gap-y-6">
          {lados.map(([nome, ls]) => (
            <section key={nome}>
              <h3 className="text-sm font-semibold text-marinho pb-2">{nome}</h3>
              {ls.map(lancamento)}
            </section>
          ))}
          <div className="md:col-span-2 xl:col-span-1 xl:col-start-3 space-y-5">
            {i.recs.length > 0 && (i.pags.length > 0
              ? <Conta linhas={[{ nome: 'O cliente paga', valor: i.total }, { nome: 'Você paga', valor: -i.totalPagar }]} total={{ nome: 'Sobra da obra', nota: 'antes de comissão e despesas', valor: i.total - i.totalPagar }} />
              : <p className="text-sm text-marinho">Esta obra ainda não tem prestador definido. Use “Outras ações”.</p>)}
            {i.lancs[0].orcamento_id && (
              <div className="flex flex-wrap gap-2">
                <Link href={`/master/orcamentos/${i.lancs[0].orcamento_id}`} className="btn btn-secundario">Abrir orçamento</Link>
                {i.recs.length > 0 && <Link href={`/master/financeiro/notas?orc=${i.lancs[0].orcamento_id}`} className="btn btn-secundario">Emitir nota</Link>}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const obraAberta = sel && itens.find((i) => i.key === sel);

  return (
    <div className="space-y-5">
      <div className="grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-5">
        <CaixaPrevisto caixa={caixa} saldo={saldo} hoje={hoje} onDia={(d) => { setDia(d); setSel(null); }} />
        <section className="painel overflow-hidden flex flex-col" aria-label="Para resolver agora">
          <div className="px-5 pt-5 pb-4"><h2 className="text-sm font-semibold text-marinho">Para resolver agora</h2><p className="text-xs text-marinho/75">Toque para ver as contas na lista</p></div>
          {PASSOS.map(([k, Icone, cor, fundo, frase]) => {
            const ls = resolver.filter((x) => passoDe(x.item) === k), on = !dia && fila === 'resolver' && foco === k;
            return (
              <button key={k} type="button" aria-pressed={on} disabled={!ls.length} onClick={() => trocarFila('resolver', on ? null : k)} className={`flex-1 min-h-[68px] flex items-center gap-3.5 border-t border-linha px-5 py-3 text-left text-marinho enabled:hover:bg-marinho/5 ${on ? 'bg-marinho/5' : ''}`}>
                <span className="w-10 h-10 rounded-[10px] grid place-items-center shrink-0" style={{ background: `var(${ls.length ? fundo : '--t-entra'})`, color: `var(${ls.length ? cor : '--c-verde'})` }}><Icone size={20} aria-hidden="true" /></span>
                <span className="flex-1 min-w-0 text-sm font-semibold">{ls.length ? frase(ls.length) : { cobrar: 'Ninguém para cobrar', conferir: 'Nenhum comprovante parado', pagar: 'Nada para pagar agora' }[k]}</span>
                {ls.length > 0 && <span className="font-semibold tabular-nums whitespace-nowrap">{fmtBRL(ls.reduce((a, x) => a + x.valor, 0))}</span>}
              </button>
            );
          })}
          {extratoPendente > 0 && <Link href="/master/financeiro/conciliacao" className="border-t border-linha px-5 py-3.5 text-sm font-semibold text-marinho underline">{extratoPendente === 1 ? '1 movimento do Asaas espera' : `${extratoPendente} movimentos do Asaas esperam`} você na Conciliação</Link>}
        </section>
      </div>

      <EmAberto itens={itens} lancamentos={lancamentos} hoje={hoje} />

      {faltaCusto.length > 0 && <p className="rounded-xl px-5 py-3.5 text-sm text-marinho" style={{ background: 'var(--t-alerta)' }}><b className="font-semibold">{faltaCusto.length === 1 ? '1 obra a receber está' : `${faltaCusto.length} obras a receber estão`} sem o custo do prestador.</b> O caixa e a sobra aparecem maiores do que são. Abra a obra e use “Atribuir prestador”.</p>}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
        <h2 className="text-base font-semibold text-marinho">Contas</h2>
        <div role="group" aria-label="Ver como" className="painel !rounded-xl flex gap-1 p-1">
          {[['Lista', !dia, () => { setDia(null); setSel(null); }], ['Agenda', !!dia, () => { if (!dia) { setDia(lancamentos.some((l) => vencido(l, hoje)) ? 'atrasados' : hoje); setSel(null); } }]].map(([n, on, ir]) => <button key={n} type="button" aria-pressed={on} onClick={ir} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${on ? 'bg-marinho text-white' : 'text-marinho/75 hover:text-marinho'}`}>{n}</button>)}
        </div>
        <div className="flex flex-1 flex-wrap justify-end gap-3">
          {!dia && <input type="search" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Obra, imobiliária ou prestador" className="flex-1 min-w-[180px] max-w-xs border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho" />}
          <button type="button" aria-expanded={novo} onClick={() => setNovo(!novo)} className="btn btn-secundario">{novo ? 'Fechar' : 'Novo lançamento'}</button>
        </div>
      </div>

      {novo && <NovoLancamento tipoInicial={fila === 'pagar' ? 'pagar' : 'receber'} clientes={clientes} prestadores={prestadores} hoje={hoje} onFeito={() => { setNovo(false); router.refresh(); }} />}

      {dia ? (<>
        <Agenda lancamentos={lancamentos} caixa={caixa} hoje={hoje} dia={dia} setDia={(d) => { setDia(d); setSel(null); }} aberta={sel} abrir={(k) => { setSel(sel === k ? null : k); setMsg(''); }} tituloDe={(l) => itens.find((i) => i.key === (l.orcamento_id || l.id))?.titulo || l.descricao} />
        {obraAberta && <section className="painel px-5 pt-4" aria-label={obraAberta.titulo}><h3 className="text-base font-semibold text-marinho mb-3">{obraAberta.titulo} {obraAberta.numero && <span className="text-sm font-normal text-marinho/75">{obraAberta.numero}</span>}</h3>{detalhe(obraAberta)}</section>}
      </>) : (
        <section className="painel overflow-hidden" aria-label="Lista de contas">
          <div role="group" aria-label="O que mostrar" className="flex gap-1 overflow-x-auto px-3 py-3">
            {ABAS.map(([k, nome]) => (
              <button key={k} type="button" aria-pressed={fila === k} onClick={() => trocarFila(k)} className={`rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${fila === k ? 'bg-marinho text-white' : 'text-marinho/75 hover:text-marinho'}`}>
                {nome} <span className="tabular-nums font-normal">{gruposDe(k).reduce((a, [, ls]) => a + ls.length, 0)}</span>
              </button>
            ))}
          </div>
          {grupos.length === 0 && <p className="border-t border-linha py-14 text-center text-sm text-marinho/75">{q ? `Nada encontrado para “${busca.trim()}”.` : fila === 'resolver' ? 'Tudo em dia. Nada esperando por você.' : 'Nada em aberto aqui.'}</p>}
          {grupos.map(([titulo, linhas]) => (
            <div key={titulo}>
              <div className="flex items-baseline justify-between gap-4 border-y border-linha px-5 py-2.5" style={{ background: 'var(--paper)' }}>
                <h3 className="text-sm font-semibold text-marinho">{titulo} <span className="font-normal text-marinho/75">{linhas.length}</span></h3>
                <span className="text-sm font-semibold tabular-nums text-marinho">{fmtBRL(linhas.reduce((a, x) => a + x.valor, 0))}</span>
              </div>
              <ul>
                {linhas.map(({ item: i, valor, vence }) => {
                  const aberta = sel === i.key;
                  const quem = (fila === 'pagar' || ['liberar', 'pagar'].includes(i.passo)) && nomes(i.pags, 'prestadores') ? nomes(i.pags, 'prestadores') : nomes(i.lancs, 'clientes') || i.lancs[0].categoria;
                  const [sit, cor] = SITUACAO[i.passo];
                  return (
                    <li key={i.key} className="border-b border-linha last:border-0">
                      <button type="button" aria-expanded={aberta} onClick={() => { setSel(aberta ? null : i.key); setMsg(''); }}
                        className={`w-full text-left grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_96px_minmax(0,1fr)_112px_92px] gap-x-4 gap-y-1 items-center px-5 py-3 text-sm text-marinho hover:bg-marinho/5 ${aberta ? 'bg-marinho/5' : ''}`}>
                        <span className="min-w-0"><span className="block font-semibold break-words">{i.titulo}</span>{i.numero && <span className="block text-xs text-marinho/75">{i.numero}</span>}</span>
                        <span className="lg:order-none order-3 min-w-0 text-xs lg:text-sm text-marinho/75 lg:text-marinho truncate">{quem}</span>
                        <span className={`lg:order-none order-4 text-right lg:text-left text-xs lg:text-sm tabular-nums ${vence && vence < hoje && i.passo !== 'concluido' ? 'text-erro font-semibold' : 'text-marinho/75'}`}>{fmtDate(vence)}</span>
                        <span className="lg:order-none order-5 col-span-2 lg:col-span-1 min-w-0 flex items-center gap-2 text-xs lg:text-sm" style={{ color: cor }}><span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'currentColor' }} />{sit}</span>
                        <span className="lg:order-none order-2 text-right tabular-nums font-semibold whitespace-nowrap">{fmtBRL(valor)}</span>
                        <span className="hidden lg:flex items-center justify-end gap-1.5 font-medium">{(fila === 'resolver' && VERBO[i.passo]) || 'Ver'}<ChevronDown size={16} aria-hidden="true" className={aberta ? 'rotate-180' : ''} /></span>
                      </button>
                      {aberta && <div className="px-5 pt-2">{detalhe(i)}</div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {asaasPronto && (
        <details className="mt-10 text-sm">
          <summary className="cursor-pointer text-marinho/75">Conexão com o Asaas ({ambiente === 'producao' ? 'produção' : 'teste'})</summary>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-marinho/75">
            <span>Para a baixa automática, o Asaas precisa avisar o sistema quando alguém pagar.</span>
            <Btn onClick={ligarAvisos} off={ocupado === 'aviso'}>{ocupado === 'aviso' ? 'Ligando…' : 'Ligar avisos do Asaas'}</Btn>
            {msg && <span role="status" className="w-full font-semibold text-marinho">{msg}</span>}
          </div>
        </details>
      )}
    </div>
  );
}

// Tudo que falta receber e pagar, dividido por prazo, e quem mais deve.
const PRAZOS = [['atrasado há mais de 60 dias', [0, 1], '--g-erro', '--g-erro'], ['atrasado até 60 dias', [2, 3], '--g-erro2', '--g-erro2'], ['próximos 7 dias', [4], '--g-entra', '--g-sai'], ['depois', [5, 6], '--g-entra2', '--g-sai2']];
function EmAberto({ itens, lancamentos, hoje }) {
  const prazos = porPrazo(lancamentos, hoje), tot = (k) => prazos.reduce((a, f) => a + f[k], 0);
  const maior = Math.max(tot('entra'), tot('sai'));
  if (!maior) return null;
  const top = maiores(itens, 'receber', hoje, 4).map((x) => ({ ...x, erro: x.vencido > 0, nota: x.vencido <= 0 ? 'Nada vencido' : x.vencido >= x.valor ? 'Tudo vencido' : `${fmtBRL(x.vencido)} vencidos` }));
  return (
    <div className="grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] gap-5">
      <section className="painel p-5 sm:p-6 space-y-7">
        <h2 className="text-sm font-semibold text-marinho">Tudo que está em aberto</h2>
        {[['A receber', 'entra', 2], ['A pagar', 'sai', 3]].map(([nome, k, cor]) => {
          const partes = PRAZOS.map((p) => ({ nome: p[0], cor: p[cor], valor: p[1].reduce((a, n) => a + prazos[n][k], 0) })).filter((x) => x.valor > 0);
          return (
            <div key={k} className="text-sm text-marinho">
              <div className="flex items-baseline justify-between gap-4 mb-2"><span>{nome}</span><b className="text-lg font-semibold tabular-nums">{fmtBRL(tot(k))}</b></div>
              <div aria-hidden="true" className="flex gap-[3px] h-6" style={{ width: `${Math.max(2, tot(k) / maior * 100)}%` }}>{partes.map((x) => <div key={x.nome} className="rounded-[5px] min-w-[4px]" style={{ flex: `${x.valor} 0 0`, background: `var(${x.cor})` }} />)}</div>
              <ul className="flex flex-wrap gap-x-7 gap-y-2 mt-3 text-xs">{partes.length ? partes.map((x) => <li key={x.nome} className="flex items-baseline gap-2"><span className="w-2.5 h-2.5 rounded-[3px] shrink-0 self-center" style={{ background: `var(${x.cor})` }} /><b className="font-semibold tabular-nums">{fmtBRL(x.valor)}</b><span className="text-marinho/75">{x.nome}</span></li>) : <li className="text-marinho/75">Nada em aberto</li>}</ul>
            </div>
          );
        })}
      </section>
      {top.length > 0 && <section className="painel p-5 sm:p-6"><h2 className="text-sm font-semibold text-marinho mb-4">Quem mais deve</h2><Barras cor={ENTRA.cor} itens={top} /></section>}
    </div>
  );
}

function Btn({ children, suave, off, ...p }) {
  return (
    <button disabled={off} {...p} className={`text-xs font-semibold px-3 py-1.5 rounded disabled:opacity-50 ${suave ? 'border border-linha text-marinho bg-white' : 'bg-marinho text-white'}`}>{children}</button>
  );
}

function NovoLancamento({ tipoInicial, clientes, prestadores, hoje, onFeito }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [f, setF] = useState({ descricao: '', valor: '', vencimento: hoje, categoria: '', quem: '', observacao: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const cats = tipo === 'receber' ? CATEGORIAS_RECEBER : CATEGORIAS_PAGAR;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function salvar(e) {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      const r = await fetch('/api/lancamentos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, descricao: f.descricao, valor: f.valor, vencimento: f.vencimento, categoria: f.categoria, observacao: f.observacao, cliente_id: tipo === 'receber' ? f.quem : null, prestador_id: tipo === 'pagar' ? f.quem : null }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErro(j.error || 'Não foi possível salvar.');
      else onFeito();
    } catch (e2) { setErro('Falha de conexão.'); }
    setSalvando(false);
  }

  return (
    <form onSubmit={salvar} className="bg-marinho/5 rounded-lg p-4 sm:p-5 my-4 grid sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2 flex gap-2">
        {[['receber', 'A receber'], ['pagar', 'A pagar']].map(([k, t]) => (
          <button key={k} type="button" aria-pressed={tipo === k} onClick={() => { setTipo(k); setF({ ...f, categoria: '', quem: '' }); }} className={`btn border ${tipo === k ? 'bg-marinho text-white border-marinho' : 'bg-white border-linha text-marinho'}`}>{t}</button>
        ))}
      </div>
      <label className="text-xs sm:col-span-2">Descrição<input className={campo + ' mt-1'} value={f.descricao} onChange={set('descricao')} maxLength={300} required /></label>
      <label className="text-xs">Valor (R$)<input className={campo + ' mt-1'} value={f.valor} onChange={set('valor')} inputMode="decimal" required /></label>
      <label className="text-xs">Vencimento<input type="date" className={campo + ' mt-1'} value={f.vencimento} onChange={set('vencimento')} required /></label>
      <label className="text-xs">Categoria
        <select className={campo + ' mt-1'} value={f.categoria} onChange={set('categoria')}><option value="">Escolha</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="text-xs">{tipo === 'receber' ? 'Cliente (imobiliária)' : 'Prestador'}
        <select className={campo + ' mt-1'} value={f.quem} onChange={set('quem')}>
          <option value="">Escolha</option>
          {(tipo === 'receber' ? clientes.map((c) => [c.id, c.nome_empresa]) : prestadores.map((p) => [p.id, p.nome])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      </label>
      <label className="text-xs sm:col-span-2">Observação<input className={campo + ' mt-1'} value={f.observacao} onChange={set('observacao')} maxLength={500} /></label>
      {erro && <p className="text-sm text-red-700 sm:col-span-2">{erro}</p>}
      <div className="sm:col-span-2"><button disabled={salvando} className="btn btn-primario disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar lançamento'}</button></div>
    </form>
  );
}

// "Pague com o TikPag". O logo é o arquivo public/tikpag-logo.png (se faltar, aparece o nome em texto).
function BotaoTikpag({ pronto, off, onClick }) {
  const [semLogo, setSemLogo] = useState(false);
  return (
    <button type="button" onClick={pronto ? onClick : undefined} disabled={!pronto || off}
      title={pronto ? 'Pagar com cartão pelo TikPag' : 'TikPag: aguardando a documentação do checkout'}
      className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded border border-linha bg-white text-marinho disabled:opacity-60">
      <span>Pague com o</span>
      {semLogo
        ? <span className="font-bold tracking-tight">TikPag</span>
        : <img src="/tikpag-logo.png" alt="TikPag" height="16" style={{ height: 16, width: 'auto' }} onError={() => setSemLogo(true)} />}
      {!pronto && <span className="text-xs font-normal text-marinho/75">(em breve)</span>}
    </button>
  );
}
