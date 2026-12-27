// Central de atendimento (WhatsApp): regras da tela, sem rede e sem relógio próprio (quem chama passa o "agora").
// O servidor (supabase/functions/conecta) aplica as mesmas regras; aqui elas servem para a tela não oferecer o que seria recusado.
import { JANELA_H, assuntoPrest } from '../../supabase/functions/conecta/regras.ts';

export { ASSUNTOS_PREST, LIMITE_TEXTO, SETORES, assuntoPrest, camposDe, digitos } from '../../supabase/functions/conecta/regras.ts';
export const EU = 'Você';
export const NOME_ACESSO = { atendente: 'Atendente', gestor: 'Gestor do setor', admin: 'Administrador' };
export const ABAS = [['minhas', 'Minhas'], ['semdono', 'Sem dono'], ['equipe', 'Equipe'], ['prestador', 'Prestadores'], ['comercial', 'Comercial'], ['fora', 'Fora do assunto'], ['resolvidas', 'Resolvidas']];

export const comAssinatura = (texto, assinatura) => (assinatura ? `*${assinatura}:*\n${texto}` : texto);
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Tempo que resta para responder com texto livre: 24 h desde a última mensagem do cliente (regra da Meta). */
export function janelaRestante(c, agora) {
  const ultima = c.msgs.reduce((m, x) => (x.de === 'cliente' ? Math.max(m, x.em) : m), 0);
  return Math.max(0, ultima + JANELA_H * 3_600_000 - agora);
}

/** Minutos desde a primeira mensagem do cliente ainda sem resposta da equipe; null = nada esperando. */
export function esperaMin(c, agora) {
  if (c.resolvida || c.fora) return null;
  let desde = null;
  for (const m of c.msgs) {
    if (m.de === 'cliente') { if (!m.semResposta) desde ??= m.em; }
    else if (m.de === 'equipe' && !m.auto && m.estado !== 'falhou') desde = null;
  }
  return desde === null ? null : Math.max(0, Math.floor((agora - desde) / 60_000));
}

/** Por que não dá para escrever agora; null = pode. `modelo` = mensagem pronta aprovada pela Meta. */
export function impedimento(c, agora, modelo = false) {
  if (c.resolvida) return 'Conversa resolvida. Se o cliente escrever de novo, abre outra conversa.';
  if (!c.dono) return 'Assuma a conversa para responder.';
  if (c.dono !== EU) return `Quem está atendendo é ${c.dono}.`;
  if (modelo) return c.consentimento ? null : c.parou ? 'Este cliente pediu para parar. Só dá para responder se ele escrever.' : 'Este cliente ainda não autorizou receber mensagens da FixIn.';
  if (!c.msgs.some((m) => m.de === 'cliente')) return 'O cliente ainda não escreveu. Só dá para enviar uma mensagem pronta.';
  if (!janelaRestante(c, agora)) return 'Passaram 24 horas da última mensagem do cliente. Agora só dá para enviar uma mensagem pronta.';
  return null;
}

export const semResponsavel = (c) => !c.resolvida && !c.fora && !c.dono;
export const retornoAtrasado = (c, agora) => !c.resolvida && !!c.retorno && c.retorno.em <= agora;
export const ehPrestador = (c) => c.papel.trim().toLowerCase() === 'prestador';
/** Do que o prestador está falando: a última mensagem dele. */
export const assuntoDe = (c) => (ehPrestador(c) ? assuntoPrest(c.msgs.filter((m) => m.de === 'cliente').pop()?.texto ?? '') : null);
/** Cada conversa fica em uma aba só. */
export function abaDe(c) {
  if (c.resolvida) return 'resolvidas';
  if (c.fora) return 'fora';
  if (ehPrestador(c)) return 'prestador';
  if (c.setor === 'Comercial') return 'comercial';
  return !c.dono ? 'semdono' : c.dono === EU ? 'minhas' : 'equipe';
}
/** Urgente e retorno atrasado primeiro; depois quem espera há mais tempo; o resto, da mais recente para a mais antiga. */
export function emOrdem(lista, agora) {
  const ultima = (c) => c.msgs[c.msgs.length - 1]?.em ?? 0;
  const urgente = (c) => Number((!!c.urgente && esperaMin(c, agora) !== null) || retornoAtrasado(c, agora));
  return [...lista].sort((a, b) => urgente(b) - urgente(a) || (esperaMin(b, agora) ?? -1) - (esperaMin(a, agora) ?? -1) || ultima(b) - ultima(a));
}
export const daAba = (lista, aba) => lista.filter((c) => abaDe(c) === aba);

