import { gerarPdfOrcamento } from './gerarPdfOrcamento';
import { nomeArquivoPdf } from './nomeArquivo';
import { fmtDate } from './format';

// Ordem de serviço em PDF, no mesmo desenho do orçamento. Mostra só os custos SEM margem (o que cabe ao prestador),
// nunca o preço cobrado da imobiliária. Por isso os campos são escolhidos um a um: nada do orçamento passa direto.
export async function gerarPdfPrestador(orcamento, prestador, itens) {
  const prazo = orcamento.prazo_em ? `até ${fmtDate(orcamento.prazo_em)}` : orcamento.prazo_execucao_dias ? `${orcamento.prazo_execucao_dias} dias corridos` : '—';
  return gerarPdfOrcamento(
    { numero: orcamento.numero_os || orcamento.numero, endereco: orcamento.endereco },
    null,
    (itens || []).map(({ ambiente, servico, descricao, mo, ma }) => ({ ambiente, servico, descricao, mo, ma })),
    {
      faixa: 'O R D E M   D E   S E R V I Ç O',
      titulo: tituloDaOrdem(orcamento.endereco),
      celulas: [['PRESTADOR', prestador?.nome || '—', 1.6], ['DATA', fmtDate(orcamento.data_orcamento), 0.9], ['PRAZO', prazo, 1.1]],
      linhas: [['CHAVES', orcamento.chaves], ['INSTRUÇÕES', orcamento.instrucoes]].filter(([, v]) => v),
      rotuloTotal: 'A PAGAR',
      nota: itens?.length ? 'Documento da FixIn para o prestador. Não envie à imobiliária nem ao cliente final.' : 'Ainda sem valores. Envie o valor de cada serviço pelo portal do prestador.',
    },
  );
}

// O arquivo é salvo com o endereço da obra.
export const nomeDaOrdem = (endereco) => nomeArquivoPdf({ endereco });
export const tituloDaOrdem = (endereco) => nomeDaOrdem(endereco).slice(0, -4);

export function cabecalhosPdf(nome) {
  const simples = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '-');
  return { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${simples}"; filename*=UTF-8''${encodeURIComponent(nome)}`, 'Cache-Control': 'private, no-store' };
}
