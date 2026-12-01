import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { liberarEDevolver, processarEntrada, gerarPdfsDoOrcamento } from '@/lib/renova';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Ações do dono na tela "Renova": liberar (envia os dois orçamentos de volta), reprocessar ou refazer os PDFs depois de editar.
export async function POST(req, { params }) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const { acao } = await req.json().catch(() => ({}));
  const admin = createAdminClient();
  const { data: e } = await admin.from('renova_entradas').select('id, orcamento_id, status').eq('id', params.id).single();
  if (!e) return NextResponse.json({ error: 'entrada não encontrada' }, { status: 404 });
  if (acao === 'liberar') {
    if (!e.orcamento_id) return NextResponse.json({ error: 'ainda não há orçamento' }, { status: 409 });
    await gerarPdfsDoOrcamento(admin, e.orcamento_id); // pega as edições feitas na conferência
    return NextResponse.json(await liberarEDevolver(e.id));
  }
  if (acao === 'reprocessar') {
    await admin.from('renova_entradas').update({ status: 'recebido', orcamento_id: null }).eq('id', e.id);
    return NextResponse.json(await processarEntrada(e.id));
  }
  return NextResponse.json({ error: 'ação inválida' }, { status: 400 });
}
