import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { precificarItens } from '@/lib/precificarItens';
import { gerarPdfsDoOrcamento, liberarEDevolver } from '@/lib/renova';
import { normalizarItemEntrada } from '@/lib/iaOrcamento';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Chamado pela função renova-garantia logo depois de criar um orçamento da Renova com itens zerados.
// Preenche MO/MA com as regras do dono, gera os dois PDFs (oficial + Orçamento 2) e deixa em "Para conferir" (status continua Pendente:
// só vai para a Renova quando o dono libera na tela Renova). Autenticação: x-renova-token = token da integração (renova_integracao).
export async function POST(req) {
  const admin = createAdminClient();
  const { data: integ } = await admin.from('renova_integracao').select('token').eq('id', 1).maybeSingle();
  if (!integ?.token || req.headers.get('x-renova-token') !== integ.token) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  const { orcamento_id } = await req.json().catch(() => ({}));
  const { data: o } = await admin.from('orcamentos').select('id, numero, endereco, status, cliente_id, seguro_fianca, origem_renova').eq('id', String(orcamento_id || '')).maybeSingle();
  if (!o || !o.origem_renova) return NextResponse.json({ error: 'orçamento não encontrado' }, { status: 404 });
  if (o.status !== 'pendente') return NextResponse.json({ ok: true, ignorado: 'já saiu de pendente' });
  const { data: itensBanco } = await admin.from('orcamento_itens').select('id, ambiente, servico, descricao, mo, ma, ordem').eq('orcamento_id', o.id).order('ordem');
  const zerados = (itensBanco || []).filter((i) => (Number(i.mo) || 0) + (Number(i.ma) || 0) === 0);
  if (!zerados.length) return NextResponse.json({ ok: true, ignorado: 'sem itens para precificar' });

  const motivos = [];
  const itens = (itensBanco || []).map(normalizarItemEntrada);
  const alvos = itens.filter((i) => (Number(i.mo) || 0) + (Number(i.ma) || 0) === 0);
  try {
    const p = await precificarItens(admin, { itens, alvos, soSemPreco: true, seguro: o.seguro_fianca === true, endereco: o.endereco });
    const mapa = new Map(p.todos.map((v) => [String(v.id), v]));
    for (const it of itensBanco) {
      const v = mapa.get(String(it.id));
      if (v) await admin.from('orcamento_itens').update({ mo: v.mo, ma: v.ma, ...(v.servico_sugerido ? { servico: v.servico_sugerido } : {}) }).eq('id', it.id);
    }
    if (p.intervencao.length) motivos.push(`${p.intervencao.length} eletrodoméstico(s) sem preço de referência`);
    const sem = alvos.length - p.todos.length - p.intervencao.length;
    if (sem > 0) motivos.push(`${sem} item(ns) ficaram sem valor`);
  } catch (e) {
    motivos.push('não consegui precificar automaticamente: ' + String(e?.message || e).slice(0, 120));
  }
  try { await gerarPdfsDoOrcamento(admin, o.id); } catch (e) { motivos.push('PDFs não foram gerados: ' + String(e?.message || e).slice(0, 120)); }
  await admin.from('renova_entradas').upsert({
    laudo_id: String(o.origem_renova.ocorrencia_id || o.id), tipo: o.seguro_fianca ? 'fianca' : 'rescisao', endereco: o.endereco, cliente_id: o.cliente_id, orcamento_id: o.id,
    status: motivos.length ? 'para_conferir' : 'pronto', motivo_conferir: motivos, atualizado_em: new Date().toISOString(),
  }, { onConflict: 'laudo_id' });
  // AUTOMÁTICO: sem dúvida nenhuma, já libera (vira "Enviado") e a Renova recebe os dois PDFs na próxima consulta
  let liberado = false;
  if (!motivos.length) {
    const { data: ent } = await admin.from('renova_entradas').select('id').eq('orcamento_id', o.id).maybeSingle();
    if (ent) { const r = await liberarEDevolver(ent.id); liberado = r.ok !== false; }
  }
  try { await admin.from('auditoria').insert({ acao: 'Orçamento Renova precificado automaticamente', detalhe: `${o.numero}: ${zerados.length} item(ns)${motivos.length ? ' — para conferir: ' + motivos.join('; ') : ''}`, alvo_tipo: 'orcamento', alvo_id: o.id, autor_nome: 'Automático', autor_role: 'integracao' }); } catch (e) {}
  return NextResponse.json({ ok: true, liberado, para_conferir: motivos });
}
