import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { purgarRvExpirados } from '@/lib/rvOrcamentos';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Todo dia: apaga os pré-orçamentos RV-ORC com mais de 15 dias que não foram aprovados.
export async function GET(req) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  return NextResponse.json({ ok: true, apagados: await purgarRvExpirados(createAdminClient()) });
}
