import { emAberto, saldoAberto, vencido, somarDias } from './lancamentos.js';

const soma = (ls, f) => ls.reduce((a, l) => a + f(l), 0);

// Uma linha por obra: junta o que o cliente deve e o que se paga ao prestador. Conta sem orçamento vira linha própria.
export function agruparMovimento(lancamentos, comprovantes, hoje) {
  const grupos = new Map();
  for (const l of lancamentos || []) {
    const k = l.orcamento_id || l.id;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(l);
  }
  return [...grupos].map(([key, lancs]) => {
    const ativos = lancs.filter((l) => l.status !== 'cancelado');
    const recs = ativos.filter((l) => l.tipo === 'receber');
    const pags = ativos.filter((l) => l.tipo === 'pagar');
    const quitado = recs.length > 0 && recs.every((l) => l.status === 'pago');
    // conta quitada não pede mais conferência: comprovante que sobrou é do mesmo dinheiro
    const conferir = recs.length && !quitado ? (comprovantes || []).filter((c) => c.orcamento_id === key && !c.verificado) : [];
    const recVencido = recs.find((l) => vencido(l, hoje));
    const aprovado = pags.find((l) => l.status === 'aprovado');
    // Com cliente, o prestador só é liberado depois que ele paga. Sem cliente (aluguel, imposto), quando faltam até 7 dias.
    const liberar = pags.find((l) => l.status === 'previsto' && (recs.length ? quitado : l.vencimento <= somarDias(hoje, 7)));

    let passo = 'concluido', alvo = null;
    if (!ativos.length) passo = 'cancelado';
    else if (conferir.length) { passo = 'conferir'; alvo = recs[0]; }
    else if (aprovado) { passo = 'pagar'; alvo = aprovado; }
    else if (liberar) { passo = 'liberar'; alvo = liberar; }
    else if (recVencido) { passo = 'cobrar'; alvo = recVencido; }
    else if (ativos.some(emAberto)) passo = 'aguardar';

    const base = recs[0] || ativos[0] || lancs[0];
    const [num, ...resto] = String(base.descricao || '').replace(/^Orçamento\s*/, '').split(/\s+[—–]\s+/);
    return {
      key, lancs, recs, pags, conferir, passo, alvo,
      numero: base.orcamento_id && resto.length ? num : '',
      titulo: base.orcamento_id && resto.length ? resto.join(' — ') : base.descricao,
      total: soma(recs, (l) => Number(l.valor) || 0),
      recebido: soma(recs, (l) => Number(l.valor_pago) || 0),
      faltaReceber: soma(recs, saldoAberto),
      totalPagar: soma(pags, (l) => Number(l.valor) || 0),
      pago: soma(pags, (l) => Number(l.valor_pago) || 0),
      faltaPagar: soma(pags, saldoAberto),
      vencimento: ativos.filter(emAberto).map((l) => l.vencimento).sort()[0] || '',
    };
  }).sort((a, b) => (a.vencimento || '9').localeCompare(b.vencimento || '9'));
}

const porData = (tipo, falta) => (itens, hoje) => {
  const venc = (i) => i[tipo].filter(emAberto).map((l) => l.vencimento).sort()[0];
  const lista = itens.filter((i) => i[falta] > 0).map((i) => ({ item: i, valor: i[falta], vence: venc(i) })).sort((a, b) => a.vence.localeCompare(b.vence));
  const em7 = somarDias(hoje, 7), em30 = somarDias(hoje, 30);
  return [
    ['Já venceu', lista.filter((x) => x.vence < hoje)],
    ['Vence em até 7 dias', lista.filter((x) => x.vence >= hoje && x.vence <= em7)],
    ['Vence em até 30 dias', lista.filter((x) => x.vence > em7 && x.vence <= em30)],
    ['Vence depois', lista.filter((x) => x.vence > em30)],
  ];
};
const porPasso = (itens, ...passos) => itens.filter((i) => passos.includes(i.passo));
const comTotal = (i) => ({ item: i, valor: i.recs.length ? i.total : i.totalPagar, vence: i.vencimento });

// Cada fila devolve [título do grupo, linhas { item, valor, vence }]. Uma obra pode estar em "a receber" e em "a pagar".
export const FILAS = {
  resolver: (itens) => [
    ['Conferir se o dinheiro entrou', porPasso(itens, 'conferir').map((i) => ({ item: i, valor: i.conferir.reduce((a, c) => a + Number(c.valor || 0), 0), vence: i.vencimento }))],
    ['Liberar e pagar', porPasso(itens, 'liberar', 'pagar').map((i) => ({ item: i, valor: saldoAberto(i.alvo), vence: i.alvo.vencimento }))],
    ['Cobrar', porPasso(itens, 'cobrar').map((i) => ({ item: i, valor: i.faltaReceber, vence: i.alvo.vencimento }))],
  ],
  receber: porData('recs', 'faltaReceber'),
  pagar: porData('pags', 'faltaPagar'),
  tudo: (itens) => [
    ['Em aberto', itens.filter((i) => !['concluido', 'cancelado'].includes(i.passo)).map(comTotal)],
    ['Concluído', porPasso(itens, 'concluido').map(comTotal)],
    ['Cancelado', porPasso(itens, 'cancelado').map(comTotal)],
  ],
};

