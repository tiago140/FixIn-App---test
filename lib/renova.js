import { logErro } from './logErro.js';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { lerVistoriaDeBuffer } from '@/lib/lerVistoriaPdf';
import { precificarItens } from '@/lib/precificarItens';
import { prepararSeguroFianca } from '@/lib/seguroFianca';
import { gerarPdfOrcamento } from '@/lib/gerarPdfOrcamento';
import { gerarPdfOrcamento2 } from '@/lib/gerarPdfOrcamento2';
import { reescreverTextosItens } from '@/lib/reescreverItensIA';
import { urlArquivo } from '@/lib/arquivos';
import { nomeArquivoPdf, nomeSeguroStorage } from '@/lib/nomeArquivo';
import { calcularTotalComMargem } from '@/lib/format';
import { urlPagamento } from '@/lib/pagamentoOrcamento';

// PORTA ENTRE O PORTAL RENOVA E A FIXIN
//  ENTRADA: a Renova avisa (POST /api/renova/vistoria) que um laudo foi liberado, com o PDF.
//  SAÍDA:   a FixIn devolve os DOIS orçamentos (oficial + Orçamento 2) sempre juntos, para a MESMA origem:
//           POST no callback_url informado na entrada (assinado) e consulta em GET /api/renova/vistoria/<laudo_id>.
// Segurança: os dois sentidos são assinados com HMAC-SHA256 (segredo RENOVA_WEBHOOK_SECRET, igual nos dois lados).

const MAX_PDF = 15 * 1024 * 1024;
export const autoEnvioLigado = () => process.env.RENOVA_AUTO_ENVIO === '1';

