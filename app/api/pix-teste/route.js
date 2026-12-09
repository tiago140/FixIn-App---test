import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getProfile } from '@/lib/getProfile';
import { asaas, asaasConfigurado, asaasBase } from '@/lib/asaas';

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
    let todas = [];
    try { const r0 = await asaas('/pix/addressKeys'); todas = (r0?.data || []).map((x) => ({ tipo: x.type, status: x.status, chave: String(x.key || '').length > 8 ? `${String(x.key).slice(0, 4)}…${String(x.key).slice(-4)}` : x.key, criada: x.dateCreated })); } catch (e) { logErro('api/pix-teste', e); }
    if (!chave) {
      const r = await asaas('/pix/addressKeys');
      chave = (r?.data || []).find((x) => String(x.status).toUpperCase() === 'ACTIVE')?.key || '';
    }
    if (!chave) return NextResponse.json({ error: 'O Asaas não tem chave Pix ativa.' }, { status: 409 });
    const exp = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 19).replace('T', ' ');
    const qr = await asaas('/pix/qrCodes/static', { method: 'POST', body: { addressKey: chave, description: 'TESTE FixIn - QR Pix do orcamento', value: 1, format: 'ALL', expirationDate: exp, allowsMultiplePayments: false, externalReference: 'teste-pix' } });
    if (!qr?.payload) return NextResponse.json({ error: 'O Asaas não devolveu o código Pix.' }, { status: 502 });
    if (new URL(req.url).searchParams.get('texto')) {
      // diagnóstico: ambiente do Asaas e chave que está dentro do código Pix (mascarada)
      const m = qr.payload.match(/br\.gov\.bcb\.pix01(\d{2})/i);
      const n = m ? Number(m[1]) : 0;
      const k = m ? qr.payload.substr(m.index + m[0].length, n) : '';
      const mask = k.length > 8 ? `${k.slice(0, 4)}…${k.slice(-4)}` : k;
      return NextResponse.json({ ambiente: asaasBase().includes('sandbox') ? 'SANDBOX (teste: os bancos não reconhecem essa chave)' : 'produção', chaveNoCodigo: mask, chaveUsada: chave === k ? 'igual' : 'diferente', chavesDoAsaas: todas, payload: qr.payload });
    }
    const png = await QRCode.toBuffer(qr.payload, { margin: 2, width: 420, errorCorrectionLevel: 'M' });
    return new NextResponse(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: 'O Asaas recusou: ' + e.message }, { status: 502 });
  }
}
