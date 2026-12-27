// Dados do sistema ao lado da conversa. Lê com o login de quem atende: cada pessoa vê só o que o sistema já deixa ela ver
// (cobrança, por exemplo, só o dono), e nada é copiado para o banco da central.
import { precosFinais, ACRESCIMO_PADRAO, fmtBRL, fmtDate, fmtDataHoraSP, STATUS_LABEL } from '../format.js';
import { ETAPA_LABEL } from '../etapasAcomp.js';
import { STATUS_OS } from '../ordensStatus.js';
import { chaveDia } from '../fuso.js';
import { digitos, semAcento } from './regras.js';

export const URL_SISTEMA = 'https://app.fixinreformas.com';
/** Mesma regra de conecta.telefone: sem +55, sem zero na frente, celular sempre com o 9. */
const fone = (t) => { const d = digitos(String(t ?? '').replace(/^[^\d]*0+/, '')); return d.length === 10 && d[2] >= '6' ? `${d.slice(0, 2)}9${d.slice(2)}` : d; };
export const mesmoTelefone = (a, b) => !!fone(a) && fone(a) === fone(b);
const finalDe = (t) => `%${digitos(t).slice(-4)}`;
const ler = async (consulta) => { const { data, error } = await consulta; if (error) throw new Error('Não consegui ler o sistema agora.'); return data; };
const imovel = (x) => x.endereco || 'sem endereço';

/** Chamados do telefone e, se o contato já foi ligado a uma imobiliária, os orçamentos, obras e cobranças dela. */
export async function procurarNoSistema(sb, telefone, imob) {
  const [clientes, chamados, leads] = await Promise.all([
    ler(sb.from('clientes').select('id, nome_empresa').neq('ativo', false).order('nome_empresa').limit(1000)),
    ler(sb.from('chamados').select('id, numero, titulo, status, telefone_digitos').like('telefone_digitos', finalDe(telefone)).order('criado_em', { ascending: false }).limit(50)),
    ler(sb.from('leads_site').select('nome, imobiliaria, telefone').like('telefone', finalDe(telefone)).limit(50)),
  ]);
  const cliente = clientes.find((x) => x.nome_empresa && semAcento(x.nome_empresa).trim() === semAcento(imob).trim());
  const [orcamentos, cobrancas] = cliente ? await Promise.all([
    ler(sb.from('orcamentos').select('id, numero, endereco, status, acompanhamentos(etapa)').eq('cliente_id', cliente.id).not('status', 'in', '(finalizado,rejeitado)').order('atualizado_em', { ascending: false }).limit(8)),
    ler(sb.from('cobrancas').select('id, valor, vencimento, status, lancamentos!inner(descricao, cliente_id, orcamento_id)').eq('lancamentos.cliente_id', cliente.id).in('status', ['pendente', 'vencida']).order('vencimento').limit(8)),
  ]) : [[], []];
  return { imobiliarias: clientes.map((x) => x.nome_empresa).filter(Boolean), cliente, chamados: chamados.filter((x) => mesmoTelefone(x.telefone_digitos, telefone)).slice(0, 5), lead: leads.find((x) => mesmoTelefone(x.telefone, telefone)), orcamentos, cobrancas };
}
export const situacaoOrc = (o) => { const a = [].concat(o.acompanhamentos ?? [])[0]; return a ? `obra: ${(ETAPA_LABEL[a.etapa] ?? a.etapa).toLowerCase()}` : (STATUS_LABEL[o.status] ?? o.status).toLowerCase(); };
// sem valores nas respostas: no sistema, quem é operacional na imobiliária não vê dinheiro, e pelo telefone não dá para saber quem é
export const orcamentoTexto = (o) => `Orçamento ${o.numero}, ${imovel(o)}: ${situacaoOrc(o)}. Os detalhes estão no sistema: ${URL_SISTEMA}`;
export const cobrancaTexto = (c) => `Há uma cobrança em aberto (${c.lancamentos.descricao || 'serviço da FixIn'}), com vencimento em ${fmtDate(c.vencimento)}. O pagamento é feito pelo sistema: ${URL_SISTEMA}`;

