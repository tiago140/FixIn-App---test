import { logErro } from './logErro.js';
import crypto from 'crypto';
import { precificarItens } from '@/lib/precificarItens';
import { consolidarItens } from '@/lib/consolidarItens';
import { padronizarIguais } from '@/lib/regrasPreco';
import { normalizarItemEntrada } from '@/lib/iaOrcamento';
import { gerarPdfOrcamento } from '@/lib/gerarPdfOrcamento';
import { gerarPdfOrcamento2 } from '@/lib/gerarPdfOrcamento2';
import { reescreverTextosItens } from '@/lib/reescreverItensIA';
import { nomeSeguroStorage } from '@/lib/nomeArquivo';
import { calcularTotalComMargem } from '@/lib/format';
import { gerarPdfsDoOrcamento } from '@/lib/renova';
import { normalizarResponsavel } from '@/lib/areasResponsavel';

// PRÉ-ORÇAMENTOS DA RENOVA (RV-ORC-0000): pedidos que vêm do painel Renova ficam numa área à parte, sem número FixIn,
// sem lançamento no caixa e sem poluir a lista de orçamentos. Duram 15 dias; só o que a Renova APROVA vira orçamento FixIn.
const BUCKET = 'orcamentos-pdfs';

function orcamentoDeMentira(rv) {
  return { id: rv.id, numero: rv.codigo, endereco: rv.endereco, tipo: 'manutencao', validade_dias: 15, margem_percentual: rv.margem_percentual, acrescimo: rv.acrescimo, seguro_fianca: rv.seguro_fianca,
    data_orcamento: new Date().toISOString().slice(0, 10), forma_pagamento: 'Pix ou Transferência: à vista', garantia: null, observacoes: null, prazo_execucao_dias: null, pagar_token: rv.pagar_token, responsavel: rv.responsavel || null };
}

async function salvar(admin, path, buf) {
  const { error } = await admin.storage.from(BUCKET).upload(path, buf, { contentType: 'application/pdf', upsert: true, cacheControl: '0' });
  if (error) throw error;
  return path;
}

export async function gerarPdfsRv(admin, rvId) {
  const { data: rv } = await admin.from('rv_orcamentos').select('*, clientes(nome_empresa, email, pagamento_provedor, tikpag_habilitado)').eq('id', rvId).single();
  const itens = (rv.itens || []).map((i, k) => ({ ...i, id: i.id || String(k), ordem: k }));
  const base = nomeSeguroStorage(`${rv.codigo}`);
  const pdf_path = await salvar(admin, `rv/${rv.id}/${base}.pdf`, await gerarPdfOrcamento(orcamentoDeMentira(rv), rv.clientes, itens));
  const { itens: itens2 } = await reescreverTextosItens(itens);
  const pdf2_path = await salvar(admin, `rv/${rv.id}/${base}-Orcamento-2.pdf`, await gerarPdfOrcamento2(orcamentoDeMentira(rv), null, itens2));
  await admin.from('rv_orcamentos').update({ pdf_path, pdf2_path, atualizado_em: new Date().toISOString() }).eq('id', rvId);
}

// Preenche os valores (regras do dono), gera os dois PDFs e libera sozinho se não houver dúvida.
export async function precificarRv(admin, rvId) {
  const { data: rv } = await admin.from('rv_orcamentos').select('*').eq('id', rvId).maybeSingle();
  if (!rv) return { ok: false, erro: 'não encontrado' };
  if (['aprovado', 'expirado'].includes(rv.status)) return { ok: true, ignorado: rv.status };
  const motivos = [];
  let itens = (rv.itens || []).map((i, k) => ({ ...normalizarItemEntrada({ ...i, id: i.id || crypto.randomUUID() }), responsavel: normalizarResponsavel(i.responsavel) || undefined, ordem: k }));
  // junta o que se faz junto (faxina geral, fechadura+porta, furos+pintura) antes de precificar
  try { itens = consolidarItens(itens, { endereco: rv.endereco, instrucao: rv.descricao_solicitacao, tipoImovel: rv.tipo_imovel, padrao: rv.padrao, faxina: rv.responsavel !== 'locador' }).itens; } catch (e) { /* segue com os itens como vieram */ }
  const alvos = itens.filter((i) => (Number(i.mo) || 0) + (Number(i.ma) || 0) === 0);
  try {
    if (alvos.length) {
      const p = await precificarItens(admin, { itens, alvos, soSemPreco: true, seguro: rv.seguro_fianca === true, endereco: rv.endereco });
      const mapa = new Map(p.todos.map((v) => [String(v.id), v]));
      itens = itens.map((it) => { const v = mapa.get(String(it.id)); return v ? { ...it, mo: v.mo, ma: v.ma, servico: v.servico_sugerido || it.servico } : it; });
      if (p.intervencao.length) motivos.push(`${p.intervencao.length} eletrodoméstico(s) sem preço de referência`);
    }
  } catch (e) { motivos.push('não consegui precificar automaticamente: ' + String(e?.message || e).slice(0, 120)); }
  // itens iguais com o mesmo valor, na lista inteira
  try { const pd = padronizarIguais(itens, itens); const m = new Map(pd.valores.map((v) => [String(v.id), v])); itens = itens.map((i) => (m.get(String(i.id))?.padronizado ? { ...i, mo: m.get(String(i.id)).mo, ma: m.get(String(i.id)).ma } : i)); } catch (e) { /* mantém */ }
  const sem = itens.filter((i) => (Number(i.mo) || 0) + (Number(i.ma) || 0) === 0).length;
  if (sem) motivos.push(`${sem} item(ns) ficaram sem valor`);
  await admin.from('rv_orcamentos').update({ itens: itens.map(({ id, ambiente, servico, descricao, mo, ma, responsavel }) => ({ id, ambiente, servico, descricao, mo, ma, ...(responsavel ? { responsavel } : {}) })), atualizado_em: new Date().toISOString() }).eq('id', rvId);
  try { await gerarPdfsRv(admin, rvId); } catch (e) { motivos.push('PDFs não foram gerados: ' + String(e?.message || e).slice(0, 120)); }
  // sem nenhuma dúvida: já fica "pronto" (a Renova enxerga valor e PDFs); com dúvida: espera o dono na tela Renova
  await admin.from('rv_orcamentos').update({ status: motivos.length ? 'para_conferir' : 'pronto', motivo_conferir: motivos }).eq('id', rvId);
  return { ok: true, status: motivos.length ? 'para_conferir' : 'pronto', motivos };
}

