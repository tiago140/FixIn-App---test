'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { X } from 'lucide-react';
import { Destaque, Barra } from '@/components/financeiro/Destaque';
import { fmtBRL, fmtDate } from '@/lib/format';
import { STATUS_LANC, CATEGORIAS_RECEBER, CATEGORIAS_PAGAR, emAberto, saldoAberto, vencido, somarDias } from '@/lib/lancamentos';
import { agruparMovimento, previsao30, FILAS } from '@/lib/movimento';

const PASSOS = {
  conferir: ['Conferir comprovante', 'bg-amber-100 text-amber-800'],
  liberar: ['Liberar pagamento', 'bg-amber-100 text-amber-800'],
  pagar: ['Pagar', 'bg-amber-100 text-amber-800'],
  cobrar: ['Cobrar cliente', 'bg-red-100 text-red-800'],
  aguardar: ['Aguardar', 'bg-marinho/10 text-marinho'],
  concluido: ['Concluído', 'bg-emerald-100 text-emerald-800'],
  cancelado: ['Cancelado', 'bg-marinho/10 text-marinho/75'],
};
const campo = 'border border-linha-forte rounded px-3 py-2 bg-white text-sm w-full';

export default function PainelLancamentos({ lancamentos, clientes, prestadores, comprovantes = [], cobrancas = [], negociados = [], asaasPronto = false, tikpagPronto = false, ambiente = 'sandbox', hoje, filaInicial = 'agir' }) {
  const router = useRouter();
  const [fila, setFila] = useState(filaInicial);
  const [sel, setSel] = useState(null); // obra aberta no detalhe; sem escolha, a primeira da lista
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
        if (filha && filha.status === 'previsto' && confirm(`Recebido! Enviar agora para Contas a pagar: ${filha.prestadores?.nome || 'prestador'} · ${fmtBRL(filha.valor)}?`)) {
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
  const semanas = useMemo(() => previsao30(lancamentos, hoje), [lancamentos, hoje]);
  const entra = semanas.reduce((a, x) => a + x.entra, 0);
  const sai = semanas.reduce((a, x) => a + x.sai, 0);
  const maior = Math.max(1, ...semanas.flatMap((x) => [x.entra, x.sai]));
  const somar = (ls, k) => ls.reduce((a, i) => a + i[k], 0);
  const quemDe = (i) => [...new Set(i.lancs.map((l) => l.clientes?.nome_empresa).filter(Boolean))].join(', ') || i.lancs[0].categoria || '';
  const prestDe = (i) => [...new Set(i.pags.map((l) => l.prestadores?.nome).filter(Boolean))].join(', ');

  const vencidoReceber = lancamentos.filter((l) => l.tipo === 'receber' && vencido(l, hoje)).reduce((a, l) => a + saldoAberto(l), 0);
  const cartoes = [
    ['agir', 'Precisa de você', 'text-alerta', () => 'decisões pendentes'],
    ['atrasadas', 'Atrasadas', 'text-erro', (g) => fmtBRL(somar(g, 'atrasado'))],
    ['receber', 'A receber', 'text-marinho/75', (g) => fmtBRL(somar(g, 'faltaReceber'))],
    ['pagar', 'A pagar', 'text-marinho/75', (g) => fmtBRL(somar(g, 'faltaPagar'))],
    ['concluidas', 'Concluídas', 'text-marinho/75', (g) => fmtBRL(somar(g, 'recebido')) + ' recebidos'],
    ['todas', 'Todas', 'text-marinho/75', () => 'inclui canceladas'],
  ].map(([k, nome, cor, texto]) => { const g = itens.filter(FILAS[k]); return { k, nome, cor, qtd: g.length, texto: texto(g) }; });

  const q = busca.trim().toLowerCase();
  const lista = itens.filter(FILAS[fila]).filter((i) => !q || i.lancs.some((l) => `${l.descricao} ${l.categoria || ''} ${l.clientes?.nome_empresa || ''} ${l.prestadores?.nome || ''}`.toLowerCase().includes(q)));
  const item = itens.find((i) => i.key === sel) || lista[0];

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
        if (filha && filha.status === 'previsto' && confirm(`Recebido! Enviar agora para Contas a pagar: ${filha.prestadores?.nome || 'prestador'} · ${fmtBRL(filha.valor)}?`)) {
          await fetch(`/api/lancamentos/${filha.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'aprovar' }) });
        }
        router.refresh();
      }
    } catch (e) { setMsg('Falha de conexão. Tente de novo.'); }
    setOcupado('');
  }

  const abrirPagamento = (l) => setPagando({ id: l.id, valor: String(saldoAberto(l)).replace('.', ','), data: hoje });

  // A decisão da vez para a obra: frase que explica o porquê + um botão.
  function decisao(i) {
    const l = i.alvo;
    const c = i.conferir[0];
    if (i.passo === 'conferir') return [`Chegou um comprovante de ${fmtBRL(c.valor)}. Confira se o valor caiu na conta.`, 'Confirmar que o dinheiro entrou', () => conferir(c), c.id];
    if (i.passo === 'liberar') return [i.recs.length ? `O cliente já pagou tudo. Falta liberar ${fmtBRL(saldoAberto(l))}${l.prestadores?.nome ? ` para ${l.prestadores.nome}` : ''}.` : `${fmtBRL(saldoAberto(l))} vence em ${fmtDate(l.vencimento)} e ainda não foi aprovado.`, 'Aprovar para pagar', () => acao(l.id, { acao: 'aprovar' }), l.id];
    if (i.passo === 'pagar') return [`${fmtBRL(saldoAberto(l))} aprovado${l.prestadores?.nome ? ` para ${l.prestadores.nome}` : ''}. Pague e registre aqui.`, 'Marcar como pago', () => abrirPagamento(l), l.id];
    if (i.passo === 'cobrar') {
      const aberta = (cobrDoLanc[l.id] || []).find((x) => x.status === 'pendente' && x.url);
      const frase = `Faltam ${fmtBRL(saldoAberto(l))}, vencidos em ${fmtDate(l.vencimento)}.`;
      if (aberta) return [`${frase} A cobrança já foi criada: envie o link de novo.`, copiado === aberta.url ? 'Link copiado' : 'Copiar link da cobrança', () => copiar(aberta.url), l.id];
      if (asaasPronto && l.orcamento_id) return [frase, 'Gerar cobrança', () => setGerando({ id: l.id, parcela: Number(l.valor_pago || 0) > 0 ? 'saldo' : negociados.includes(l.orcamento_id) ? 'entrada' : 'total', avulso: false, nome: '', documento: '', email: '' }), l.id];
      return [frase, 'Marcar recebido', () => abrirPagamento(l), l.id];
    }
    return [i.passo === 'concluido' ? 'Tudo pago. Nada pendente aqui.' : i.passo === 'cancelado' ? 'Lançamento cancelado.' : `Nada para fazer agora. Próximo vencimento em ${fmtDate(i.vencimento)}.`];
  }

  const formularios = (l) => (
    <>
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
                    <div className="font-semibold">Gerar cobrança — {gerando.parcela === 'entrada' ? 'entrada 50%' : gerando.parcela === 'saldo' ? 'saldo' : '100%'}</div>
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
                        <option value="">—</option>{prestadores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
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
    </>
  );

  function detalhe(i) {
    const [frase, rotulo, fazer, chave] = decisao(i);
    return (
      <>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-marinho/75">{[i.numero, quemDe(i)].filter(Boolean).join(' · ')}</div>
            <h2 className="text-lg font-bold text-marinho leading-snug break-words">{i.titulo}</h2>
          </div>
          <button type="button" onClick={() => setSel(null)} aria-label="Fechar detalhe" className="xl:hidden p-2 -mr-2 -mt-1 text-marinho"><X size={22} /></button>
        </div>

        <div className={`rounded-xl p-4 space-y-3 ${PASSOS[i.passo][1].split(' ')[0]}`}>
          <p className="text-sm text-marinho leading-relaxed">{frase}</p>
          {rotulo && <button type="button" disabled={ocupado === chave} onClick={() => { setSel(i.key); fazer(); }} className="btn btn-primario w-full !py-3">{ocupado === chave ? 'Aguarde…' : rotulo}</button>}
        </div>
        {msg && <p role="alert" className="text-sm font-semibold text-erro">{msg}</p>}

        {i.recs.length > 0 && <Barra rotulo="Cliente pagou" valor={i.recebido} total={i.total} cor="var(--c-verde)" />}
        {i.pags.length > 0 && <Barra rotulo={prestDe(i) ? `Pago a ${prestDe(i)}` : 'Já pago'} valor={i.pago} total={i.totalPagar} cor="var(--c-cinza)" />}
        {i.recs.length > 0 && i.pags.length > 0 && (
          <div className="flex items-baseline justify-between gap-3 border-t border-linha pt-3">
            <span className="text-sm text-marinho">Sobra da obra<span className="block text-xs text-marinho/75">antes da comissão e das despesas</span></span>
            <b className={`text-lg tabular-nums whitespace-nowrap ${i.total < i.totalPagar ? 'text-erro' : 'text-sucesso'}`}>{fmtBRL(i.total - i.totalPagar)}</b>
          </div>
        )}
        {i.recs.length > 0 && i.pags.length === 0 && <p className="text-sm text-alerta font-semibold">Sem prestador definido.</p>}

        {i.lancs.map((l) => (
          <div key={l.id} className="border-t border-linha pt-3">
            <div className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <div className="font-semibold text-marinho">{l.tipo === 'receber' ? 'A receber' : 'A pagar'}{l.categoria ? ` · ${l.categoria}` : ''}</div>
                <div className="text-xs text-marinho/75">
                  {vencido(l, hoje) ? <b className="text-erro">Venceu {fmtDate(l.vencimento)}</b> : l.status === 'pago' ? <>{l.tipo === 'receber' ? 'Recebido' : 'Pago'} em {fmtDate(l.data_pagamento)}</> : <>{STATUS_LANC[l.status]} · vence {fmtDate(l.vencimento)}</>}
                  {l.tipo === 'receber' && negociados.includes(l.orcamento_id) && ' · 50% + 50%'}
                </div>
              </div>
              <b className="tabular-nums whitespace-nowrap text-marinho">{fmtBRL(l.valor)}</b>
            </div>
                {l.tipo === 'receber' && (compsDoOrc[l.orcamento_id] || []).length > 0 && (
                  <div className="mt-2 space-y-1">
                    {compsDoOrc[l.orcamento_id].map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center gap-2 text-xs border border-linha rounded px-2 py-1.5">
                        <a href={c.url} target="_blank" rel="noreferrer" className="underline text-marinho">Comprovante — {c.tipo_pagamento === 'integral' ? 'integral' : 'entrada 50%'}</a>
                        <span className="text-marinho/75">{fmtBRL(c.valor)} · pago em {fmtDate(c.data_pagamento)}</span>
                        <span className="flex-1" />
                        {c.verificado
                          ? <span className="text-verde font-semibold">✓ Conferido</span>
                          : <><span className="text-amber-700 font-semibold">Aguardando conferência</span><Btn onClick={() => conferir(c)} off={ocupado === c.id}>Conferir e confirmar</Btn></>}
                      </div>
                    ))}
                  </div>
                )}

            {l.tipo === 'receber' && (cobrDoLanc[l.id] || []).length > 0 && (
              <div className="mt-2 space-y-1">
                    {(cobrDoLanc[l.id] || []).map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center gap-2 text-xs border border-linha rounded px-2 py-1.5">
                        <span className="font-semibold">Cobrança {c.parcela === 'entrada' ? 'entrada 50%' : c.parcela === 'saldo' ? 'saldo' : 'integral'}</span>
                        <span className="text-marinho/75">{fmtBRL(c.valor)} · vence {fmtDate(c.vencimento)}</span>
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
            {formularios(l)}
            <details onClick={() => setSel(i.key)} className="mt-2">
              <summary className="cursor-pointer text-sm font-semibold text-marinho py-1.5">Outras ações</summary>
              <div className="flex flex-wrap gap-2 pt-2">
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
              {l.tipo === 'pagar' && l.status === 'previsto' && l.orcamento_id && <p className="text-xs text-marinho/75 mt-2">Fica liberado sozinho na lista quando o cliente quita. Aqui dá para aprovar antes.</p>}
            </details>
          </div>
        ))}
        {i.lancs[0].orcamento_id && (
          <div className="flex flex-wrap gap-2 border-t border-linha pt-4">
            <Link href={`/master/orcamentos/${i.lancs[0].orcamento_id}`} className="btn btn-secundario flex-1">Abrir orçamento</Link>
            {i.recs.length > 0 && <Link href={`/master/financeiro/notas?orc=${i.lancs[0].orcamento_id}`} className="btn btn-secundario flex-1">Emitir nota</Link>}
          </div>
        )}
      </>
    );
  }

  return (
    <div>
      <Destaque rotulo="Saldo previsto para os próximos 30 dias" valor={entra - sai}
        texto={<>Entram <b>{fmtBRL(entra)}</b> e saem <b>{fmtBRL(sai)}</b>.{vencidoReceber > 0 && <> Do que entra, <b className="text-erro whitespace-nowrap">{fmtBRL(vencidoReceber)}</b> já está atrasado.</>}</>}>
        <div className="grid grid-cols-4 gap-3 sm:gap-5">
          {semanas.map((x) => (
            <div key={x.nome} className="min-w-0">
              <div className="h-20 flex items-end gap-1" role="img" aria-label={`${x.nome}: entram ${fmtBRL(x.entra)}, saem ${fmtBRL(x.sai)}`}>
                <div className="flex-1 rounded-t" style={{ height: `${(x.entra / maior) * 100}%`, background: 'var(--c-verde)' }} />
                <div className="flex-1 rounded-t" style={{ height: `${(x.sai / maior) * 100}%`, background: 'var(--c-cinza)' }} />
              </div>
              <div className="border-t border-linha pt-1.5 text-xs text-marinho/75">{x.nome}</div>
              <div className={`text-xs 2xl:text-sm whitespace-nowrap font-semibold tabular-nums ${x.entra < x.sai ? 'text-erro' : 'text-marinho'}`}>{x.entra || x.sai ? fmtBRL(x.entra - x.sai) : '–'}</div>
            </div>
          ))}
        </div>
        <p className="text-xs text-marinho/75 mt-2">Verde entra, cinza sai. O que já venceu conta nos primeiros 7 dias.</p>
      </Destaque>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 mb-5">
        {cartoes.map((c) => (
          <button key={c.k} type="button" aria-pressed={fila === c.k} onClick={() => { setFila(c.k); setSel(null); }}
            className={`text-left rounded-xl border px-4 py-3 transition-colors ${fila === c.k ? 'border-marinho bg-marinho/5' : 'border-linha bg-white hover:border-marinho'}`}>
            <span className="block text-sm font-semibold text-marinho">{c.nome} <span className={c.cor}>{c.qtd}</span></span>
            <span className="block text-xs text-marinho/75 tabular-nums mt-0.5">{c.texto}</span>
          </button>
        ))}
      </div>

      {novo && <NovoLancamento tipoInicial={fila === 'pagar' ? 'pagar' : 'receber'} clientes={clientes} prestadores={prestadores} hoje={hoje} onFeito={() => { setNovo(false); router.refresh(); }} />}

      <div className="grid xl:grid-cols-[minmax(0,1fr)_350px] gap-5 items-start">
        <section aria-label="Lista" className="card rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 p-3 border-b border-linha">
            <input type="search" aria-label="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por obra, imobiliária ou prestador" className="flex-1 min-w-[200px] border border-linha-forte rounded-lg px-3 py-2.5 bg-white text-sm" />
            <button type="button" onClick={() => setNovo(!novo)} className="btn btn-primario">{novo ? 'Fechar' : 'Novo lançamento'}</button>
          </div>
          {lista.length === 0 ? <p className="p-10 text-center text-sm text-marinho/75">{fila === 'agir' && !q ? 'Tudo em dia. Nada esperando por você.' : 'Nada encontrado aqui.'}</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-marinho/75 border-b border-linha">
                <th className="px-4 py-2.5 font-medium">Obra ou conta</th>
                <th className="px-3 py-2.5 font-medium text-right">Falta receber</th>
                <th className="px-3 py-2.5 font-medium text-right hidden sm:table-cell">Falta pagar</th>
                <th className="px-4 py-2.5 font-medium hidden min-[1400px]:table-cell">Próximo passo</th>
              </tr></thead>
              <tbody>
                {lista.map((i) => {
                  const recAtraso = i.recs.some((l) => vencido(l, hoje));
                  const pagAtraso = i.pags.some((l) => vencido(l, hoje));
                  const etiqueta = <span className={`inline-block rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${PASSOS[i.passo][1]}`}>{PASSOS[i.passo][0]}</span>;
                  return (
                    <tr key={i.key} className={`relative border-b border-linha last:border-0 ${item?.key === i.key ? 'xl:bg-marinho/5' : 'hover:bg-papel'}`}>
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => { setSel(i.key); setMsg(''); }} className="text-left font-semibold text-marinho after:absolute after:inset-0">{i.titulo}</button>
                        <div className="text-xs text-marinho/75">{[i.numero, quemDe(i)].filter(Boolean).join(' · ')}</div>
                        <div className="min-[1400px]:hidden mt-1.5">{etiqueta}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                        <b className="text-marinho">{i.faltaReceber > 0 ? fmtBRL(i.faltaReceber) : '–'}</b>
                        <div className={`text-xs ${recAtraso ? 'text-erro font-semibold' : 'text-marinho/75'}`}>{i.faltaReceber > 0 ? `${recAtraso ? 'venceu' : 'vence'} ${fmtDate(i.recs.filter(emAberto).map((l) => l.vencimento).sort()[0])}` : i.recs.length ? 'recebido' : ''}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap hidden sm:table-cell">
                        <span className="text-marinho">{i.faltaPagar > 0 ? fmtBRL(i.faltaPagar) : '–'}</span>
                        <div className={`text-xs max-w-[140px] truncate ml-auto ${pagAtraso ? 'text-erro font-semibold' : 'text-marinho/75'}`}>{i.pags.length ? (i.faltaPagar > 0 ? (pagAtraso ? 'vencido' : prestDe(i) || 'a pagar') : 'pago') : i.recs.length ? 'sem prestador' : ''}</div>
                      </td>
                      <td className="px-4 py-3 hidden min-[1400px]:table-cell">{etiqueta}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {item && (
          <aside aria-label="Detalhe" className={`${sel ? 'fixed inset-0 z-40 rounded-none' : 'hidden'} xl:block xl:sticky xl:inset-auto xl:top-[4.5rem] xl:z-auto xl:rounded-xl card overflow-y-auto xl:max-h-[calc(100vh-5.5rem)] p-5 space-y-4`}>
            {detalhe(item)}
          </aside>
        )}
      </div>

      {asaasPronto && (
        <details className="mt-6 text-sm">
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
    <form onSubmit={salvar} className="card rounded-xl p-5 mb-5 grid sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2 flex gap-2">
        {[['receber', 'A receber'], ['pagar', 'A pagar']].map(([k, t]) => (
          <button key={k} type="button" aria-pressed={tipo === k} onClick={() => { setTipo(k); setF({ ...f, categoria: '', quem: '' }); }} className={`btn border ${tipo === k ? 'bg-marinho text-white border-marinho' : 'bg-white border-linha text-marinho'}`}>{t}</button>
        ))}
      </div>
      <label className="text-xs sm:col-span-2">Descrição<input className={campo + ' mt-1'} value={f.descricao} onChange={set('descricao')} maxLength={300} required /></label>
      <label className="text-xs">Valor (R$)<input className={campo + ' mt-1'} value={f.valor} onChange={set('valor')} inputMode="decimal" required /></label>
      <label className="text-xs">Vencimento<input type="date" className={campo + ' mt-1'} value={f.vencimento} onChange={set('vencimento')} required /></label>
      <label className="text-xs">Categoria
        <select className={campo + ' mt-1'} value={f.categoria} onChange={set('categoria')}><option value="">—</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label className="text-xs">{tipo === 'receber' ? 'Cliente (imobiliária)' : 'Prestador'}
        <select className={campo + ' mt-1'} value={f.quem} onChange={set('quem')}>
          <option value="">—</option>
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
