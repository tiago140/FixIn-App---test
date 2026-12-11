import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { asaas } from '@/lib/asaas';
import { aplicarTransferencia } from '@/lib/pixPrestador';
import { aplicarNotaDoAsaas } from '@/lib/nfse';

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
  const { data: cob } = await admin.from('cobrancas').select('*').eq('externo_id', pid).maybeSingle();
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
    // dinheiro conta uma única vez: só na primeira vez que a cobrança vira aprovada/no caixa
    // "reivindica" a cobrança de forma atômica: se dois avisos chegarem juntos, só um deles dá baixa no valor
    const { data: reivindicada } = await admin.from('cobrancas').update({ status: novo, pago_em: cob.pago_em || agora, atualizado_em: agora }).eq('id', cob.id).in('status', ['pendente', 'vencida']).select('id');
    const primeira = (reivindicada || []).length > 0;
    if (!primeira) await admin.from('cobrancas').update({ status: novo, pago_em: cob.pago_em || agora, atualizado_em: agora }).eq('id', cob.id).in('status', ['aprovado']);
    if (primeira) {
      const { data: l } = await admin.from('lancamentos').select('*').eq('id', cob.lancamento_id).single();
      const pago = Math.min(Number(l.valor), Math.round((Number(l.valor_pago || 0) + Number(cob.valor)) * 100) / 100);
      const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      await admin.from('lancamentos').update({ valor_pago: pago, status: pago >= Number(l.valor) ? 'pago' : l.status, data_pagamento: hoje, atualizado_em: agora }).eq('id', l.id);
      if (l.orcamento_id) {
        await admin.from('orcamentos').update({ valor_pago: pago, pagamento_cliente_status: pago >= Number(l.valor) ? 'pago_total' : 'entrada_paga', pagamento_verificado_em: agora, atualizado_em: agora }).eq('id', l.orcamento_id);
      }
      try { await admin.from('auditoria').insert({ acao: 'Pagamento recebido (Asaas)', detalhe: `${l.descricao} · R$ ${Number(cob.valor).toFixed(2)}`, alvo_tipo: 'lancamento', alvo_id: l.id, autor_nome: 'Asaas', autor_role: 'sistema' }); } catch (e) { logErro('api/webhooks/asaas', e); }
    }
  } else if (evento === 'PAYMENT_OVERDUE') {
    if (cob.status === 'pendente') await admin.from('cobrancas').update({ status: 'vencida', atualizado_em: agora }).eq('id', cob.id);
  } else if (['PAYMENT_DELETED', 'PAYMENT_REFUNDED'].includes(evento)) {
    if (cob.status === 'pendente') await admin.from('cobrancas').update({ status: evento === 'PAYMENT_DELETED' ? 'cancelada' : 'estornada', atualizado_em: agora }).eq('id', cob.id);
  }
  return NextResponse.json({ ok: true });
}

// Dá baixa no orçamento pago pelo QR Pix estático do PDF. Confere o valor direto no Asaas e só conta uma vez.
async function baixaPixEstatico(admin, qrId, pid) {
  const { data: q } = await admin.from('orcamento_pix_estatico').select('*').eq('asaas_qr_id', qrId).maybeSingle();
  if (!q) return NextResponse.json({ ok: true });
  let real;
  try { real = await asaas(`/payments/${pid}`); } catch (e) { return NextResponse.json({ error: 'tente de novo' }, { status: 500 }); }
  if (!['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(real.status)) return NextResponse.json({ ok: true });
  const agora = new Date().toISOString();
  if (Math.abs(Number(real.value) - Number(q.valor)) > 0.009) {
    try { await admin.from('auditoria').insert({ acao: 'Pix do orçamento com valor divergente (Asaas)', detalhe: `Pago R$ ${Number(real.value).toFixed(2)} · esperado R$ ${Number(q.valor).toFixed(2)} · ${q.descricao || ''}`, alvo_tipo: 'orcamento', alvo_id: q.orcamento_id, autor_nome: 'Asaas', autor_role: 'sistema' }); } catch (e) { logErro('api/webhooks/asaas', e); }
    return NextResponse.json({ ok: true, divergente: true });
  }
  // reivindica de forma atômica: se dois avisos chegarem juntos, só um dá baixa
  const { data: reiv } = await admin.from('orcamento_pix_estatico').update({ status: 'pago', pago_em: agora, asaas_payment_id: pid }).eq('id', q.id).eq('status', 'ativo').select('id');
  if (!(reiv || []).length) return NextResponse.json({ ok: true });
  const { data: l } = await admin.from('lancamentos').select('*').eq('orcamento_id', q.orcamento_id).eq('tipo', 'receber').eq('origem', 'orcamento').neq('status', 'cancelado').maybeSingle();
  if (!l) {
    // pagou antes de o orçamento ser aprovado: não há lançamento para dar baixa. Fica registrado para conciliar.
    try { await admin.from('auditoria').insert({ acao: 'Pix recebido antes da aprovação do orçamento (Asaas)', detalhe: `R$ ${Number(q.valor).toFixed(2)} · ${q.descricao || ''} · conciliar ao aprovar`, alvo_tipo: 'orcamento', alvo_id: q.orcamento_id, autor_nome: 'Asaas', autor_role: 'sistema' }); } catch (e) { logErro('api/webhooks/asaas', e); }
    return NextResponse.json({ ok: true, sem_lancamento: true });
  }
  const pago = Math.min(Number(l.valor), Math.round((Number(l.valor_pago || 0) + Number(q.valor)) * 100) / 100);
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await admin.from('lancamentos').update({ valor_pago: pago, status: pago >= Number(l.valor) ? 'pago' : l.status, data_pagamento: hoje, atualizado_em: agora }).eq('id', l.id);
  await admin.from('orcamentos').update({ valor_pago: pago, pagamento_cliente_status: pago >= Number(l.valor) ? 'pago_total' : 'entrada_paga', pagamento_verificado_em: agora, atualizado_em: agora }).eq('id', q.orcamento_id);
  try { await admin.from('auditoria').insert({ acao: 'Pagamento recebido por Pix do PDF (Asaas)', detalhe: `${l.descricao} · R$ ${Number(q.valor).toFixed(2)}`, alvo_tipo: 'lancamento', alvo_id: l.id, autor_nome: 'Asaas', autor_role: 'sistema' }); } catch (e) { logErro('api/webhooks/asaas', e); }
  return NextResponse.json({ ok: true });
}