// A Renova aprovou: vira orçamento FixIn de verdade (entra no fluxo: lançamento a receber, PDFs com link de pagamento, etc.).
export async function promoverRv(admin, rvId, quem = 'Painel Renova') {
  const { data: rv } = await admin.from('rv_orcamentos').select('*').eq('id', rvId).maybeSingle();
  if (!rv) return { ok: false, erro: 'pré-orçamento não encontrado' };
  if (rv.orcamento_id) return { ok: true, ja: true, orcamento_id: rv.orcamento_id };
  if (rv.status === 'expirado') return { ok: false, erro: 'este pré-orçamento expirou (15 dias). Peça outro pelo painel.' };
  if (!(rv.itens || []).length || (rv.itens || []).some((i) => (Number(i.mo) || 0) + (Number(i.ma) || 0) === 0)) return { ok: false, erro: 'ainda tem item sem valor: confira na FixIn antes de aprovar' };
  const { data: o, error } = await admin.from('orcamentos').insert({
    cliente_id: rv.cliente_id, tipo: 'manutencao', status: 'enviado', endereco: rv.endereco, descricao_solicitacao: rv.descricao_solicitacao, solicitado_por: rv.solicitado_por,
    margem_percentual: rv.margem_percentual, acrescimo: rv.acrescimo, seguro_fianca: rv.seguro_fianca, forma_pagamento: 'Pix ou Transferência: à vista', validade_dias: 30, pagar_token: rv.pagar_token,
    origem_renova: { ocorrencia_id: rv.ocorrencia_id, tipo: rv.tipo, portal: 'gestao-renova', rv_codigo: rv.codigo, em: new Date().toISOString() },
  }).select('*').single();
  if (error) return { ok: false, erro: error.message };
  const { error: ei } = await admin.from('orcamento_itens').insert(rv.itens.map((it, k) => ({ orcamento_id: o.id, ambiente: it.ambiente, servico: it.servico, descricao: it.descricao || '', mo: Number(it.mo) || 0, ma: Number(it.ma) || 0, responsavel: normalizarResponsavel(it.responsavel), ordem: k })));
  if (ei) { await admin.from('orcamentos').delete().eq('id', o.id); return { ok: false, erro: ei.message }; }
  if (!o.pagar_token) await admin.from('orcamentos').update({ pagar_token: crypto.randomUUID() }).eq('id', o.id);
  await gerarPdfsDoOrcamento(admin, o.id);
  // aprovar dispara o lançamento a receber (gatilho do banco)
  await admin.from('orcamentos').update({ status: 'aprovado', aprovado_em: new Date().toISOString(), aprovado_por_nome: quem, atualizado_em: new Date().toISOString() }).eq('id', o.id);
  // o pré-orçamento deixa de ocupar espaço: sem itens e sem PDFs, só o vínculo
  const apagar = [rv.pdf_path, rv.pdf2_path].filter(Boolean);
  if (apagar.length) await admin.storage.from(BUCKET).remove(apagar);
  await admin.from('rv_orcamentos').update({ status: 'aprovado', orcamento_id: o.id, itens: [], pdf_path: null, pdf2_path: null, atualizado_em: new Date().toISOString() }).eq('id', rvId);
  try { await admin.from('auditoria').insert({ acao: 'Pré-orçamento Renova aprovado', detalhe: `${rv.codigo} virou ${o.numero}`, alvo_tipo: 'orcamento', alvo_id: o.id, autor_nome: quem, autor_role: 'integracao' }); } catch (e) { logErro('lib/rvOrcamentos', e); }
  return { ok: true, orcamento_id: o.id, numero: o.numero };
}

// Apaga o que passou de 15 dias sem aprovação (e os PDFs).
export async function purgarRvExpirados(admin) {
  const { data } = await admin.from('rv_orcamentos').select('id, pdf_path, pdf2_path').is('orcamento_id', null).lt('expira_em', new Date().toISOString()).limit(200);
  const caminhos = (data || []).flatMap((r) => [r.pdf_path, r.pdf2_path]).filter(Boolean);
  if (caminhos.length) await admin.storage.from(BUCKET).remove(caminhos);
  const ids = (data || []).map((r) => r.id);
  if (ids.length) await admin.from('rv_orcamentos').delete().in('id', ids);
  return ids.length;
}

export const totalRv = (rv) => calcularTotalComMargem(rv.itens || [], rv.margem_percentual, rv.acrescimo);
