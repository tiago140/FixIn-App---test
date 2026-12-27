import { Linha } from '@/components/Lista';
import { fmtBRL, fmtDate } from '@/lib/format';
import { SITUACAO } from '@/lib/statusVisual';

// Uma linha por orçamento: endereço, de quem é, situação
// e (para quem pode ver valores) o total e quanto já foi pago.
export default function OrcamentoLinha({ o, basePath, mostrarCliente = false, veValores = false, papel = 'master' }) {
  const sit = SITUACAO[o.status] || SITUACAO.pendente;
  const rotulo = papel === 'imobiliaria' ? sit.rotuloImob : sit.rotulo;
  const emAtraso = !!o.em_atraso;
  const prestador = o.prestador_nome || o.prestadores?.nome;

  const aprovadoOuAdiante = ['aprovado', 'em_execucao', 'finalizado'].includes(o.status);
  const total = Number(o.total) || 0;
  const pago = Number(o.valor_pago) || 0;
  const pct = total > 0 ? Math.min(100, Math.round((pago / total) * 100)) : 0;

  // Só a equipe, e só o que pede atenção naquela etapa. O histórico completo está dentro do orçamento.
  const historia = [];
  if (papel === 'master' && o.tempo) {
    const t = o.tempo;
    if (o.status === 'enviado') historia.push(`Sem resposta há ${t.diasNaEtapa ?? 0} dia(s)`);
    else if (['aprovado', 'em_execucao'].includes(o.status)) {
      if (t.percentual != null) historia.push(`${t.percentual}% da obra`);
      if (t.previsao && !t.encerrado) historia.push(t.atrasoDias > 0 ? `entrega atrasada ${t.atrasoDias} dia(s)` : `entrega ${fmtDate(t.previsao)}`);
    } else if (t.decisao) historia.push(`${t.decisao.decisao === 'aprovado' ? 'Aprovado' : 'Recusado'} por ${t.decisao.quem || 'não registrado'} em ${fmtDate(t.decisao.quando)}`);
  }
  const empresa = mostrarCliente && o.clientes?.nome_empresa;

  return (
    <Linha href={`${basePath}/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${fmtDate(o.criado_em)}`}
      quem={<>{empresa && <span className="block">{empresa}</span>}{prestador && <span className="block text-xs">Prestador {prestador}</span>}{historia.length > 0 && <span className="block text-xs">{historia.join(', ')}</span>}</>}
      info={<span className={emAtraso ? 'font-semibold text-erro' : ''}>{emAtraso ? 'Pagamento em atraso' : rotulo}{veValores && aprovadoOuAdiante && total > 0 && <span className="block text-xs font-normal text-marinho/75">{pct}% pago</span>}</span>}
      valor={veValores && o.total != null ? fmtBRL(o.total) : undefined} />
  );
}
