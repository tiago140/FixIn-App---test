import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { precificarRv, promoverRv } from '@/lib/rvOrcamentos';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Ações do dono na tela Renova sobre um pré-orçamento RV-ORC: liberar (a Renova passa a ver os dois PDFs), refazer, aprovar na mão, excluir.
export async function POST(req, { params }) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const { acao } = await req.json().catch(() => ({}));
  const admin = createAdminClient();
  const { data: rv } = await admin.from('rv_orcamentos').select('id, status, orcamento_id, pdf_path, pdf2_path').eq('id', params.id).single();
  if (!rv) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });
  if (acao === 'liberar') { await admin.from('rv_orcamentos').update({ status: 'pronto', motivo_conferir: [] }).eq('id', rv.id).in('status', ['para_conferir', 'recebido']); return NextResponse.json({ ok: true }); }
  if (acao === 'refazer') return NextResponse.json(await precificarRv(admin, rv.id));
  if (acao === 'aprovar') { const r = await promoverRv(admin, rv.id, 'Aprovado na FixIn'); return NextResponse.json(r, { status: r.ok ? 200 : 409 }); }
  if (acao === 'excluir') {
    if (rv.orcamento_id) return NextResponse.json({ error: 'já virou orçamento FixIn' }, { status: 409 });
    const c = [rv.pdf_path, rv.pdf2_path].filter(Boolean);
    if (c.length) await admin.storage.from('orcamentos-pdfs').remove(c);
    await admin.from('rv_orcamentos').delete().eq('id', rv.id);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'ação inválida' }, { status: 400 });
}
