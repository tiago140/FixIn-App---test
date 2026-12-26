import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { dadosPagamento, linkTikpag, urlPagamento } from '@/lib/pagamentoOrcamento';

export const dynamic = 'force-dynamic';

export const maxDuration = 60;

// Links dos PDFs antigos caem na página de pagamento. Abrir um link nunca cria boleto: antivírus de e-mail e prévia de mensagem também abrem links.
export async function GET(req, { params }) {
  return NextResponse.redirect(new URL(`/pagar/${encodeURIComponent(String(params.token || ''))}`, req.url), 302);
}

// Botão "Parcelar com a TikPag": cria o boleto exclusivo na hora e abre o checkout.
export async function POST(req, { params }) {
  const token = String(params.token || '');
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.redirect(new URL('/', req.url), 303);
  const d = await dadosPagamento(createAdminClient(), token, { tikpag: true });
  const destino = d.estado === 'ok' && d.tikpagOk ? linkTikpag(d) : null;
  if (destino) return NextResponse.redirect(destino, 303);
  const motivo = !d.tikpagOk && d.estado === 'ok' ? 'A TikPag não está habilitada para este cliente.'
    : d.estado === 'pago' ? 'Este orçamento já está pago.'
    : d.estado === 'em_conferencia' ? 'Já recebemos um pagamento deste orçamento e estamos conferindo. Não pague de novo.'
    : d.estado === 'processando' ? 'Há um parcelamento em andamento no TikPag e o valor do orçamento mudou depois disso. Se o cartão foi aprovado, não pague de novo. Se você desistiu, fale com a FixIn.'
    : d.estado === 'aguardando_aprovacao' ? 'O orçamento ainda não foi aprovado.'
    : d.erro ? `Não foi possível gerar o boleto/Pix para a TikPag (${d.erro}).`
    : d.estado === 'ok' ? 'O boleto e o Pix não vieram com dados suficientes para montar o checkout.'
    : 'Pagamento indisponível no momento.';
  console.error('[tikpag]', d.estado, d.erro || '');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;max-width:440px;margin:40px auto;padding:0 16px;color:#1a2b4a"><h2>Não foi possível abrir o checkout da TikPag</h2><p>${esc(motivo)}</p><p><a href="${urlPagamento(token)}">Voltar para o pagamento</a></p></body>`, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
