import { Linha } from '@/components/Lista';
import { fmtBRL, fmtDate } from '@/lib/format';
import { SITUACAO } from '@/lib/statusVisual';
import { temPendencia, faixaEspera } from '@/lib/painel';

// Uma linha por orçamento: endereço, de quem é, situação
// e (para quem pode ver valores) o total e quanto já foi pago. Mantém os mesmos marcadores data-kpi do cartão antigo,
// que o clique nos indicadores do topo usa para rolar e destacar.
export default function OrcamentoLinha({ o, basePath, mostrarCliente = false, veValores = false, papel = 'master' }) {
  const sit = SITUACAO[o.status] || SITUACAO.pendente;
  const rotulo = papel === 'imobiliaria' ? sit.rotuloImob : sit.rotulo;
  const emAtraso = !!o.em_atraso;
  const prestador = o.prestador_nome || o.prestadores?.nome;

  const aprovadoOuAdiante = ['aprovado', 'em_execucao', 'finalizado'].includes(o.status);
  const total = Number(o.total) || 0;
  const pago = Number(o.valor_pago) || 0;
  const pct = total > 0 ? Math.min(100, Math.round((pago / total) * 100)) : 0;

  const contas = ['criado'];
  if (aprovadoOuAdiante) contas.push('aprovado');
  if (o.status === 'em_execucao') contas.push('execucao');
  if (o.status === 'enviado') contas.push('aguardando');
  if (temPendencia(o)) contas.push('pendencia');
  if (emAtraso) contas.push('atraso');
  contas.push(`st-${o.status}`);
  if (['pendente', 'em_preparacao'].includes(o.status)) contas.push('aorcar');
  const espera = faixaEspera(o);
  if (espera) contas.push(`espera-${espera}`);

  // Só a equipe: quem decidiu, há quanto tempo está na etapa e a previsão de entrega.
  const historia = [];
  if (papel === 'master' && o.tempo) {
    const t = o.tempo;
    if (t.decisao) historia.push(`${t.decisao.decisao === 'aprovado' ? 'Aprovado' : 'Recusado'} por ${t.decisao.quem || 'não registrado'}${t.decisao.papel ? ` (${t.decisao.papel})` : ''} em ${fmtDate(t.decisao.quando)}`);
    else if (o.status === 'enviado') historia.push(`Sem resposta há ${t.diasNaEtapa ?? 0} dia(s)`);
    if (t.decisao && !t.encerrado && t.etapa && t.diasNaEtapa != null) historia.push(`${t.etapa} há ${t.diasNaEtapa} dia(s)`);
    if (o.status === 'finalizado') historia.push(`ciclo de ${t.totalDias} dia(s)`);
    if (t.percentual != null && ['aprovado', 'em_execucao'].includes(o.status)) historia.push(`${t.percentual}% da obra`);
    if (t.previsao && !t.encerrado) historia.push(t.atrasoDias > 0 ? `entrega prevista ${fmtDate(t.previsao)} (atrasada ${t.atrasoDias} dia(s))` : `entrega prevista ${fmtDate(t.previsao)}`);
  }
  const empresa = mostrarCliente && o.clientes?.nome_empresa;

  return (
    <Linha href={`${basePath}/${o.id}`} data-kpi={contas.join(' ')} titulo={o.endereco} sub={`${o.numero}, ${fmtDate(o.criado_em)}`}
      quem={<>{empresa && <span className="block">{empresa}</span>}{prestador && <span className="block text-xs">Prestador {prestador}</span>}{historia.length > 0 && <span className="block text-xs">{historia.join(', ')}</span>}</>}
      info={<span className={emAtraso ? 'font-semibold text-erro' : ''}>{emAtraso ? 'Pagamento em atraso' : rotulo}{veValores && aprovadoOuAdiante && total > 0 && <span className="block text-xs font-normal text-marinho/75">{pct}% pago</span>}</span>}
      valor={veValores && o.total != null ? fmtBRL(o.total) : undefined} />
  );
}
