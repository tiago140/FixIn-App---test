import { createClient } from './supabase/server';

// Quem ativou a verificação em duas etapas e ainda não digitou o código não está logado: vale para telas e para a API.
// Os fatores vêm do servidor de login (getUser); o cookie poderia ser alterado.
export async function faltaSegundaEtapa(supabase, user) {
  if (!(user.factors || []).some((f) => f.status === 'verified')) return false;
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.currentLevel !== 'aal2';
}

// Retorna { user, profile } ou { user: null, profile: null } se não estiver logado.
export async function getProfile() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || (await faltaSegundaEtapa(supabase, user))) return { user: null, profile: null, supabase };

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  // usuário desativado é tratado como "não logado" em todo o sistema
  if (profile && profile.ativo === false) return { user: null, profile: null, supabase };

  // Nome da imobiliária (para a barra de cima). Consulta separada: se falhar, a tela segue sem o nome.
  if (profile?.cliente_id) {
    try {
      const { data: cli } = await supabase.from('clientes').select('nome_empresa, renova_imobiliaria_id').eq('id', profile.cliente_id).maybeSingle();
      profile.empresa = cli?.nome_empresa || null;
      profile.renova_ok = !!cli?.renova_imobiliaria_id;
    } catch (e) {
      profile.empresa = null;
    }
  }

  return { user, profile, supabase };
}
