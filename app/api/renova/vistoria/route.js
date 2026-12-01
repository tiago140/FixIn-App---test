import { NextResponse } from 'next/server';
import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assinaturaValida, processarEntrada } from '@/lib/renova';

export const runtime = 'nodejs';
export const maxDuration = 300;

// ENTRADA DO PORTAL RENOVA: avisa que um laudo foi liberado. Corpo (JSON), assinado em x-renova-assinatura (HMAC-SHA256 do corpo):
// { laudo_id, tipo: 'rescisao'|'fianca', pdf_url (https), callback_url (https), endereco?, imobiliaria: { id, cnpj, nome } }
// Responde 202 na hora; a FixIn processa em segundo plano e devolve os DOIS orçamentos no callback_url.
export async function POST(req) {
  const texto = await req.text();
  if (!assinaturaValida(texto, req.headers.get('x-renova-assinatura'))) return NextResponse.json({ error: 'assinatura inválida' }, { status: 401 });
  let c;
  try { c = JSON.parse(texto); } catch (e) { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }); }
  const laudo_id = String(c.laudo_id || '').trim();
  const https = (u) => { try { return new URL(u).protocol === 'https:'; } catch (e) { return false; } };
  if (!laudo_id) return NextResponse.json({ error: 'laudo_id é obrigatório' }, { status: 400 });
  if (!https(c.pdf_url)) return NextResponse.json({ error: 'pdf_url (https) é obrigatório' }, { status: 400 });
  if (c.callback_url && !https(c.callback_url)) return NextResponse.json({ error: 'callback_url precisa ser https' }, { status: 400 });
  const tipo = c.tipo === 'fianca' ? 'fianca' : 'rescisao';
  const im = c.imobiliaria || {};

  const admin = createAdminClient();
  const { data: ja } = await admin.from('renova_entradas').select('id, status').eq('laudo_id', laudo_id).maybeSingle();
  if (ja && ja.status !== 'erro') return NextResponse.json({ ok: true, repetido: true, id: ja.id, status: ja.status }, { status: 200 });
  const registro = {
    laudo_id, tipo, pdf_url: c.pdf_url, callback_url: c.callback_url || null, endereco: c.endereco || null, nome_arquivo: c.nome_arquivo || null,
    imobiliaria_renova_id: im.id != null ? String(im.id) : null, imobiliaria_cnpj: im.cnpj || null, imobiliaria_nome: im.nome || null,
    status: 'recebido', erro: null, atualizado_em: new Date().toISOString(),
  };
  const { data: e, error } = ja
    ? await admin.from('renova_entradas').update(registro).eq('id', ja.id).select('id').single()
    : await admin.from('renova_entradas').insert(registro).select('id').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  after(() => processarEntrada(e.id));
  return NextResponse.json({ ok: true, id: e.id, status: 'recebido' }, { status: 202 });
}
