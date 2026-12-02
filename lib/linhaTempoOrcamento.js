// Linha do tempo de um orçamento: cada marco (criado, enviado, aprovado/recusado, obra iniciada, concluída),
// quem fez, quantos dias ficou em cada etapa, o progresso e a previsão de entrega. Só leitura, sem dependência de servidor.
import { STATUS_LABEL } from '@/lib/format';

const TZ = 'America/Sao_Paulo';
const diaSP = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }); // AAAA-MM-DD
const diaUTC = (s) => { const [a, m, d] = s.split('-').map(Number); return Date.UTC(a, m - 1, d); };
// dias de calendário entre dois instantes (no fuso de São Paulo)
export const diasEntre = (a, b) => Math.max(0, Math.round((diaUTC(diaSP(b)) - diaUTC(diaSP(a))) / 86400000));
const somarDias = (iso, n) => { const t = new Date(diaUTC(diaSP(iso)) + n * 86400000); return t.toISOString().slice(0, 10); };

const nomeDoStatus = (rotulo) => Object.keys(STATUS_LABEL).find((k) => STATUS_LABEL[k] === rotulo);

// Quem aprovou ou recusou: primeiro o registro do cliente (auditoria), depois a mudança feita pela FixIn, depois o campo do orçamento.
export function decisaoDoOrcamento(o, auditoria = []) {
  const rows = (auditoria || []).filter((a) => a.alvo_id === o.id).sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
  for (const a of rows) {
    if (a.acao === 'Aprovou o orçamento') return { decisao: 'aprovado', quem: a.autor_nome, quando: a.criado_em, papel: a.autor_role === 'master' ? 'FixIn' : 'Imobiliária' };
    if (a.acao === 'Recusou o orçamento') return { decisao: 'rejeitado', quem: a.autor_nome, quando: a.criado_em, papel: a.autor_role === 'master' ? 'FixIn' : 'Imobiliária' };
  }
  for (const a of rows) {
    if (a.acao !== 'Mudou status') continue;
    const destino = nomeDoStatus(String(a.detalhe || '').split('→').pop().trim());
    if (destino === 'aprovado' || destino === 'rejeitado') return { decisao: destino, quem: a.autor_nome, quando: a.criado_em, papel: a.autor_role === 'master' ? 'FixIn' : 'Imobiliária' };
  }
  if (o.aprovado_em) return { decisao: 'aprovado', quem: (o.aprovado_por_nome || '').replace(/\s*\(FixIn\)\s*$/, '') || null, quando: o.aprovado_em, papel: /\(FixIn\)|Painel Renova/.test(o.aprovado_por_nome || '') ? 'FixIn' : null };
  return null;
}

