import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaas, asaasConfigurado, recusou } from '@/lib/asaas';
import { contaPrestadorAtiva, montarConta } from '@/lib/contaAsaas';
import { logErro } from '@/lib/logErro';

// O prestador abre a própria conta Asaas, ligada à da FixIn. Senha, documentos e dinheiro são só dele:
// a chave de acesso que o Asaas devolve é descartada de propósito, e a chave Pix do cadastro não muda sozinha.
export async function POST(req) {
  const erro = (m, s) => NextResponse.json({ error: m }, { status: s });
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'prestador' || !profile.prestador_id) return erro('sem permissão', 403);
  if (!contaPrestadorAtiva() || !asaasConfigurado()) return erro('A abertura de conta ainda não está disponível.', 409);
  const admin = createAdminClient();
  const { data: p } = await admin.from('prestadores').select('id, nome, email, telefone, tipo_pessoa, cpf, cnpj, razao_social, asaas_wallet_id').eq('id', profile.prestador_id).maybeSingle();
  if (!p) return erro('Seu cadastro não foi encontrado. Fale com a FixIn.', 404);
  if (p.asaas_wallet_id) return erro('Sua conta Asaas já está ligada. Atualize a tela.', 409);
  const { corpo, erro: falta } = montarConta(p, await req.json().catch(() => ({})));
  if (falta) return erro(falta, 400);

  let conta;
  try {
    // numa tentativa anterior a conta pode ter sido criada e a resposta se perdido: procura antes de criar
    const lista = await asaas(`/accounts?cpfCnpj=${corpo.cpfCnpj}`);
    conta = (lista?.data || []).find((c) => c.cpfCnpj === corpo.cpfCnpj) || await asaas('/accounts', { method: 'POST', body: corpo });
  } catch (e) {
    logErro('api/prestador/conta-asaas', e);
    return recusou(e) && ![401, 403].includes(e.status) ? erro(`O Asaas não aceitou: ${e.message}`, 400) : erro('O Asaas não respondeu. Espere uns minutos e tente de novo: se a conta já tiver sido criada, ela não será aberta duas vezes.', 502);
  }
  const { error } = await admin.from('prestadores').update({ asaas_wallet_id: conta.walletId }).eq('id', p.id);
  if (error || !conta.walletId) { logErro('api/prestador/conta-asaas', error || new Error('sem walletId')); return erro('A conta foi criada, mas não consegui ligar ao seu cadastro. Tente de novo em alguns minutos.', 500); }
  await admin.from('auditoria').insert({ acao: 'Prestador abriu conta Asaas', detalhe: p.nome, alvo_tipo: 'prestador', alvo_id: p.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: 'prestador' });
  return NextResponse.json({ ok: true });
}
