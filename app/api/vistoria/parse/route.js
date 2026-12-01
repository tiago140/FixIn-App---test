import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { lerVistoriaDeBuffer } from '@/lib/lerVistoriaPdf';
import { resumoLeituraVistoria } from '@/lib/parseVistoria';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req) {
  const { user, profile } = await getProfile();
  if (!user || (profile?.role !== 'master' && profile?.role !== 'imobiliaria')) {
    return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get('arquivo');
  if (!file) {
    return NextResponse.json({ error: 'nenhum arquivo enviado' }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  let r;
  try {
    r = await lerVistoriaDeBuffer({ buffer, clienteId: String(formData.get('cliente_id') || profile.cliente_id || '') || null, modo: String(formData.get('modo') || '') });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
  const { itens, endereco, lidos, porAcao, texto, avisoIA, leituraIA } = r;
  const admin = createAdminClient();
  const clienteId = String(formData.get('cliente_id') || profile.cliente_id || '') || null;

  // histórico de TODA importação (base para ajustar as regras); não impede a leitura se a tabela ainda não existir
  let importacao_id = null;
  try {
    const d = lidos.diagnostico || {};
    const { data: imp } = await admin.from('vistoria_importacoes').insert({
      cliente_id: clienteId, arquivo_nome: String(file.name || '').slice(0, 200), formato: d.formato || null,
      total_itens: lidos.length, total_a_conferir: (d.naoLidas || []).length, total_alteracoes: (d.alteracoes || []).length,
      por_acao: porAcao || {}, alteracoes_aprovacao: d.alteracoes || [], a_conferir: d.naoLidas || [], criado_por: user.id,
    }).select('id').single();
    importacao_id = imp?.id || null;
  } catch (e) { /* sem histórico, segue */ }

  return NextResponse.json({
    importacao_id,
    itens,
    endereco,
    resumo: resumoLeituraVistoria(lidos) + (lidos.diagnostico?.origem === 'ia' ? '\nℹ Formato não conhecido: li pelo conteúdo, não pelo layout. Revise antes de enviar.' : '') + (avisoIA && !leituraIA && !lidos.length ? '\n' + avisoIA : ''),
    diagnostico: lidos.diagnostico,
    texto_bruto: texto,
    total_itens_encontrados: lidos.length,
  });
}

