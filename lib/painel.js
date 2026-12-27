import { estaAtrasado } from './format.js';

export const ESTAGIOS_APROVADO = ['aprovado', 'em_execucao', 'finalizado'];

// Há pagamento pendente? A visão da imobiliária já traz isso como sim/não (sem revelar valor);
// para o dono calculamos pelos valores.
export function temPendencia(o) {
  if (typeof o.pendente_pagamento === 'boolean') return o.pendente_pagamento;
  return ESTAGIOS_APROVADO.includes(o.status) && (Number(o.valor_pago) || 0) < (Number(o.total) || 0);
}

// ================= O TODO: onde está o dinheiro =================
// Aqui as situações são por STATUS (um orçamento aprovado com pagamento atrasado continua contado como aprovado;
// o atraso aparece à parte). Assim a soma das situações é sempre o total.
export const SITUACOES = [
  { chave: 'pendente', cor: '#D9A441', rotulo: { master: 'Novas solicitações', imobiliaria: 'Solicitados (a FixIn vai orçar)' } },
  { chave: 'em_preparacao', cor: '#8A5A00', rotulo: { master: 'Em análise pela FixIn', imobiliaria: 'Em análise pela FixIn' } },
  { chave: 'enviado', cor: '#1D5FA8', rotulo: { master: 'Aguardando aprovação da imobiliária', imobiliaria: 'Aguardando a sua aprovação' } },
  { chave: 'aprovado', cor: '#17704A', rotulo: { master: 'Aprovados (a iniciar)', imobiliaria: 'Aprovados (a iniciar)' } },
  { chave: 'em_execucao', cor: '#0E6B7A', rotulo: { master: 'Em execução', imobiliaria: 'Em execução' } },
  { chave: 'finalizado', cor: '#475569', rotulo: { master: 'Finalizados', imobiliaria: 'Finalizados' } },
  { chave: 'rejeitado', cor: '#B42318', rotulo: { master: 'Recusados', imobiliaria: 'Recusados' } },
];

const valorDe = (o) => Number(o.total) || 0;
const somar = (l) => l.reduce((a, o) => a + valorDe(o), 0);

// Quanto tempo cada orçamento "enviado" está parado esperando resposta (desde a última atualização dele).
export const FAIXAS_ESPERA = [
  { chave: 'a', rotulo: 'até 3 dias', max: 3 },
  { chave: 'b', rotulo: '4 a 7 dias', max: 7 },
  { chave: 'c', rotulo: '8 a 14 dias', max: 14 },
  { chave: 'd', rotulo: 'mais de 14 dias', max: Infinity },
];

export function diasParado(o, agora = new Date()) {
  const t = new Date(o.atualizado_em || o.criado_em).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((agora.getTime() - t) / 86400000));
}

export function faixaEspera(o, agora = new Date()) {
  if (o.status !== 'enviado') return null;
  const d = diasParado(o, agora);
  return FAIXAS_ESPERA.find((f) => d <= f.max).chave;
}

export function visaoDoTodo(lista, agora = new Date()) {
  const por = (st) => lista.filter((o) => st.includes(o.status));
  const aguardando = por(['enviado']);
  const aOrcar = por(['pendente', 'em_preparacao']);
  const aprovados = por(ESTAGIOS_APROVADO);
  const recusados = por(['rejeitado']);
  const comPendencia = aprovados.filter(temPendencia);
  const decididos = aprovados.length + recusados.length;
  const total = somar(lista);
  const espera = FAIXAS_ESPERA.map((f) => {
    const itens = aguardando.filter((o) => faixaEspera(o, agora) === f.chave);
    return { chave: f.chave, rotulo: f.rotulo, qtd: itens.length, valor: somar(itens) };
  });
  return {
    total: { qtd: lista.length, valor: total },
    aguardando: { qtd: aguardando.length, valor: somar(aguardando), maisAntigoDias: aguardando.reduce((m, o) => Math.max(m, diasParado(o, agora)), 0) },
    aOrcar: { qtd: aOrcar.length, valor: somar(aOrcar), semPreco: aOrcar.filter((o) => valorDe(o) === 0).length },
    aprovados: {
      qtd: aprovados.length, valor: somar(aprovados),
      recebido: aprovados.reduce((a, o) => a + (Number(o.valor_pago) || 0), 0),
      aReceber: comPendencia.reduce((a, o) => a + Math.max(0, valorDe(o) - (Number(o.valor_pago) || 0)), 0),
    },
    recusados: { qtd: recusados.length, valor: somar(recusados) },
    taxaAprovacao: decididos > 0 ? Math.round((aprovados.length / decididos) * 100) : null,
    decididos,
    atraso: { qtd: lista.filter(estaAtrasado).length, valor: lista.filter(estaAtrasado).reduce((a, o) => a + Math.max(0, valorDe(o) - (Number(o.valor_pago) || 0)), 0) },
    espera,
  };
}

// Painel da equipe: as situações agrupadas em seis linhas. O atraso repete orçamentos já aprovados, por isso vem à parte, em primeiro.
// Quem espera resposta aparece do mais antigo para o mais novo: é o que precisa de cobrança.
export function gruposDoPainel(lista, agora = new Date()) {
  const por = (...st) => lista.filter((o) => st.includes(o.status));
  const falta = (l) => l.reduce((a, o) => a + Math.max(0, valorDe(o) - (Number(o.valor_pago) || 0)), 0);
  const atraso = lista.filter(estaAtrasado), aOrcar = por('pendente', 'em_preparacao');
  const espera = por('enviado').sort((a, b) => diasParado(b, agora) - diasParado(a, agora));
  const parados = espera.filter((o) => diasParado(o, agora) > 14).length;
  return [
    { chave: 'atraso', aparte: true, rotulo: 'Pagamento em atraso', cor: 'var(--g-erro)', nota: 'o valor é o que falta receber', itens: atraso, valor: falta(atraso) },
    { chave: 'aorcar', rotulo: 'Para orçar', rotuloImob: 'A FixIn vai orçar', cor: 'var(--v2)', itens: aOrcar },
    { chave: 'aguardando', rotulo: 'Esperando a imobiliária', rotuloImob: 'Esperando você', cor: 'var(--v1)', nota: parados > 0 ? `${parados} há mais de 14 dias` : null, itens: espera },
    { chave: 'obra', rotulo: 'Em obra', cor: 'var(--v3)', itens: por('aprovado', 'em_execucao') },
    { chave: 'finalizado', rotulo: 'Finalizados', cor: 'var(--v4)', itens: por('finalizado') },
    { chave: 'rejeitado', rotulo: 'Recusados', cor: 'var(--vn)', itens: por('rejeitado') },
  ].map((g) => ({ valor: somar(g.itens), ...g }));
}

// Funil da equipe: cada etapa contém a seguinte.
export function funilDoPainel(lista) {
  const n = (...st) => lista.filter((o) => st.includes(o.status)).length;
  return [
    { nome: 'Pedidos', qtd: lista.length },
    { nome: 'Orçados', qtd: n('enviado', 'rejeitado', ...ESTAGIOS_APROVADO) },
    { nome: 'Aprovados', qtd: n(...ESTAGIOS_APROVADO) },
    { nome: 'Finalizados', qtd: n('finalizado') },
    { nome: 'Pagos', qtd: lista.filter((o) => o.status === 'finalizado' && !temPendencia(o)).length },
  ];
}
