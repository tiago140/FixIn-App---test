import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { precificarRv } from '@/lib/rvOrcamentos';

export const runtime = 'nodejs';
export const maxDuration = 300;

// Chamado pela função renova-garantia depois de criar um pré-orçamento RV-ORC. Preenche os valores, gera os dois PDFs e deixa
// "pronto" (sem dúvida) ou "para conferir". Autenticação: x-renova-token = token da integração (renova_integracao).
export async function POST(req) {
  const admin = createAdminClient();
  const { data: integ } = await admin.from('renova_integracao').select('token').eq('id', 1).maybeSingle();
  if (!integ?.token || req.headers.get('x-renova-token') !== integ.token) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  const { rv_id } = await req.json().catch(() => ({}));
  return NextResponse.json(await precificarRv(admin, String(rv_id || '')));
}
