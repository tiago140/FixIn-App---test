import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getProfile } from '@/lib/getProfile';
import { asaas, asaasConfigurado } from '@/lib/asaas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Só o master. Gera um QR Pix estático de R$ 1,00 para testar a leitura no app do banco. Não mexe em nenhum orçamento.
// Abra /api/pix-teste (imagem) ou /api/pix-teste?texto=1 (copia e cola).
export async function GET(req) {
  const { user, profile } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  if (!asaasConfigurado()) return NextResponse.json({ error: 'Asaas não configurado' }, { status: 409 });
  try {
    let chave = String(process.env.ASAAS_PIX_CHAVE || '').trim();
    if (!chave) {
      const r = await asaas('/pix/addressKeys');
      chave = (r?.data || []).find((x) => String(x.status).toUpperCase() === 'ACTIVE')?.key || '';
    }
    if (!chave) return NextResponse.json({ error: 'O Asaas não tem chave Pix ativa.' }, { status: 409 });
    const exp = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 19).replace('T', ' ');
    const qr = await asaas('/pix/qrCodes/static', { method: 'POST', body: { addressKey: chave, description: 'TESTE FixIn - QR Pix do orcamento', value: 1, format: 'ALL', expirationDate: exp, allowsMultiplePayments: false, externalReference: 'teste-pix' } });
    if (!qr?.payload) return NextResponse.json({ error: 'O Asaas não devolveu o código Pix.' }, { status: 502 });
    if (new URL(req.url).searchParams.get('texto')) return NextResponse.json({ payload: qr.payload, tamanho: qr.payload.length });
    const png = await QRCode.toBuffer(qr.payload, { margin: 2, width: 420, errorCorrectionLevel: 'M' });
    return new NextResponse(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: 'O Asaas recusou: ' + e.message }, { status: 502 });
  }
}
