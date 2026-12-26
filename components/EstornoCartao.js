import { STATUS_ESTORNO, COR_ESTORNO, PIX_TIPOS } from '@/lib/estornos';
import { fmtBRL, fmtDataHoraSP } from '@/lib/format';
import { Linha } from '@/components/Lista';

// Um pedido de estorno na lista. Usado pela imobiliária (só leitura) e pela FixIn (com ações em `children`).
export default function EstornoCartao({ e, mostrarImobiliaria = false, mostrarPix = true, children }) {
  const st = STATUS_ESTORNO[e.status] || STATUS_ESTORNO.solicitado;
  return (
    <Linha titulo={e.endereco || e.numero} sub={`${e.numero}, pedido em ${fmtDataHoraSP(e.criado_em)}${e.solicitado_por ? ` por ${e.solicitado_por}` : ''}`}
      quem={(mostrarImobiliaria && e.clientes?.nome_empresa) || ''} info={<span className={`font-semibold ${COR_ESTORNO[st.cor]}`}>{st.rotulo}</span>} valor={fmtBRL(e.valor)}>
      <div className="pb-5 text-sm text-marinho space-y-1.5 max-w-3xl">
        <p><b className="font-semibold">Motivo:</b> {e.motivo}</p>
        {mostrarPix && <p><b className="font-semibold">Quem recebe:</b> {e.favorecido}{e.documento ? ` (${e.documento})` : ''}, Pix {PIX_TIPOS[e.pix_tipo] || ''} <span className="break-all">{e.pix_chave}</span></p>}
        {e.resposta && <p className={e.status === 'recusado' ? 'text-erro' : ''}><b className="font-semibold">Resposta da FixIn:</b> {e.resposta}</p>}
        {!children && <p className="text-marinho/75">{st.dica}</p>}
        {children}
      </div>
    </Linha>
  );
}