export function assinar(corpoTexto, segredo = process.env.RENOVA_WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', String(segredo || '')).update(corpoTexto).digest('hex');
}
export function assinaturaValida(corpoTexto, recebida, segredo = process.env.RENOVA_WEBHOOK_SECRET) {
  if (!segredo || !recebida) return false;
  const a = Buffer.from(assinar(corpoTexto, segredo));
  const b = Buffer.from(String(recebida).replace(/^sha256=/, ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const soDigitos = (v) => String(v || '').replace(/\D/g, '');

export async function acharCliente(admin, { imobiliaria_renova_id, imobiliaria_cnpj, imobiliaria_nome }) {
  if (imobiliaria_renova_id) {
    const { data } = await admin.from('clientes').select('id, nome_empresa').eq('renova_imobiliaria_id', String(imobiliaria_renova_id)).maybeSingle();
    if (data) return data;
  }
  const cnpj = soDigitos(imobiliaria_cnpj);
  if (cnpj.length === 14) {
    const { data } = await admin.from('clientes').select('id, nome_empresa, cnpj');
    const achado = (data || []).find((c) => soDigitos(c.cnpj) === cnpj);
    if (achado) return achado;
  }
  if (imobiliaria_nome) {
    const { data } = await admin.from('clientes').select('id, nome_empresa').ilike('nome_empresa', String(imobiliaria_nome).trim());
    if (data && data.length === 1) return data[0];
  }
  return null;
}

async function baixarPdf(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('o link do PDF precisa ser https');
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`não consegui baixar o PDF (HTTP ${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_PDF) throw new Error('PDF grande demais (máximo 15 MB)');
  return buf;
}

async function salvarPdf(admin, bucketPathId, nome, buf) {
  const caminho = `${bucketPathId}/${nomeSeguroStorage(nome)}`;
  const { error } = await admin.storage.from('orcamentos-pdfs').upload(caminho, buf, { contentType: 'application/pdf', upsert: true, cacheControl: '0' });
  if (error) throw error;
  return urlArquivo('orcamentos-pdfs', caminho);
}

async function auditar(admin, acao, detalhe, alvoId) {
  try { await admin.from('auditoria').insert({ acao, detalhe, alvo_tipo: 'orcamento', alvo_id: alvoId, autor_nome: 'Portal Renova (automático)', autor_role: 'sistema' }); } catch (e) { logErro('lib/renova', e); }
}

// Roda todo o caminho: lê a vistoria -> cria o orçamento -> precifica -> gera os dois PDFs. Nunca lança erro: grava o estado.
export async function processarEntrada(id) {
  const admin = createAdminClient();
  const { data: e } = await admin.from('renova_entradas').select('*').eq('id', id).single();
  if (!e) return { ok: false, erro: 'entrada não encontrada' };
  if (e.orcamento_id && ['pronto', 'para_conferir', 'enviado'].includes(e.status)) return { ok: true, ja: true };
  await admin.from('renova_entradas').update({ status: 'processando', tentativas: (e.tentativas || 0) + 1, erro: null, atualizado_em: new Date().toISOString() }).eq('id', id);
  const motivos = [];
  try {
    const cliente = await acharCliente(admin, e);
    if (!cliente) throw Object.assign(new Error('Imobiliária da Renova não encontrada na FixIn (cadastre o ID da Renova ou o CNPJ no cliente).'), { conferir: true });

    const buffer = await baixarPdf(e.pdf_url);
    const leitura = await lerVistoriaDeBuffer({ buffer, clienteId: cliente.id });
    const lidos = (leitura.itens || []).filter((i) => i && i.servico);
    if (lidos.length === 0) throw Object.assign(new Error('Não encontrei pendências para orçar neste laudo.'), { conferir: true });
    if ((leitura.diagnostico?.naoLidas || []).length > 0) motivos.push(`${leitura.diagnostico.naoLidas.length} trecho(s) do laudo não foram entendidos`);
    const verificar = lidos.filter((i) => i.acao === 'verificar').length;
    if (verificar) motivos.push(`${verificar} item(ns) marcados para verificar`);

    const seguro = e.tipo === 'fianca';
    let itens = lidos.map((i) => ({ id: crypto.randomUUID(), ambiente: i.ambiente || '', servico: i.servico, descricao: i.descricao || '', mo: 0, ma: 0 }));
    if (seguro) itens = prepararSeguroFianca(itens).itens.map((i) => ({ ...i, id: i.id || crypto.randomUUID() }));
    const endereco = e.endereco || leitura.endereco || '';
    if (!endereco) motivos.push('endereço não identificado');

    // margem: a mesma do último orçamento desta imobiliária
    const { data: ult } = await admin.from('orcamentos').select('margem_percentual').eq('cliente_id', cliente.id).order('criado_em', { ascending: false }).limit(1);
    const margem = ult?.[0] ? Number(ult[0].margem_percentual) || 0 : 0;
    if (!ult?.[0]) motivos.push('primeira vez desta imobiliária: margem 0% aplicada');

    const p = await precificarItens(admin, { itens, alvos: itens, soSemPreco: false, seguro, endereco });
    const mapa = new Map(p.todos.map((v) => [String(v.id), v]));
    itens = itens.map((it) => { const v = mapa.get(String(it.id)); return v ? { ...it, mo: v.mo, ma: v.ma, servico: v.servico_sugerido || it.servico } : it; });
    const semValor = itens.filter((it) => (Number(it.mo) || 0) + (Number(it.ma) || 0) === 0).length;
    if (p.intervencao.length) motivos.push(`${p.intervencao.length} eletrodoméstico(s) sem preço de referência`);
    if (semValor) motivos.push(`${semValor} item(ns) ficaram sem valor`);

    const { data: orc, error: eo } = await admin.from('orcamentos').insert({
      cliente_id: cliente.id, endereco: endereco || 'Endereço não identificado', tipo: 'rescisao', validade_dias: 30, forma_pagamento: 'Pix ou Transferência: à vista',
      margem_percentual: margem, vistoria_texto_bruto: leitura.texto || null, seguro_fianca: seguro, status: 'pendente', origem_renova: true,
    }).select('*').single();
    if (eo) throw eo;
    const { error: ei } = await admin.from('orcamento_itens').insert(itens.map((it, i) => ({ orcamento_id: orc.id, ambiente: it.ambiente, servico: it.servico, descricao: it.descricao, mo: Number(it.mo) || 0, ma: Number(it.ma) || 0, ordem: i })));
    if (ei) { await admin.from('orcamentos').delete().eq('id', orc.id); throw ei; }
    if (!orc.pagar_token) await admin.from('orcamentos').update({ pagar_token: crypto.randomUUID() }).eq('id', orc.id);

    await gerarPdfsDoOrcamento(admin, orc.id);
    await auditar(admin, 'Orçamento criado automaticamente (Portal Renova)', `${orc.numero} — laudo ${e.laudo_id}${motivos.length ? ' — para conferir: ' + motivos.join('; ') : ''}`, orc.id);

    const status = motivos.length ? 'para_conferir' : 'pronto';
    await admin.from('renova_entradas').update({ cliente_id: cliente.id, orcamento_id: orc.id, endereco, status, motivo_conferir: motivos, atualizado_em: new Date().toISOString() }).eq('id', id);
    if (status === 'pronto' && autoEnvioLigado()) await liberarEDevolver(id);
    return { ok: true, status };
  } catch (err) {
    const conferir = err?.conferir === true;
    await admin.from('renova_entradas').update({ status: conferir ? 'para_conferir' : 'erro', motivo_conferir: conferir ? [err.message] : null, erro: conferir ? null : String(err?.message || err).slice(0, 500), atualizado_em: new Date().toISOString() }).eq('id', id);
    return { ok: false, erro: err?.message };
  }
}

// (Re)gera o PDF oficial e o Orçamento 2 do orçamento e grava os links.
export async function gerarPdfsDoOrcamento(admin, orcamentoId) {
  const { data: o } = await admin.from('orcamentos').select('*, clientes(nome_empresa, email, pagamento_provedor, tikpag_habilitado)').eq('id', orcamentoId).single();
  const { data: itens } = await admin.from('orcamento_itens').select('*').eq('orcamento_id', orcamentoId).order('ordem');
  const buf1 = await gerarPdfOrcamento(o, o.clientes, itens || []);
  const nome1 = nomeArquivoPdf({ imobiliaria: o.clientes?.nome_empresa, endereco: o.endereco, numero: o.numero });
  const pdf_url = `${await salvarPdf(admin, orcamentoId, nome1, buf1)}?v=${Date.now()}&pg=10`;
  const { itens: itens2 } = await reescreverTextosItens(itens || []);
  const buf2 = await gerarPdfOrcamento2(o, o.origem_renova ? null : o.clientes, itens2);
  const nome2 = nomeArquivoPdf({ imobiliaria: o.clientes?.nome_empresa, endereco: o.endereco, numero: o.numero, sufixo: 'Orcamento 2' });
  const pdf2_url = `${await salvarPdf(admin, orcamentoId, nome2, buf2)}?v=${Date.now()}`;
  await admin.from('orcamentos').update({ pdf_url, pdf2_url, atualizado_em: new Date().toISOString() }).eq('id', orcamentoId);
  return { pdf_url, pdf2_url };
}

export async function montarRetorno(admin, entrada) {
  const { data: o } = await admin.from('orcamentos').select('id, numero, status, margem_percentual, acrescimo, pdf_url, pdf2_url, pagar_token, endereco').eq('id', entrada.orcamento_id).single();
  const { data: itens } = await admin.from('orcamento_itens').select('mo, ma').eq('orcamento_id', entrada.orcamento_id);
  const total = calcularTotalComMargem(itens || [], o.margem_percentual, o.acrescimo);
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://app.fixinreformas.com';
  const abs = (u) => (u && !/^https?:/.test(u) ? site + u : u);
  return {
    evento: 'orcamentos_prontos', laudo_id: entrada.laudo_id, tipo: entrada.tipo, endereco: o.endereco,
    orcamentos: [
      { versao: 1, numero: o.numero, total, pdf_url: abs(o.pdf_url), pagar_url: o.pagar_token ? urlPagamento(o.pagar_token) : null },
      { versao: 2, numero: o.numero, pdf_url: abs(o.pdf2_url) },
    ],
  };
}

// Libera o orçamento (vira "Enviado" para a imobiliária) e devolve os DOIS para a Renova pelo callback da própria entrada.
export async function liberarEDevolver(id) {
  const admin = createAdminClient();
  const { data: e } = await admin.from('renova_entradas').select('*').eq('id', id).single();
  if (!e?.orcamento_id) return { ok: false, erro: 'sem orçamento' };
  await admin.from('orcamentos').update({ status: 'enviado', atualizado_em: new Date().toISOString() }).eq('id', e.orcamento_id).in('status', ['pendente', 'em_preparacao']);
  const corpo = await montarRetorno(admin, e);
  let resp = { ok: true, sem_callback: !e.callback_url };
  if (e.callback_url) {
    const texto = JSON.stringify(corpo);
    try {
      const r = await fetch(e.callback_url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-fixin-assinatura': 'sha256=' + assinar(texto) }, body: texto, signal: AbortSignal.timeout(20000) });
      resp = { ok: r.ok, http: r.status };
    } catch (err) { resp = { ok: false, erro: String(err?.message || err) }; }
  }
  await admin.from('renova_entradas').update({ status: resp.ok || resp.sem_callback ? 'enviado' : 'pronto', enviado_em: resp.ok ? new Date().toISOString() : null, retorno: { corpo, resposta: resp }, erro: resp.ok || resp.sem_callback ? null : `callback falhou: ${resp.http || resp.erro}`, atualizado_em: new Date().toISOString() }).eq('id', id);
  await auditar(admin, 'Devolveu orçamentos à Renova', `laudo ${e.laudo_id}: ${resp.ok ? 'entregue' : resp.sem_callback ? 'sem callback (consulta pela API)' : 'FALHOU'}`, e.orcamento_id);
  return resp;
}
