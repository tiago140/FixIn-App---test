import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaas, asaasConfigurado, recusou } from '@/lib/asaas';
import { pixPrestadorAtivo, limitePix, normalizarChave, TIPO_ASAAS, marcaPix, aplicarTransferencia, atualizarPixDaOrdem } from '@/lib/pixPrestador';
import { fmtBRL } from '@/lib/format';

export const runtime = 'nodejs';
export const maxDuration = 30;
const erro = (m, s = 400) => NextResponse.json({ error: m }, { status: s });

// Pix ao prestador pelo Asaas (só gestão). { acao: 'pagar', valor } ou { acao: 'atualizar' }.
export async function POST(req, { params }) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master' || !profile.dono) return erro('Só o perfil de gestão paga prestadores.', 403);
  const admin = createAdminClient();
  const b = await req.json().catch(() => ({}));

  if (b.acao === 'atualizar') { await atualizarPixDaOrdem(admin, params.id); return NextResponse.json({ ok: true }); }

  if (!pixPrestadorAtivo()) return erro('O pagamento por Pix pelo Asaas ainda não foi ligado. Registre o pagamento com comprovante.', 409);
  if (!asaasConfigurado()) return erro('Asaas não configurado.', 409);

  const { data: os } = await admin.from('ordens_servico').select('*, prestadores(id, nome, pix_tipo, pix_chave)').eq('id', params.id).maybeSingle();
  if (!os) return erro('ordem não encontrada', 404);
  if (os.status !== 'aprovada') return erro('O Pix só é liberado depois que a conclusão é aprovada.', 409);
  const pr = os.prestadores;
  if (!pr?.pix_chave || !pr?.pix_tipo) return erro('O prestador não tem chave Pix cadastrada.', 409);

  const valor = Math.round(Number(b.valor) * 100) / 100;
  if (!(valor > 0)) return erro('Informe um valor válido.');
  if (valor > limitePix()) return erro(`Acima do limite de ${fmtBRL(limitePix())} por Pix automático. Faça direto no banco e registre o comprovante.`);

  const chave = normalizarChave(pr.pix_tipo, pr.pix_chave);
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  // registra antes de chamar o Asaas: se algo cair no meio, fica rastreado como "processando". O banco confere o saldo com trava.
  const { data: pagId, error: e1 } = await admin.rpc('reservar_pix_prestador', { p_os: os.id, p_valor: valor, p_data: hoje, p_quem: user.id });
  if (e1) return erro(`Pix não enviado: ${e1.message}.`, 409);
  const pag = { id: pagId, os_id: os.id, valor, status: 'processando' };

  let tr;
  try {
    tr = await asaas('/transfers', { method: 'POST', body: { value: valor, pixAddressKey: chave, pixAddressKeyType: TIPO_ASAAS[pr.pix_tipo], description: `FixIn ${os.numero} ${marcaPix(pag)}`.slice(0, 140) } });
  } catch (e) {
    // sem resposta clara o Pix pode ter saído: fica "processando", segura o saldo, e a conferência procura no Asaas
    if (!recusou(e)) return erro('O Asaas não respondeu a tempo e o Pix pode ter saído. NÃO envie de novo: recarregue a página e use "Atualizar situação do Pix".', 504);
    await admin.from('pagamentos_prestador').update({ status: 'falhou', erro: String(e.message).slice(0, 300) }).eq('id', pag.id);
    return erro(`O Asaas recusou o Pix: ${e.message}`, 502);
  }
  await admin.from('pagamentos_prestador').update({ asaas_transfer_id: tr.id }).eq('id', pag.id);
  try { await admin.from('auditoria').insert({ acao: 'Enviou Pix ao prestador (Asaas)', detalhe: `${os.numero} · ${pr.nome} · ${fmtBRL(valor)}`, alvo_tipo: 'ordem_servico', alvo_id: os.id, autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role }); } catch (e) { logErro('api/ordens/[id]/pix', e); }
  const estado = await aplicarTransferencia(admin, { ...pag, asaas_transfer_id: tr.id }, tr);
  return NextResponse.json({ ok: true, estado });
}
