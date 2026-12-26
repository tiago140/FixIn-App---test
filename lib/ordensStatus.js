// Status e rótulos das ordens de serviço (sem dependências de servidor: pode ir para o navegador).
export const STATUS_OS = {
  rascunho: { rotulo: 'Rascunho, enviar ao prestador', cor: 'text-alerta' },
  enviada: { rotulo: 'Aguardando aceite', cor: 'text-alerta' },
  aceita: { rotulo: 'Aceita, enviar valores', cor: 'text-[#174C86]' },
  recusada: { rotulo: 'Recusada', cor: 'text-erro' },
  orcada: { rotulo: 'Valores enviados', cor: 'text-[#174C86]' },
  aplicada: { rotulo: 'Em aprovação da imobiliária', cor: 'text-[#174C86]' },
  em_execucao: { rotulo: 'Em execução', cor: 'text-[#0A5460]' },
  conclusao_pendente: { rotulo: 'Conclusão em análise', cor: 'text-alerta' },
  aprovada: { rotulo: 'Concluída e aprovada', cor: 'text-sucesso' },
  reprovada: { rotulo: 'Reprovada, refazer', cor: 'text-erro' },
  paga: { rotulo: 'Paga', cor: 'text-sucesso' },
  cancelada: { rotulo: 'Cancelada', cor: 'text-marinho/75' },
};

export const ORIGEM_OS = { visita: 'Visita', chamado: 'Chamado', orcamento: 'Orçamento aprovado', avulsa: 'Avulsa' };

export function totalItensOS(itens) {
  return (itens || []).reduce((s, i) => s + (Number(i.mo) || 0) + (Number(i.ma) || 0), 0);
}
