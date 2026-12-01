import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { promoverRv } from '@/lib/rvOrcamentos';
import { gerarPdfsDoOrcamento } from '@/lib/renova';

export const runtime = 'nodejs';
export const maxDuration = 300;

// O botão "Aprovado" do painel Renova chama aqui (via renova-garantia, acao "aprovar"): o RV-ORC vira orçamento FixIn definitivo.
export async function POST(req) {
  const admin = createAdminClient();
  const { data: integ } = await admin.from('renova_integracao').select('token').eq('id', 1).maybeSingle();
  if (!integ?.token || req.headers.get('x-renova-token') !== integ.token) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  const { rv_id } = await req.json().catch(() => ({}));
  const r = await promoverRv(admin, String(rv_id || ''));
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
