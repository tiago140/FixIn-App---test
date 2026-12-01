import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assinaturaValida, montarRetorno } from '@/lib/renova';

export const runtime = 'nodejs';

// CONSULTA (mesmo caminho da entrada): a Renova pergunta como está o laudo. Assinatura = HMAC do próprio laudo_id em x-renova-assinatura.
// Só devolve os orçamentos depois que o dono liberou (status "enviado"); antes disso informa "em conferência".
export async function GET(req, { params }) {
  const laudo_id = decodeURIComponent(params.laudo_id);
  if (!assinaturaValida(laudo_id, req.headers.get('x-renova-assinatura'))) return NextResponse.json({ error: 'assinatura inválida' }, { status: 401 });
  const admin = createAdminClient();
  const { data: e } = await admin.from('renova_entradas').select('*').eq('laudo_id', laudo_id).maybeSingle();
  if (!e) return NextResponse.json({ error: 'laudo não encontrado' }, { status: 404 });
  if (e.status !== 'enviado') return NextResponse.json({ laudo_id, status: e.status === 'erro' ? 'erro' : 'em_andamento' });
  return NextResponse.json({ status: 'enviado', ...(await montarRetorno(admin, e)) });
}