// Tudo o que está em aberto, do atraso mais antigo ao vencimento mais distante. Nada fica de fora.
export function porPrazo(lancamentos, hoje) {
  const d = (n) => somarDias(hoje, n);
  const faixas = [['Mais de 90 dias', '+90', d(-91)], ['61 a 90 dias', '61-90', d(-61)], ['31 a 60 dias', '31-60', d(-31)], ['Até 30 dias', '1-30', d(-1)], ['Próximos 7 dias', '7 dias', d(7)], ['8 a 30 dias', '8-30', d(30)], ['Depois', 'Depois', '9']]
    .map(([nome, curto, ate], n) => ({ nome, curto, ate, vencida: n < 4, entra: 0, sai: 0, qtd: 0 }));
  for (const l of (lancamentos || []).filter(emAberto)) {
    const f = faixas.find((x) => l.vencimento <= x.ate);
    f[l.tipo === 'receber' ? 'entra' : 'sai'] += saldoAberto(l);
    f.qtd += 1;
  }
  return faixas;
}

// Os maiores valores em aberto: quem deve (receber, por imobiliária) ou o que se deve (pagar, por conta). O resto vira uma linha só.
export function maiores(itens, tipo, hoje, limite = 5) {
  const lado = tipo === 'receber' ? 'recs' : 'pags', m = new Map();
  for (const i of itens) for (const l of i[lado].filter(emAberto)) {
    const nome = tipo === 'receber' ? l.clientes?.nome_empresa || 'Sem imobiliária' : i.titulo;
    const chave = tipo === 'receber' ? nome : i.key;
    const x = m.get(chave) || { chave, nome, valor: 0, vencido: 0 };
    x.valor += saldoAberto(l);
    if (vencido(l, hoje)) x.vencido += saldoAberto(l);
    m.set(chave, x);
  }
  const lista = [...m.values()].sort((a, b) => b.valor - a.valor);
  const resto = lista.slice(limite);
  return resto.length < 2 ? lista : [...lista.slice(0, limite), { chave: 'resto', nome: `Outras ${resto.length}`, valor: soma(resto, (x) => x.valor), vencido: soma(resto, (x) => x.vencido) }];
}

// Quanto deve ter no caixa nos próximos dias, partindo do saldo do Asaas. Cliente atrasado não conta (ninguém sabe quando paga),
// nem o prestador que só recebe depois dele. jaEntrou: { id da conta: valor } que já está no saldo mas ainda não teve baixa. `seAtrasados` é o mesmo caixa se todos os atrasados pagarem.
export function preverCaixa(lancamentos, saldo, hoje, jaEntrou = {}, dias = 30) {
  const falta = (l) => Math.max(0, saldoAberto(l) - (l.tipo === 'receber' && jaEntrou[l.id] || 0));
  const abertos = (lancamentos || []).filter((l) => emAberto(l) && falta(l) > 0), fim = somarDias(hoje, dias);
  const cliente = new Map();
  for (const l of abertos.filter((x) => x.tipo === 'receber' && x.orcamento_id)) if (!(cliente.get(l.orcamento_id) >= l.vencimento)) cliente.set(l.orcamento_id, l.vencimento);
  let atrasado = 0, presos = 0;
  const porDia = new Map();
  for (const l of abertos) {
    const v = falta(l), espera = l.tipo === 'pagar' ? cliente.get(l.orcamento_id) : null;
    if (l.tipo === 'receber' && l.vencimento < hoje) { atrasado += v; continue; }
    if (espera && espera < hoje) { presos += v; continue; }
    const data = [l.vencimento, espera || '', hoje].sort().at(-1);
    if (data > fim) continue;
    const d = porDia.get(data) || { data, entra: 0, sai: 0, nomes: [] };
    d[l.tipo === 'receber' ? 'entra' : 'sai'] += v;
    d.nomes.push(String(l.descricao || '').replace(/^Orçamento\s*/, '').split(/\s+[—–]\s+/).at(-1));
    porDia.set(data, d);
  }
  let atual = Number(saldo) || 0;
  const pontos = [...porDia.values()].sort((a, b) => a.data.localeCompare(b.data)).map((d) => ({ ...d, saldo: (atual = Math.round((atual + d.entra - d.sai) * 100) / 100) }));
  return { inicio: Number(saldo) || 0, fim: atual, data: fim, pontos, atrasado, seAtrasados: Math.round((atual + atrasado - presos) * 100) / 100 };
}

// Obras com dinheiro a receber e nenhum custo de prestador lançado: a sobra delas aparece maior do que é.
export const semCusto = (itens) => itens.filter((i) => i.faltaReceber > 0 && i.lancs[0].orcamento_id && !i.pags.length);