export function textoEspera(min) {
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${Math.floor(h / 24)} d`;
}

// ---------- configurações ----------
/** Passo a passo da ligação com a Meta. */
export const PASSOS = [
  { id: 'empresa', nome: 'Verificar a empresa na Meta', onde: 'Meta', ajuda: 'Conta empresarial da FixIn, com CNPJ, endereço e site. A Meta analisa e aprova.' },
  { id: 'app', nome: 'Criar a conta do WhatsApp da empresa', onde: 'Meta', ajuda: 'Fica dentro da conta empresarial. É ela que guarda o número e as mensagens prontas.' },
  { id: 'numero', nome: 'Cadastrar o número', onde: 'Meta', ajuda: 'Número só da FixIn, que receba SMS ou ligação para o código. Se já usa o WhatsApp comum, precisa sair dele antes.' },
  { id: 'nome', nome: 'Enviar o nome e a foto da empresa', onde: 'Meta', ajuda: 'O nome precisa ter relação com a FixIn e passa por análise.' },
  { id: 'pin', nome: 'Criar o PIN de 6 números', onde: 'Meta', ajuda: 'É a verificação em duas etapas do número. Guarde o PIN: a Meta pode pedir de novo.' },
  { id: 'pagamento', nome: 'Cadastrar a forma de pagamento', onde: 'Meta', ajuda: 'A Meta cobra as mensagens direto da empresa.' },
  { id: 'ligacao', nome: 'Ligar o número à central', onde: 'Programação', ajuda: 'Chave de acesso permanente e aviso de mensagens novas. A chave fica guardada no servidor e nunca aparece aqui.' },
  { id: 'modelos', nome: 'Aprovar as mensagens prontas', onde: 'Central', ajuda: 'Escritas em Mensagens prontas e aprovadas pela Meta.' },
];
export const numeroLigado = (cfg) => PASSOS.every((p) => cfg.passos.includes(p.id));

/** O que impede de salvar as configurações. */
export function problemasConfig(c) {
  const p = [];
  if (c.semana.some((h) => h && !(h.abre && h.fecha && h.abre < h.fecha))) p.push('Há um dia em que o horário de fechar não é depois do de abrir.');
  if (!(c.alertaMin >= 1)) p.push('O alerta de espera precisa ser de pelo menos 1 minuto.');
  if (c.devolverHoras !== null && !(c.devolverHoras >= 1)) p.push('O prazo para voltar à fila precisa ser de pelo menos 1 hora.');
  if (c.semana.some((h) => !h) && !c.avisoFora.trim()) p.push('Escreva a mensagem de fora do horário.');
  if (c.assinar && !c.meuNome.trim()) p.push('Escreva o seu nome para o cliente.');
  return p;
}

// ---------- visão geral ----------
/** Total de conversas e tempo de resposta (média pelo número de conversas) por pessoa, setor ou imobiliária. */
export function somarPor(h, campo) {
  const m = new Map();
  for (const x of h) {
    const a = m.get(x[campo]) ?? { n: 0, t: 0 };
    m.set(x[campo], { n: a.n + x.conversas, t: a.t + x.conversas * x.respostaMin });
  }
  return [...m].map(([nome, a]) => ({ nome, conversas: a.n, respostaMin: a.n ? Math.round(a.t / a.n) : 0 })).sort((a, b) => b.conversas - a.conversas);
}
/** Conta da Meta no Brasil: as respostas têm 1.000 grátis por mês. shortcut: tarifa fixa, conferir na Meta quando ela mudar o preço. */
export const GRATIS = 1000;
export const custoMes = (comuns, prontas) => (Math.max(0, comuns - GRATIS) + prontas) * 0.035;
