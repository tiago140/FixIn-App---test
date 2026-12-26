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

const CNPJ_FIXIN = '62981377000126';
let clienteCache = null;
async function clienteDaFixin() {
  if (clienteCache) return clienteCache;
  const achados = await asaas(`/customers?cpfCnpj=${CNPJ_FIXIN}&limit=1`).catch(() => null);
  if (achados?.data?.[0]?.id) return (clienteCache = achados.data[0].id);
  const c = await asaas('/customers', { method: 'POST', body: { name: 'FixIn Reformas', cpfCnpj: CNPJ_FIXIN, notificationDisabled: true } });
  return (clienteCache = c.id);
}

// Modo padrão: Pix DINÂMICO (cobrança Pix do Asaas). O banco lê a cobrança no Asaas e não consulta a chave aleatória,
// o que evita o erro "chave inválida / não encontrada". PIX_PDF_MODO=estatico volta ao QR estático.
export function pixDinamico() { return process.env.PIX_PDF_MODO !== 'estatico'; }

// Devolve o "copia e cola" (payload) do Pix deste orçamento no valor informado, ou null.
export async function pixEstaticoDoOrcamento(admin, orc, valor) {
  try {
    if (!pixEstaticoLigado() || !orc?.id || !(valor > 0)) return null;
    const v = Math.round(Number(valor) * 100) / 100;
    // O Asaas aceita no máximo 37 caracteres na descrição do QR: orçamento + imobiliária + o começo do endereço.
    const descricao = [orc.numero, orc.imobiliaria, orc.endereco].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 37).trim();
    const agora = new Date();
    const { data: ativos } = await admin.from('orcamento_pix_estatico').select('*').eq('orcamento_id', orc.id).eq('status', 'ativo');
    // O Asaas só cria cobrança Pix a partir de R$ 5,00: abaixo disso (ou se a cobrança falhar) usa o QR estático.
    const dinamico = pixDinamico() && v >= 5;
    const reuso = (ativos || []).filter((x) => dinamico === String(x.asaas_qr_id || '').startsWith('pay_')).find((x) => Math.abs(Number(x.valor) - v) < 0.005 && x.descricao === descricao && (!x.expira_em || new Date(x.expira_em) > new Date(agora.getTime() + 3 * 864e5)));
    if (reuso) return reuso.payload;
    let criado = null;
    if (dinamico) try {
      const vence = new Date(agora.getTime() + VALIDADE_DIAS * 864e5);
      const texto = ['Orçamento nº ' + orc.numero, orc.imobiliaria, orc.endereco].filter(Boolean).join(' | ').slice(0, 480);
      const pag = await asaas('/payments', { method: 'POST', body: { customer: await clienteDaFixin(), billingType: 'PIX', value: v, dueDate: vence.toISOString().slice(0, 10), description: texto, externalReference: orc.id } });
      if (!pag?.id) return null;
      criado = pag.id;
      const qrd = await asaas(`/payments/${pag.id}/pixQrCode`);
      if (!qrd?.payload) throw new Error('o Asaas não devolveu o QR code');
      const { error: e2 } = await admin.from('orcamento_pix_estatico').insert({ orcamento_id: orc.id, valor: v, asaas_qr_id: pag.id, payload: qrd.payload, descricao, expira_em: vence.toISOString() });
      if (e2) throw new Error(e2.message);
      return qrd.payload;
    } catch (e) {
      console.error('[pix dinamico] usando estático:', e?.message);
      if (criado) await asaas(`/payments/${criado}`, { method: 'DELETE' }).catch(() => {}); // cobrança que não ficou registrada aqui não pode ficar viva lá
      const antigo = (ativos || []).find((x) => Math.abs(Number(x.valor) - v) < 0.005 && (!x.expira_em || new Date(x.expira_em) > agora));
      if (antigo) return antigo.payload;
    }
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
