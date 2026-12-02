import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { criarPasse, PORTAL_RENOVA, paginaErro } from '@/lib/ssoRenova';

export const runtime = 'nodejs';

// Botão "Renova" da FixIn: gera o passe assinado e leva ao portal já autenticado.
export async function GET(req) {
  const { user, profile } = await getProfile();
  if (!user || !profile) return NextResponse.redirect(new URL('/login', req.url));
  let passe;
  if (profile.role === 'master') {
    passe = criarPasse({ aud: 'renova', email: user.email, k: 'equipe' });
  } else if (profile.cliente_id && profile.role !== 'prestador') {
    const admin = createAdminClient();
    const { data: cli } = await admin.from('clientes').select('renova_imobiliaria_id').eq('id', profile.cliente_id).maybeSingle();
    if (!cli?.renova_imobiliaria_id) return paginaErro('Sua imobiliária ainda não está ligada ao portal Renova.', '/');
    passe = criarPasse({ aud: 'renova', email: user.email, k: 'imob', i: cli.renova_imobiliaria_id, nm: profile.nome_completo });
  } else {
    return paginaErro('Esta conta não tem acesso ao portal Renova.', '/');
  }
  const res = NextResponse.redirect(`${PORTAL_RENOVA}/#fixin=${passe}`);
  res.headers.set('cache-control', 'no-store');
  return res;
}
