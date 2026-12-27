import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { auditarTrocaPix } from '@/lib/pixPrestador';
import { limparCadastro } from '@/lib/prestadores';

// Equipe FixIn edita o cadastro completo (inclui ativar/desativar e a carteira Asaas).
export async function PATCH(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  const body = await req.json();
  const dados = limparCadastro(body);
  if (!dados.nome) return NextResponse.json({ error: 'informe o nome' }, { status: 400 });
  dados.asaas_wallet_id = String(body.asaas_wallet_id ?? '').trim().slice(0, 80) || null;
  if (typeof body.ativo === 'boolean') dados.ativo = body.ativo;
  dados.atualizado_em = new Date().toISOString();
  const { data: antes } = await supabase.from('prestadores').select('id, nome, ativo, pix_tipo, pix_chave').eq('id', params.id).maybeSingle();
  if (!antes) return NextResponse.json({ error: 'prestador não encontrado' }, { status: 404 });
  const { error } = await supabase.from('prestadores').update(dados).eq('id', params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await auditarTrocaPix(supabase, antes, dados, { autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role });
  // Desmarcou "ativo": o login dele para na hora. Marcou de novo: o login volta.
  if (typeof dados.ativo === 'boolean' && dados.ativo !== antes.ativo) {
    const admin = createAdminClient();
    const { data: logins, error: eLogin } = await admin.from('profiles').update({ ativo: dados.ativo }).eq('prestador_id', params.id).eq('role', 'prestador').select('id');
    let falhou = !!eLogin;
    for (const l of logins || []) falhou = !!(await admin.auth.admin.updateUserById(l.id, { ban_duration: dados.ativo ? 'none' : '876000h' })).error || falhou;
    if (falhou) return NextResponse.json({ error: `Cadastro salvo, mas não consegui ${dados.ativo ? 'liberar' : 'bloquear'} o login dele. Faça isso em Acessos.` }, { status: 500 });
  }
  try {
    await supabase.from('auditoria').insert({ acao: 'Editou cadastro do prestador', detalhe: `${dados.nome}${typeof dados.ativo === 'boolean' && dados.ativo !== antes.ativo ? (dados.ativo ? ', reativado (login liberado)' : ', desativado (login bloqueado)') : ''}`, alvo_tipo: 'prestador', alvo_id: params.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role });
  } catch (e) { logErro('api/prestadores/[id]', e); }
  return NextResponse.json({ ok: true });
}
