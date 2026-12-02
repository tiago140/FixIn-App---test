import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { lerPasse, paginaErro } from '@/lib/ssoRenova';

export const runtime = 'nodejs';

// Entrada vinda do portal Renova (botão "FixIn"): confere o passe assinado, acha a conta da FixIn pelo MESMO e-mail
// e abre a sessão sem pedir senha. A verificação em duas etapas, se a conta tiver, continua sendo pedida pelo middleware.
export async function GET(req) {
  const url = new URL(req.url);
  let p;
  try { p = lerPasse(url.searchParams.get('t'), 'fixin'); } catch (e) { return paginaErro(e.message); }
  const admin = createAdminClient();

  // Uso único: o nonce só entra uma vez.
  const { error: dup } = await admin.from('sso_usados').insert({ nonce: p.n });
  if (dup) return paginaErro('Este passe já foi usado. Volte ao portal e clique de novo.');
  admin.from('sso_usados').delete().lt('usado_em', new Date(Date.now() - 864e5).toISOString()).then(() => {}, () => {});

  const { data: perfis } = await admin.from('profiles').select('id, role, ativo, cliente_id, bloqueado_por_cliente').ilike('email', p.e);
  let perfil = (perfis || []).find((x) => x.ativo !== false);
  // Sem conta na FixIn: a base da Renova manda. Quem é usuário de uma imobiliária liberada no portal (o passe assinado
  // prova isso) ganha a conta aqui na hora, na imobiliária ligada, como operacional (Tiago, 02/12/2026).
  if (!perfil && !(perfis || []).length && p.k === 'imob' && p.i) {
    const { data: cli } = await admin.from('clientes').select('id, ativo').eq('renova_imobiliaria_id', String(p.i)).maybeSingle();
    if (cli && cli.ativo !== false) {
      const { data: novo, error: eNovo } = await admin.auth.admin.createUser({ email: p.e, password: crypto.randomUUID() + crypto.randomUUID(), email_confirm: true });
      if (!eNovo && novo?.user) {
        const linha = { id: novo.user.id, role: 'imobiliaria', subrole: 'operacional', nome_completo: String(p.nm || '').slice(0, 120) || p.e.split('@')[0], email: p.e, cliente_id: cli.id };
        const { error: ePerfil } = await admin.from('profiles').insert(linha);
        if (ePerfil) await admin.auth.admin.deleteUser(novo.user.id);
        else perfil = { ...linha, ativo: true, bloqueado_por_cliente: false };
      }
    }
  }
  if (!perfil) return paginaErro('Sua conta na FixIn ainda não foi criada com este e-mail. Fale com a Renova para liberar.');
  if (perfil.bloqueado_por_cliente) return paginaErro('Seu acesso à FixIn está bloqueado. Fale com a Renova.');

  if (p.k === 'equipe') {
    if (perfil.role !== 'master') return paginaErro('Esta conta não tem acesso de equipe na FixIn.');
  } else {
    if (perfil.role === 'master' || perfil.role === 'prestador' || !perfil.cliente_id) return paginaErro('Esta conta não é de imobiliária na FixIn.');
    const { data: cli } = await admin.from('clientes').select('renova_imobiliaria_id, ativo').eq('id', perfil.cliente_id).maybeSingle();
    if (!cli || cli.ativo === false || !p.i || String(cli.renova_imobiliaria_id) !== String(p.i)) return paginaErro('Esta conta da FixIn não está ligada à sua imobiliária no portal. Fale com a Renova.');
  }

  // O e-mail do passe tem que ser o da conta de login (generateLink criaria usuário novo se não existisse).
  const { data: au } = await admin.auth.admin.getUserById(perfil.id);
  const emailLogin = String(au?.user?.email || '').toLowerCase();
  if (!emailLogin || emailLogin !== p.e) return paginaErro('Seu e-mail de login na FixIn é diferente do e-mail do portal. Fale com a Renova.');
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: emailLogin });
  const hash = link?.properties?.hashed_token;
  if (error || !hash) return paginaErro('Não consegui abrir a sessão agora. Tente de novo em instantes.');
  const supabase = createClient();
  const { error: e2 } = await supabase.auth.verifyOtp({ token_hash: hash, type: 'magiclink' });
  if (e2) return paginaErro('Não consegui abrir a sessão agora. Tente de novo em instantes.');
  const res = NextResponse.redirect(new URL('/', req.url));
  res.headers.set('cache-control', 'no-store');
  return res;
}
