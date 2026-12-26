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
    const conferir = recs.length ? (comprovantes || []).filter((c) => c.orcamento_id === key && !c.verificado) : [];
    const quitado = recs.length > 0 && recs.every((l) => l.status === 'pago');
    const atrasadas = ativos.filter((l) => vencido(l, hoje));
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
      atrasado: soma(atrasadas, saldoAberto),
      vencimento: ativos.filter(emAberto).map((l) => l.vencimento).sort()[0] || '',
    };
  }).sort((a, b) => (a.vencimento || '9').localeCompare(b.vencimento || '9'));
}

export const FILAS = {
  agir: (i) => ['conferir', 'pagar', 'liberar', 'cobrar'].includes(i.passo),
  atrasadas: (i) => i.atrasado > 0,
  receber: (i) => i.faltaReceber > 0,
  pagar: (i) => i.faltaPagar > 0,
  concluidas: (i) => i.passo === 'concluido',
  todas: () => true,
};

// Entra e sai nos próximos 30 dias, por semana. O que já venceu conta na primeira.
export function previsao30(lancamentos, hoje) {
  const semanas = [['Até 7 dias', 7], ['8 a 14 dias', 14], ['15 a 21 dias', 21], ['22 a 30 dias', 30]].map(([nome, dias]) => ({ nome, ate: somarDias(hoje, dias), entra: 0, sai: 0 }));
  for (const l of (lancamentos || []).filter(emAberto)) {
    const s = semanas.find((x) => l.vencimento <= x.ate);
    if (s) s[l.tipo === 'receber' ? 'entra' : 'sai'] += saldoAberto(l);
  }
  return semanas;
}
