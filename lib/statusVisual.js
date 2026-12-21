// Aparência de cada situação do orçamento. Mantém as cores já usadas no sistema (marinho, verde e tons de status).
export const ETAPAS_LINHA = ['Solicitado', 'Enviado', 'Aprovado', 'Em execução', 'Finalizado'];

// Em que ponto da linha do tempo o orçamento está (0 a 4). Recusado fica fora da linha (-1).
export function etapaAtual(status) {
  switch (status) {
    case 'pendente':
    case 'em_preparacao': return 0;
    case 'enviado': return 1;
    case 'aprovado': return 2;
    case 'em_execucao': return 3;
    case 'finalizado': return 4;
    default: return -1;
  }
}

// rotulo = como aparece para o dono; rotuloImob = como aparece para a imobiliária.
export const SITUACAO = {
  pendente:      { icone: 'Clock',         cor: '#8A5A00', rotulo: 'Pendente',       rotuloImob: 'Em análise pela FixIn' },
  em_preparacao: { icone: 'PencilRuler',   cor: '#8A5A00', rotulo: 'Em preparação',  rotuloImob: 'Em análise pela FixIn' },
  enviado:       { icone: 'Send',          cor: '#1D5FA8', rotulo: 'Enviado',        rotuloImob: 'Aguardando você' },
  aprovado:      { icone: 'CheckCircle2',  cor: '#17704A', rotulo: 'Aprovado',       rotuloImob: 'Aprovado' },
  em_execucao:   { icone: 'Wrench',        cor: '#0E6B7A', rotulo: 'Em execução',    rotuloImob: 'Em execução' },
  finalizado:    { icone: 'BadgeCheck',    cor: '#475569', rotulo: 'Finalizado',     rotuloImob: 'Finalizado' },
  rejeitado:     { icone: 'XCircle',       cor: '#B42318', rotulo: 'Recusado',       rotuloImob: 'Recusado' },
};

export const COR_ATRASO = '#B42318';

export const PAGAMENTO_TEXTO = {
  aguardando: 'Aguardando pagamento',
  entrada_paga: 'Entrada paga',
  pago_total: 'Pago integral',
};
