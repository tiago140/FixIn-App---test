'use client';

import { useRouter } from 'next/navigation';
import { useState, useMemo, useEffect } from 'react';
import { Search, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { KANBAN_COLS, STATUS_LABEL, fmtBRL, fmtDataHoraSP, diasDesde, calcularTotalComMargem, estaAtrasado } from '@/lib/format';
import { resumoEspeciais } from '@/lib/itensEspeciais';
import { intervalo, inicioSP, fimSP } from '@/lib/periodos';

// Cor de cada etapa: aparece na faixa da coluna e na lateral de cada cartão, para bater o olho.
const COR_ETAPA = {
  pendente: '#8A5A00', em_preparacao: '#6C9BB8', enviado: '#1D5FA8', aprovado: '#17704A',
  em_execucao: '#174C86', finalizado: '#475569', rejeitado: '#B42318',
};

// Texto sem acento e em minúsculas, para a busca não depender de acentuação nem de maiúsculas.
const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Tudo o que a pessoa pode querer procurar num cartão: número, endereço, imobiliária, cliente final, contrato, etapa, tipo.
function textoBusca(o) {
  return norm([
    o.numero, o.endereco, o.clientes?.nome_empresa, o.nome_empresa, o.nome_cliente_final, o.cpf_cliente_final, o.cnpj_cliente_final,
    o.numero_contrato, STATUS_LABEL[o.status || 'pendente'], o.tipo === 'manutencao' ? 'manutencao manut' : 'rescisao',
  ].join(' '));
}

export default function KanbanBoard({ orcamentos, readOnly, basePath, veValores = true, equipe = [] }) {
  const router = useRouter();
  const [itens, setItens] = useState(orcamentos);
  const [dragId, setDragId] = useState(null);
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState('padrao');
  const [filtro, setFiltro] = useState('todos');
  const [verEncerrados, setVerEncerrados] = useState(false);
  const [periodo, setPeriodo] = useState('');
  const [quem, setQuem] = useState('');
  const ehMaster = String(basePath || '').startsWith('/master');

  // Lembra o filtro e a ordem escolhidos neste navegador
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem('fixin_kanban_prefs') || '{}');
      if (p.filtro) setFiltro(p.filtro);
      if (p.ordem) setOrdem(p.ordem);
    } catch (e) {}
  }, []);
  useEffect(() => {
    try { localStorage.setItem('fixin_kanban_prefs', JSON.stringify({ filtro, ordem })); } catch (e) {}
  }, [filtro, ordem]);

  const termos = norm(busca).split(/\s+/).filter(Boolean);
  const indice = useMemo(() => new Map(itens.map((o) => [o.id, textoBusca(o)])), [itens]);
  // todos os termos digitados precisam aparecer (em qualquer ordem) — "vicencia 33" acha "Rua Vicencia ... Apto 33"
  const porBusca = termos.length ? itens.filter((o) => termos.every((t) => (indice.get(o.id) || '').includes(t))) : itens;
  const FILTROS = [
    ['todos', 'Todos', () => true],
    ['acao', 'Precisa de ação', (o) => estaAtrasado(o) || (ehMaster ? ['pendente', 'em_preparacao'].includes(o.status || 'pendente') : o.status === 'enviado')],
    ['aprovados_semana', 'Aprovados esta semana', (o) => o.aprovado_em && diasDesde(o.aprovado_em) <= 7],
    ['aprovados_mes', 'Aprovados no mês', (o) => o.aprovado_em && diasDesde(o.aprovado_em) <= 30],
    ['atrasados', 'Em atraso', (o) => estaAtrasado(o)],
    ['atencao', 'Com item de atenção', (o) => o.orcamento_itens && resumoEspeciais(o.orcamento_itens).total > 0],
    ['seguro', 'Seguro fiança', (o) => !!o.seguro_fianca],
    ['sem_aprovacao_7', 'Enviados há mais de 7 dias', (o) => o.status === 'enviado' && o.criado_em && diasDesde(o.criado_em) > 7],
  ];
  const regra = (FILTROS.find((f) => f[0] === filtro) || FILTROS[0])[2];
  const porFiltro = filtro === 'todos' ? porBusca : porBusca.filter(regra);
  // Equipe: "feito/enviado em" (hoje, ontem, semana, mês) e "quem fez", pelo histórico de ações de cada orçamento.
  const janela = periodo ? (() => { const { de, ate } = intervalo(periodo); return [new Date(inicioSP(de)).getTime(), new Date(fimSP(ate)).getTime()]; })() : null;
  const doPeriodo = (e) => !janela || (new Date(e.t).getTime() >= janela[0] && new Date(e.t).getTime() < janela[1]);
  const visiveis = periodo || quem ? porFiltro.filter((o) => (o._ev || []).some((e) => doPeriodo(e) && (!quem || e.n === quem))) : porFiltro;
  // Finalizados e recusados saem da frente no dia a dia; aparecem ao clicar, ao buscar ou ao usar um filtro.
  const nEncerrados = visiveis.filter((o) => ['finalizado', 'rejeitado'].includes(o.status)).length;
  const mostrarEncerrados = verEncerrados || termos.length > 0 || filtro !== 'todos' || !!periodo || !!quem;

  const totalDe = (o) => (o.total != null ? Number(o.total) : o.orcamento_itens ? calcularTotalComMargem(o.orcamento_itens, o.margem_percentual) : Infinity);
  const qtdItensDe = (o) => (o.orcamento_itens ? o.orcamento_itens.length : Number(o.qtd_itens) || 0);
  const especiaisDe = (o) => (o.orcamento_itens ? resumoEspeciais(o.orcamento_itens).total : 0);
  const tempoAprov = (o) => (o.aprovado_em ? new Date(o.aprovado_em).getTime() : Infinity);
  // Ordem dos cartões dentro de cada etapa. Na etapa "Aprovado" o padrão é quem foi aprovado primeiro, no topo.
  function ordenar(lista, status) {
    const por = ordem === 'padrao' && ['aprovado', 'em_execucao'].includes(status) ? 'aprovacao' : ordem;
    const copia = [...lista];
    if (por === 'aprovacao') copia.sort((a, b) => tempoAprov(a) - tempoAprov(b));
    else if (por === 'aprovacao_recente') copia.sort((a, b) => (tempoAprov(b) === Infinity ? -1 : tempoAprov(a) === Infinity ? 1 : tempoAprov(b) - tempoAprov(a)));
    else if (por === 'menor_valor') copia.sort((a, b) => totalDe(a) - totalDe(b));
    else if (por === 'facil') copia.sort((a, b) => especiaisDe(a) - especiaisDe(b) || qtdItensDe(a) - qtdItensDe(b) || totalDe(a) - totalDe(b));
    return copia;
  }

  async function moverPara(id, novoStatus) {
    setItens((lista) => lista.map((o) => (o.id === id ? { ...o, status: novoStatus } : o)));
    if (readOnly) return;
    await fetch(`/api/orcamentos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: novoStatus }),
    });
    router.refresh();
  }

  return (
    <>
    <div className="mb-3 flex items-center gap-3 flex-wrap">
      <div className="relative flex-1 min-w-[220px] max-w-xl">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-marinho/75" />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Pesquisar por endereço, imobiliária, nº do orçamento, cliente…"
          aria-label="Pesquisar nos orçamentos"
          className="w-full border border-linha rounded-lg bg-white pl-9 pr-9 py-2 text-sm"
        />
        {busca && (
          <button type="button" onClick={() => setBusca('')} aria-label="Limpar pesquisa" className="absolute right-2 top-1/2 -translate-y-1/2 text-marinho/75 p-1">
            <X size={15} />
          </button>
        )}
      </div>
      <div className="basis-full flex gap-2 flex-wrap items-center">
        {FILTROS.filter(([k]) => ['todos', 'acao', 'atrasados'].includes(k)).map(([k, rotulo]) => (
          <button key={k} type="button" onClick={() => setFiltro(k)} className={`text-sm rounded-full px-4 py-1.5 border font-semibold ${filtro === k ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho bg-white'}`}>{rotulo}</button>
        ))}
        <details className="relative">
          <summary className="cursor-pointer select-none text-xs font-semibold text-marinho/75 px-2 py-2 list-none">Mais filtros e ordem ▾</summary>
          <div className="absolute z-30 mt-1 w-[min(92vw,26rem)] rounded-lg border border-linha bg-white p-3 shadow-lg">
            <div className="flex gap-2 flex-wrap mb-3">
              {FILTROS.filter(([k]) => !['todos', 'acao', 'atrasados'].includes(k)).map(([k, rotulo]) => (
                <button key={k} type="button" onClick={() => setFiltro(k)} className={`text-xs rounded-full px-3 py-1 border ${filtro === k ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho bg-white'}`}>{rotulo}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-marinho/75">
        Ordenar cartões
        <select value={ordem} onChange={(e) => setOrdem(e.target.value)} className="border border-linha-forte rounded-lg bg-white px-2 py-2 text-sm text-marinho">
          <option value="padrao">Padrão (aprovados: o mais antigo primeiro)</option>
          <option value="aprovacao">Aprovados há mais tempo primeiro</option>
          <option value="aprovacao_recente">Aprovados mais recentes primeiro</option>
          <option value="facil">Mais fáceis primeiro (menos itens e sem item de atenção)</option>
          <option value="menor_valor">Menor valor primeiro</option>
        </select>
            </label>
          </div>
        </details>
      </div>
      {ehMaster && (
        <div className="basis-full flex gap-2 flex-wrap items-center">
          <span className="text-xs text-marinho/75">Feito/enviado em</span>
          {[['', 'Qualquer data'], ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Esta semana'], ['mes', 'Este mês']].map(([k, r]) => (
            <button key={k} type="button" onClick={() => setPeriodo(k)} className={`text-sm rounded-full px-3.5 py-1 border ${periodo === k ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho/75 bg-white'}`}>{r}</button>
          ))}
          {equipe.length > 0 && <span className="text-xs text-marinho/75 ml-2">Quem fez</span>}
          {equipe.length > 0 && [['', 'Todos'], ...equipe.map((n) => [n, n.split(' ')[0]])].map(([k, r]) => (
            <button key={k || 'todos'} type="button" onClick={() => setQuem(k)} className={`text-sm rounded-full px-3.5 py-1 border ${quem === k ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho/75 bg-white'}`}>{r}</button>
          ))}
        </div>
      )}
      {(termos.length > 0 || filtro !== 'todos' || periodo || quem) && (
        <span className="text-xs text-marinho/75">
          {visiveis.length === 0 ? 'Nenhum orçamento encontrado' : `${visiveis.length} de ${itens.length} orçamento(s)`}
        </span>
      )}
    </div>
    <div className="flex gap-3 overflow-x-auto pb-3 snap-x snap-proximity">
      {KANBAN_COLS.filter((st) => mostrarEncerrados || !['finalizado', 'rejeitado'].includes(st)).map((status) => {
        const doStatus = ordenar(visiveis.filter((o) => (o.status || 'pendente') === status), status);
        return (
          <div
            key={status}
            className="flex-shrink-0 w-[85vw] sm:w-72 snap-start bg-[#F4F5F0] border border-linha rounded-xl max-h-[70vh] flex flex-col overflow-hidden shadow-sm"
            style={{ borderTop: `4px solid ${COR_ETAPA[status] || '#182F50'}` }}
            onDragOver={(e) => !readOnly && e.preventDefault()}
            onDrop={(e) => {
              if (readOnly) return;
              e.preventDefault();
              if (dragId) moverPara(dragId, status);
            }}
          >
            <div className="px-3 py-2.5 text-sm font-semibold flex justify-between items-center bg-white">
              <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_ETAPA[status] || '#182F50' }} />{STATUS_LABEL[status]}</span>
              <span className="text-xs font-semibold rounded-full px-2 py-0.5" style={{ background: `${COR_ETAPA[status] || '#182F50'}1F`, color: COR_ETAPA[status] || '#182F50' }}>{doStatus.length}</span>
            </div>
            <div className="p-2 overflow-y-auto flex-1">
              {doStatus.length === 0 && <div className="text-xs text-marinho/75 p-2">{termos.length ? 'Nada nesta etapa' : 'Vazio'}</div>}
              {doStatus.map((o, posicao) => {
                const idxAtual = KANBAN_COLS.indexOf(status);
                // Dono: calcula pelos itens. Imobiliária: o banco já entrega o total (ou nulo, para o operacional).
                const total = o.total != null ? Number(o.total) : o.orcamento_itens ? calcularTotalComMargem(o.orcamento_itens, o.margem_percentual) : null;
                return (
                  <div
                    key={o.id}
                    draggable={!readOnly}
                    onDragStart={() => setDragId(o.id)}
                    className="bg-white border border-linha rounded-lg p-2.5 mb-2 text-xs cursor-pointer shadow-sm hover:shadow-md hover:-translate-y-px transition"
                    style={{ borderLeft: `4px solid ${estaAtrasado(o) ? '#B42318' : (COR_ETAPA[status] || '#182F50')}` }}
                    onClick={() => router.push(`${basePath}/${o.id}`)}
                  >
                    <span className="block font-mono text-[10px] text-marinho/75">
                      {o.numero} {o.tipo === 'manutencao' ? '· MANUT.' : ''}
                    </span>
                    {o.seguro_fianca && <span className="inline-block mt-0.5 text-[10px] font-bold uppercase tracking-wide bg-marinho text-white rounded px-1.5 py-0.5">Seguro fiança</span>}
                    {o.clientes?.nome_empresa && (
                      basePath.startsWith('/master') && o.cliente_id ? (
                        <button
                          type="button"
                          title="Abrir a imobiliária"
                          onClick={(e) => { e.stopPropagation(); router.push(`/master/clientes/${o.cliente_id}`); }}
                          draggable={false}
                          className="mt-1 mb-0.5 inline-block max-w-full truncate rounded bg-marinho/10 px-1.5 py-0.5 text-left text-[11px] font-bold text-marinho underline decoration-marinho/30 underline-offset-2 hover:bg-marinho hover:text-white"
                        >
                          {o.clientes.nome_empresa}
                        </button>
                      ) : (
                        <span className="mt-1 mb-0.5 inline-block max-w-full truncate rounded bg-marinho/10 px-1.5 py-0.5 text-[11px] font-bold text-marinho">{o.clientes.nome_empresa}</span>
                      )
                    )}
                    <div className="font-semibold mt-0.5">{o.endereco}</div>
                    {veValores && total != null && <div className="font-mono mt-0.5">{fmtBRL(total)}</div>}
                    {ehMaster && o._ev?.length > 0 && (() => {
                      const env = [...o._ev].reverse().find((e) => e.e);
                      return <div className="mt-1 text-[11px] text-marinho/75">👤 Feito por {o._ev[0].n}{env ? ` · enviado por ${env.n} em ${fmtDataHoraSP(env.t)}` : ' · ainda não enviado'}</div>;
                    })()}
                    {['aprovado', 'em_execucao', 'finalizado'].includes(status) && o.aprovado_em && (
                      <div className="mt-1 flex items-start gap-1 text-[11px] text-sucesso">
                        <CheckCircle2 size={13} className="mt-px shrink-0" />
                        <span>
                          {status === 'aprovado' && ordem !== 'aprovacao_recente' && ordem !== 'menor_valor' && ordem !== 'facil' ? <b>{posicao + 1}º aprovado · </b> : null}
                          Aprovado em {fmtDataHoraSP(o.aprovado_em)} (há {diasDesde(o.aprovado_em)} {diasDesde(o.aprovado_em) === 1 ? 'dia' : 'dias'}){o.aprovado_por_nome ? ` por ${o.aprovado_por_nome}` : ''}
                        </span>
                      </div>
                    )}
                    {(() => {
                      const esp = o.orcamento_itens ? resumoEspeciais(o.orcamento_itens) : null;
                      return esp && esp.total > 0 ? (
                        <div className="mt-1 flex items-start gap-1 text-[11px] font-semibold text-alerta" title={esp.categorias.map((c) => `${c.rotulo} (${c.qtd})`).join(' · ')}>
                          <AlertTriangle size={13} className="mt-px shrink-0" />
                          <span>Atenção: {esp.categorias.map((c) => c.rotulo).join(', ')}</span>
                        </div>
                      ) : null;
                    })()}
                    {qtdItensDe(o) > 0 && <div className="mt-0.5 text-[10px] text-marinho/75">{qtdItensDe(o)} {qtdItensDe(o) === 1 ? 'item' : 'itens'}</div>}
                    {estaAtrasado(o) && (
                      <div className="mt-1">
                        <span className="text-[10px] bg-erro/20 text-erro px-1.5 py-0.5 rounded font-semibold">EM ATRASO</span>
                      </div>
                    )}
                    {!readOnly && (
                      <div className="flex justify-between mt-1.5" onClick={(e) => e.stopPropagation()}>
                        {idxAtual > 0 ? (
                          <button
                            className="text-[10px] border border-linha rounded px-1.5 py-0.5"
                            onClick={() => moverPara(o.id, KANBAN_COLS[idxAtual - 1])}
                          >
                            ← {STATUS_LABEL[KANBAN_COLS[idxAtual - 1]]}
                          </button>
                        ) : (
                          <span />
                        )}
                        {idxAtual < KANBAN_COLS.length - 2 ? (
                          <button
                            className="text-[10px] border border-linha rounded px-1.5 py-0.5"
                            onClick={() => moverPara(o.id, KANBAN_COLS[idxAtual + 1])}
                          >
                            {STATUS_LABEL[KANBAN_COLS[idxAtual + 1]]} →
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {!mostrarEncerrados && (
        <button type="button" onClick={() => setVerEncerrados(true)} className="flex-shrink-0 w-44 snap-start self-start rounded border border-dashed border-linha bg-white p-3 text-left text-sm text-marinho/75 hover:border-marinho/40">
          <b className="block text-marinho">Finalizados e recusados</b>
          {nEncerrados} orçamento(s) · mostrar
        </button>
      )}
      {mostrarEncerrados && verEncerrados && filtro === 'todos' && termos.length === 0 && (
        <button type="button" onClick={() => setVerEncerrados(false)} className="flex-shrink-0 w-32 snap-start self-start rounded border border-linha bg-white p-3 text-left text-xs text-marinho/75 hover:border-marinho/40">Esconder finalizados e recusados</button>
      )}
    </div>
    </>
  );
}
