import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaas } from '@/lib/asaas';
import { aplicarTransferencia } from '@/lib/pixPrestador';
import { aplicarNotaDoAsaas } from '@/lib/nfse';
import { darBaixa } from '@/lib/baixaCobranca';

export const dynamic = 'force-dynamic';

function tokenOk(recebido) {
  const esperado = process.env.ASAAS_WEBHOOK_TOKEN || '';
  if (!esperado || !recebido) return false;
  const a = Buffer.from(String(recebido)); const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Aviso do Asaas: pagamento confirmado/recebido. Não confia só no aviso: confere o status direto no Asaas.
export async function POST(req) {
  if (!tokenOk(req.headers.get('asaas-access-token'))) return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  const ev = await req.json().catch(() => ({}));
  const pid = ev?.payment?.id;
  const evento = ev?.event;
  // Pix ao prestador (transferência): confere direto no Asaas
  if (ev?.transfer?.id && String(evento || '').startsWith('TRANSFER_')) {
    const admin0 = createAdminClient();
    const { data: pag } = await admin0.from('pagamentos_prestador').select('*').eq('asaas_transfer_id', ev.transfer.id).maybeSingle();
    if (pag) { try { const tr = await asaas(`/transfers/${ev.transfer.id}`); await aplicarTransferencia(admin0, pag, tr); } catch (e) { return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); } }
    return NextResponse.json({ ok: true });
  }
  // Nota fiscal (NFS-e): resposta da prefeitura. Sempre responde 200, mesmo para nota desconhecida.
  if (ev?.invoice?.id && String(evento || '').startsWith('INVOICE_')) {
    const admin1 = createAdminClient();
    const { data: regs } = await admin1.from('notas_fiscais').select('id, nota_fiscal').eq('nota_fiscal->>id', ev.invoice.id).limit(1);
    if (regs?.[0]) { try { await aplicarNotaDoAsaas(admin1, regs[0], ev.invoice, evento); } catch (e) { logErro('api/webhooks/asaas', e); } }
    return NextResponse.json({ ok: true });
  }
  if (!pid || !evento) return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  const { data: cob, error: erroCob } = await admin.from('cobrancas').select('*').eq('externo_id', pid).maybeSingle();
  if (erroCob) return NextResponse.json({ error: 'tente de novo' }, { status: 500 });
  if (!cob) {
    // Pix do QR code estático do PDF do orçamento: o pagamento nasce no Asaas sem passar pela nossa cobrança
    const qrId = ev?.payment?.pixQrCodeId || pid; // Pix dinâmico do PDF: o id da cobrança é o que guardamos
    if (qrId && ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(evento)) return await baixaPixEstatico(admin, qrId, pid);
    return NextResponse.json({ ok: true }); // não é nossa
  }

  let real;
  try { real = await asaas(`/payments/${pid}`); } catch (e) { return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); }
  const agora = new Date().toISOString();

  if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(evento) && ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(real.status)) {
    if (Math.abs(Number(real.value) - Number(cob.valor)) > 0.009) {
      await admin.from('cobrancas').update({ status: 'pendente', atualizado_em: agora }).eq('id', cob.id);
      return NextResponse.json({ ok: true, divergente: true });
    }
    const noCaixa = real.status === 'RECEIVED' || real.status === 'RECEIVED_IN_CASH';
    const novo = noCaixa ? 'no_caixa' : 'aprovado';
    try { await darBaixa(admin, { cobranca: cob, novoStatus: novo, origem: cob.tipo_cobranca === 'TIKPAG' ? 'TikPag' : 'Asaas', data: pagoEm(real) }); }
    catch (e) { logErro('api/webhooks/asaas', e); return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); }
  } else if (evento === 'PAYMENT_OVERDUE') {
    if (cob.status === 'pendente') await admin.from('cobrancas').update({ status: 'vencida', atualizado_em: agora }).eq('id', cob.id);
  } else if (['PAYMENT_DELETED', 'PAYMENT_REFUNDED'].includes(evento)) {
    if (cob.status === 'pendente') await admin.from('cobrancas').update({ status: evento === 'PAYMENT_DELETED' ? 'cancelada' : 'estornada', atualizado_em: agora }).eq('id', cob.id);
    else if (evento === 'PAYMENT_REFUNDED' && ['aprovado', 'no_caixa'].includes(cob.status)) await admin.from('auditoria').insert({ acao: 'ATENÇÃO: o Asaas devolveu um pagamento que já tinha baixa', detalhe: `R$ ${Number(cob.valor).toFixed(2)}, ${cob.observacao || ''}`, alvo_tipo: 'lancamento', alvo_id: cob.lancamento_id, autor_nome: 'Asaas', autor_role: 'sistema' });
  }
  return NextResponse.json({ ok: true });
}

// dia em que o cliente pagou, para o dinheiro cair no mês certo mesmo com aviso atrasado
const pagoEm = (p) => p.clientPaymentDate || p.paymentDate || p.confirmedDate || null;

// Dá baixa no orçamento pago pelo QR Pix estático do PDF. Confere o valor direto no Asaas e só conta uma vez.
async function baixaPixEstatico(admin, qrId, pid) {
  const { data: q, error: erroQ } = await admin.from('orcamento_pix_estatico').select('*').eq('asaas_qr_id', qrId).maybeSingle();
  if (erroQ) return NextResponse.json({ error: 'tente de novo' }, { status: 500 });
  if (!q) return NextResponse.json({ ok: true });
  let real;
  try { real = await asaas(`/payments/${pid}`); } catch (e) { return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); }
  if (!['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(real.status)) return NextResponse.json({ ok: true });
  const agora = new Date().toISOString();
  if (Math.abs(Number(real.value) - Number(q.valor)) > 0.009) {
    try { await admin.from('auditoria').insert({ acao: 'Pix do orçamento com valor divergente (Asaas)', detalhe: `Pago R$ ${Number(real.value).toFixed(2)} · esperado R$ ${Number(q.valor).toFixed(2)} · ${q.descricao || ''}`, alvo_tipo: 'orcamento', alvo_id: q.orcamento_id, autor_nome: 'Asaas', autor_role: 'sistema' }); } catch (e) { logErro('api/webhooks/asaas', e); }
    return NextResponse.json({ ok: true, divergente: true });
  }
  try { await darBaixa(admin, { pix: q, pagamentoId: pid, novoStatus: 'no_caixa', origem: 'Pix do PDF, Asaas', data: pagoEm(real) }); }
  catch (e) { logErro('api/webhooks/asaas', e); return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