// ---------- canal do prestador ----------
/** Só vale o telefone do cadastro. null = não é de prestador ativo. */
export async function lerPrestador(sb, telefone) {
  const p = (await ler(sb.from('prestadores').select('id, nome, telefone').neq('ativo', false).like('telefone', finalDe(telefone)).limit(200))).find((x) => mesmoTelefone(x.telefone, telefone));
  if (!p) return null;
  const hoje = chaveDia(new Date());
  const [visitas, ordens, pagamentos] = await Promise.all([
    ler(sb.from('visitas').select('id, endereco, data_hora, status').eq('prestador_id', p.id).neq('status', 'cancelada').gte('data_hora', `${hoje}T00:00:00-03:00`).order('data_hora').limit(15)),
    ler(sb.from('ordens_servico').select('id, numero, endereco, status, prazo_em, token_fotos, token_expira').eq('prestador_id', p.id).not('status', 'in', '(rascunho,paga,cancelada,recusada)').order('criado_em', { ascending: false }).limit(15)),
    ler(sb.from('pagamentos_prestador').select('id, valor, data_pagamento, status, ordens_servico(numero, endereco)').eq('prestador_id', p.id).order('criado_em', { ascending: false }).limit(5)),
  ]);
  return { ...p, visitas, ordens, pagamentos };
}
export const situacaoOS = (o) => (STATUS_OS[o.status]?.rotulo ?? o.status).toLowerCase();
export const ordemTexto = (o) => `Ordem ${o.numero}, ${imovel(o)}: ${situacaoOS(o)}${o.prazo_em ? `, prazo ${fmtDate(o.prazo_em)}` : ''}. Abra em ${URL_SISTEMA}/prestador/ordens/${o.id}`;
export const visitasTexto = (l) => (l.length ? `Suas próximas visitas:\n${l.map((v) => `${fmtDataHoraSP(v.data_hora)}: ${imovel(v)}${v.status === 'pendente' ? ' (a confirmar)' : ''}`).join('\n')}` : 'Você não tem visita marcada nos próximos dias.');
export const situacaoPag = (p) => (p.status === 'confirmado' ? `pago em ${fmtDate(p.data_pagamento)}` : { falhou: 'com problema no Pix, em análise', cancelado: 'cancelado' }[p.status] ?? 'em processamento');
export const pagamentoTexto = (p) => `Pagamento da ordem ${p.ordens_servico?.numero ?? ''}: ${situacaoPag(p)}. O valor e o comprovante estão no seu acesso: ${URL_SISTEMA}/prestador/financeiro`;
export const linkFotos = (o, agora = Date.now()) => (o.token_fotos && (!o.token_expira || new Date(o.token_expira).getTime() > agora) ? `${URL_SISTEMA}/foto/${o.token_fotos}` : null);

// ---------- calculadora ----------
/** Itens parecidos em orçamentos já aprovados: todas as palavras precisam aparecer no serviço ou na descrição. */
export async function itensParecidos(sb, termo) {
  // os acentos viram "_" (qualquer letra) para achar com ou sem acento
  const palavras = termo.trim().split(/\s+/).map((p) => p.replace(/[^\p{L}\p{N}]/gu, '')).filter((p) => p.length > 2).slice(0, 4);
  if (!palavras.length) return [];
  let c = sb.from('orcamento_itens').select('servico, descricao, mo, ma, orcamentos!inner(status)').in('orcamentos.status', ['aprovado', 'em_execucao', 'finalizado']);
  for (const p of palavras) { const x = `%${p.replace(/[^a-z0-9]/gi, '_')}%`; c = c.or(`servico.ilike.${x},descricao.ilike.${x}`); }
  return (await ler(c.limit(500))).filter((x) => Number(x.mo) + Number(x.ma) > 0);
}
/** Faixa de preço pelo histórico: do quarto mais barato ao mais caro, já com margem e o custo de emissão. Menos de 3 itens = pouca base. */
export function faixaDePreco(itens, margem) {
  const v = itens.map((i) => { const [l] = precosFinais([i], margem, ACRESCIMO_PADRAO); return l.mo + l.ma; }).sort((a, b) => a - b);
  if (v.length < 3) return null;
  const q = (p) => v[Math.round((v.length - 1) * p)];
  return { de: q(.25), meio: q(.5), ate: q(.75), n: v.length };
}
export const faixaTexto = (termo, f) => `Estimativa inicial para ${termo.trim()}: ${f.de === f.ate ? `cerca de ${fmtBRL(f.de)}` : `entre ${fmtBRL(f.de)} e ${fmtBRL(f.ate)}`}. O valor certo sai no orçamento, depois de avaliar o imóvel.`;
