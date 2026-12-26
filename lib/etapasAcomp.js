// Etapas do acompanhamento (sem dependências de servidor: pode ser usado no navegador).
export const ETAPAS = [
  { id: 'aprovado', label: 'Aprovado', pct: 0 },
  { id: 'iniciada', label: 'Obra iniciada', pct: 10 },
  { id: 'em_execucao', label: 'Em execução', pct: 50 },
  { id: 'aguardando_material', label: 'Aguardando material', pct: null },
  { id: 'concluida', label: 'Concluída', pct: 100 },
];
export const ETAPA_LABEL = Object.fromEntries(ETAPAS.map((e) => [e.id, e.label]));
export const ETAPA_COR = {
  aprovado: 'text-info', iniciada: 'text-info', em_execucao: 'text-alerta',
  aguardando_material: 'text-erro', concluida: 'text-sucesso',
};
