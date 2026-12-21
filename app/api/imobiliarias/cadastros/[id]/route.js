import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { gerarSenha } from '@/lib/senha';
import { enviarEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const fmtCnpj = (c) => String(c || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A equipe aprova (cria a imobiliária e o primeiro acesso) ou recusa um pedido recebido pelo link externo.
export async function POST(req, { params }) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const { acao } = await req.json().catch(() => ({}));
  const admin = createAdminClient();
  const { data: c } = await admin.from('imobiliarias_cadastros').select('*').eq('id', params.id).maybeSingle();
  if (!c) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });
  if (c.status !== 'pendente') return NextResponse.json({ error: 'Este cadastro já foi decidido.' }, { status: 409 });
  const agora = new Date().toISOString();

  if (acao === 'recusar') {
    await admin.from('imobiliarias_cadastros').update({ status: 'recusado', decidido_em: agora, decidido_por: user.id }).eq('id', c.id);
    return NextResponse.json({ ok: true });
  }
  if (acao !== 'aprovar') return NextResponse.json({ error: 'ação inválida' }, { status: 400 });

  // reivindica antes de criar: dois cliques seguidos não criam duas imobiliárias
  const { data: pego } = await admin.from('imobiliarias_cadastros').update({ status: 'aprovado', decidido_em: agora, decidido_por: user.id }).eq('id', c.id).eq('status', 'pendente').select('id');
  if (!pego?.length) return NextResponse.json({ error: 'Este cadastro já foi decidido.' }, { status: 409 });
  const desfazer = () => admin.from('imobiliarias_cadastros').update({ status: 'pendente', decidido_em: null, decidido_por: null }).eq('id', c.id);

  const d = c.dados || {};
  const email = String(d.email || '').trim().toLowerCase();
  const { data: cli, error: eCli } = await admin.from('clientes').insert({ nome: d.responsavel, nome_empresa: d.nome_empresa, email, cnpj: fmtCnpj(d.cnpj), criado_por: user.id }).select('id').single();
  if (eCli) { await desfazer(); return NextResponse.json({ error: 'Não foi possível criar a imobiliária: ' + eCli.message }, { status: 400 }); }

  const senha = gerarSenha();
  const { data: criado, error: eAuth } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, app_metadata: { trocar_senha: true } });
  if (eAuth) {
    await admin.from('clientes').delete().eq('id', cli.id);
    await desfazer();
    const jaExiste = /already|registered|exists/i.test(eAuth.message || '');
    return NextResponse.json({ error: jaExiste ? 'Já existe um usuário com esse e-mail.' : eAuth.message }, { status: 400 });
  }
  const { error: ePerfil } = await admin.from('profiles').insert({ id: criado.user.id, role: 'imobiliaria', subrole: 'admin', nome_completo: d.responsavel, email, cliente_id: cli.id, ativo: true, dono: false });
  if (ePerfil) {
    await admin.auth.admin.deleteUser(criado.user.id);
    await admin.from('clientes').delete().eq('id', cli.id);
    await desfazer();
    return NextResponse.json({ error: ePerfil.message }, { status: 400 });
  }
  await admin.from('imobiliarias_cadastros').update({ cliente_id: cli.id }).eq('id', c.id);

  const link = 'https://app.fixinreformas.com/login';
  const env = await enviarEmail({
    para: email,
    assunto: 'Seu acesso à FixIn Reformas',
    html: `<div style="font-family:sans-serif;color:#182F50;"><h2>FixIn Reformas</h2><p>Olá, ${esc(d.responsavel)}! O cadastro de <b>${esc(d.nome_empresa)}</b> foi aprovado.</p><p>Entre em <a href="${link}">${link}</a> com:</p><p>E-mail: <b>${esc(email)}</b><br>Senha provisória: <b>${esc(senha)}</b></p><p>No primeiro acesso o sistema pede para você criar uma nova senha.</p></div>`,
  });
  try { await admin.from('auditoria').insert({ acao: 'Aprovou cadastro externo de imobiliária', detalhe: `${d.nome_empresa} (${email})`, alvo_tipo: 'cliente', alvo_id: cli.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role }); } catch (e) { logErro('api/imobiliarias/cadastros', e); }
  // só devolve a senha para a equipe quando o e-mail não saiu
  return NextResponse.json({ ok: true, id: cli.id, acesso: env.enviado ? 'enviado' : 'manual', aviso: env.enviado ? null : env.motivo, senha: env.enviado ? null : senha });
}
