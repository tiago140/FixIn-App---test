import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaasConfigurado } from '@/lib/asaas';
import { sincronizar, conciliar } from '@/lib/conciliacaoAsaas';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const erro = (m, s = 400) => NextResponse.json({ error: m }, { status: s });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Conciliação do Asaas: sincronizar | confirmar (as que já têm cobrança certa) | ligar (escolha do dono) | ignorar. Só o DONO.
export async function POST(req) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master' || !profile.dono) return erro('sem permissão', 403);
  const b = await req.json().catch(() => ({}));
  if (b.acao === 'sincronizar' && !asaasConfigurado()) return erro('A chave do Asaas só existe na produção. Aqui não dá para buscar o extrato.', 409);
  const admin = createAdminClient();
  try {
    if (b.acao === 'sincronizar') return NextResponse.json({ ok: true, ...(await sincronizar(admin)) });

    if (b.acao === 'confirmar') {
      const { data, error } = await admin.from('asaas_extrato').select('id, lancamento_id').eq('situacao', 'confirmar').not('lancamento_id', 'is', null).order('data');
      if (error) return erro(error.message);
      let baixas = 0; const falhas = [];
      for (const m of data) {
        try { await conciliar(admin, m.id, m.lancamento_id, true, profile.nome_completo); baixas += 1; }
        catch (e) { falhas.push(m.id); await admin.from('asaas_extrato').update({ situacao: 'conferir', motivo: String(e.message).slice(0, 200) }).eq('id', m.id).eq('situacao', 'confirmar'); }
      }
      return NextResponse.json({ ok: true, baixas, falhas: falhas.length });
    }

    const id = String(b.id || '');
    if (!id) return erro('Movimento inválido.');
    if (b.acao === 'ligar') {
      if (!UUID.test(String(b.lancamento_id || ''))) return erro('Escolha a conta.');
      return NextResponse.json({ ok: true, resultado: await conciliar(admin, id, b.lancamento_id, b.somar === true, profile.nome_completo) });
    }
    if (b.acao === 'ignorar') {
      const { error } = await admin.from('asaas_extrato').update({ situacao: 'neutro', motivo: 'Marcado como fora das obras.', resolvido_por: profile.nome_completo, resolvido_em: new Date().toISOString() }).eq('id', id).in('situacao', ['conferir', 'confirmar']);
      return error ? erro(error.message) : NextResponse.json({ ok: true });
    }
    return erro('Ação inválida.');
  } catch (e) {
    return erro(e.message || 'Não foi possível concluir.');
  }
}
