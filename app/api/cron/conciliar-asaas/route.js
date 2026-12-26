import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaasConfigurado } from '@/lib/asaas';
import { sincronizar } from '@/lib/conciliacaoAsaas';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// Confere o extrato do Asaas de tempos em tempos, mesmo que o aviso automático dele falhe.
export async function GET(req) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  if (!asaasConfigurado()) return NextResponse.json({ ok: true, motivo: 'asaas não configurado' });
  try { return NextResponse.json({ ok: true, ...(await sincronizar(createAdminClient())) }); } catch (e) { return NextResponse.json({ error: e.message }, { status: 502 }); }
}
