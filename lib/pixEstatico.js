// Pix "de verdade" no PDF do orçamento: QR code estático do Asaas (vale em qualquer app de banco, sem vencer em 3 dias).
// O texto (descrição) aparece no comprovante de quem paga: nº do orçamento, imobiliária e endereço.
// Qualquer falha devolve null e o PDF segue com o QR do link de pagamento.
import { asaas, asaasConfigurado } from '@/lib/asaas';

const VALIDADE_DIAS = 30;

export function pixEstaticoLigado() {
  return asaasConfigurado() && process.env.PIX_ESTATICO_PDF !== 'desligado';
}

async function chaveDoAsaas() {
  const fixa = String(process.env.ASAAS_PIX_CHAVE || '').trim();
  if (fixa) return fixa;
  const r = await asaas('/pix/addressKeys');
  const k = (r?.data || []).find((x) => String(x.status).toUpperCase() === 'ACTIVE');
  return k?.key || null;
}

function dataAsaas(d) { // 'YYYY-MM-DD HH:mm:ss'
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

// Devolve o "copia e cola" (payload) do Pix deste orçamento no valor informado, ou null.
export async function pixEstaticoDoOrcamento(admin, orc, valor) {
  try {
    if (!pixEstaticoLigado() || !orc?.id || !(valor > 0)) return null;
    const v = Math.round(Number(valor) * 100) / 100;
    // O Asaas aceita no máximo 37 caracteres na descrição do QR: orçamento + imobiliária + o começo do endereço.
    const descricao = [orc.numero, orc.imobiliaria, orc.endereco].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 37).trim();
    const agora = new Date();
    const { data: ativos } = await admin.from('orcamento_pix_estatico').select('*').eq('orcamento_id', orc.id).eq('status', 'ativo');
    const reuso = (ativos || []).find((x) => Math.abs(Number(x.valor) - v) < 0.005 && x.descricao === descricao && (!x.expira_em || new Date(x.expira_em) > new Date(agora.getTime() + 3 * 864e5)));
    if (reuso) return reuso.payload;
    const chave = await chaveDoAsaas();
    if (!chave) return null;
    const expira = new Date(agora.getTime() + VALIDADE_DIAS * 864e5);
    const qr = await asaas('/pix/qrCodes/static', { method: 'POST', body: {
      addressKey: chave, description: descricao, value: v, format: 'ALL',
      expirationDate: dataAsaas(expira), allowsMultiplePayments: false, externalReference: orc.id,
    } });
    if (!qr?.payload || !qr?.id) return null;
    const { error } = await admin.from('orcamento_pix_estatico').insert({ orcamento_id: orc.id, valor: v, asaas_qr_id: qr.id, payload: qr.payload, descricao, expira_em: expira.toISOString() });
    if (error) return null;
    return qr.payload;
  } catch (e) {
    console.error('[pix estatico]', e?.message);
    return null;
  }
}