// entrada: { orcamento, auditoria, ordens, acomp, eventosEtapa, lancamento }
export function montarLinhaDoTempo({ orcamento: o, auditoria = [], ordens = [], acomp = null, eventosEtapa = [], lancamento = null }, agora = new Date()) {
  const aud = auditoria.filter((a) => a.alvo_id === o.id);
  const marcos = [];
  const add = (id, rotulo, quando, quem = null, extra = {}) => { if (quando) marcos.push({ id, rotulo, quando: new Date(quando).toISOString(), quem, ...extra }); };

  add('criado', 'Orçamento criado', o.criado_em, o.solicitado_por || null);
  const env = aud.filter((a) => /^Enviou orçamento/.test(a.acao)).sort((a, b) => (a.criado_em > b.criado_em ? 1 : -1))[0];
  add('enviado', 'Enviado à imobiliária', env?.criado_em, env?.autor_nome);

  const dec = decisaoDoOrcamento(o, auditoria);
  if (dec) add(dec.decisao, dec.decisao === 'aprovado' ? 'Aprovado' : 'Recusado', dec.quando, dec.quem, { papel: dec.papel });

  const os = (ordens || []).slice().sort((a, b) => (a.criado_em > b.criado_em ? 1 : -1));
  const iniciosOS = os.map((x) => x.iniciada_em).filter(Boolean).sort();
  const inicio = iniciosOS[0] || acomp?.iniciado_em || (o.data_inicio ? `${o.data_inicio}T12:00:00-03:00` : null);
  const fimOS = os.length && os.every((x) => x.concluido_em) ? os.map((x) => x.concluido_em).sort().pop() : null;
  const fim = fimOS || acomp?.concluido_em || (o.status === 'finalizado' ? (aud.filter((a) => a.acao === 'Mudou status' && /→ Finalizado$/.test(a.detalhe || '')).sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1))[0]?.criado_em || null) : null);

  if (os[0]) add('os', 'Ordem de serviço criada', os[0].criado_em, null);
  add('iniciada', 'Obra iniciada', inicio, null);
  // etapas intermediárias registradas no acompanhamento (aguardando material, em execução...)
  const vistas = new Set(['aprovado', 'iniciada', 'concluida']);
  for (const e of (eventosEtapa || []).slice().sort((a, b) => (a.criado_em > b.criado_em ? 1 : -1))) {
    if (vistas.has(e.etapa)) continue;
    add(`etapa_${e.etapa}_${e.criado_em}`, e.etapa === 'em_execucao' ? 'Em execução' : e.etapa === 'aguardando_material' ? 'Aguardando material' : e.etapa, e.criado_em, e.autor_nome || null);
  }
  add('concluida', 'Concluída', fim, null);
  if (lancamento?.status === 'pago' && lancamento.data_pagamento) add('pago', 'Pagamento do cliente confirmado', `${String(lancamento.data_pagamento).slice(0, 10)}T12:00:00-03:00`, null);

  marcos.sort((a, b) => (a.quando < b.quando ? -1 : 1));
  const encerrado = marcos.some((m) => ['concluida', 'recusado', 'rejeitado'].includes(m.id)) || ['finalizado', 'rejeitado'].includes(o.status);
  // dias em cada etapa = do marco até o próximo; o último conta até hoje, se o orçamento ainda está aberto
  marcos.forEach((m, i) => {
    const prox = marcos[i + 1];
    if (prox) m.dias = diasEntre(m.quando, prox.quando);
    else if (!encerrado) { m.dias = diasEntre(m.quando, agora); m.emAndamento = true; }
    else m.dias = null;
  });

  // progresso
  let percentual = acomp?.percentual ?? null;
  if (o.status === 'finalizado' || fim) percentual = 100;
  else if (percentual == null) percentual = dec?.decisao === 'aprovado' ? 0 : null;

  // previsão de entrega: prazo da OS, senão início + prazo do orçamento; sem início, mostra "se começar hoje"
  const prazoOS = os.map((x) => x.prazo_em).filter(Boolean).sort().pop() || null;
  let previsao = null, previsaoBase = null;
  if (prazoOS) { previsao = String(prazoOS).slice(0, 10); previsaoBase = 'prazo da ordem de serviço'; }
  else if (o.prazo_execucao_dias) {
    if (inicio) { previsao = somarDias(inicio, Number(o.prazo_execucao_dias)); previsaoBase = `início + ${o.prazo_execucao_dias} dias`; }
    else if (dec?.decisao === 'aprovado') { previsao = somarDias(agora.toISOString(), Number(o.prazo_execucao_dias)); previsaoBase = `se a obra começar hoje (+${o.prazo_execucao_dias} dias)`; }
  }
  const hoje = diaSP(agora);
  const atrasoDias = previsao && !fim && previsao < hoje && !previsaoBase?.startsWith('se a obra') ? diasEntre(`${previsao}T12:00:00-03:00`, agora) : 0;
  const totalDias = marcos.length ? diasEntre(marcos[0].quando, fim || agora) : 0;

  return { marcos, percentual, previsao, previsaoBase, atrasoDias, totalDias, encerrado, decisao: dec };
}
