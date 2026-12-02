import { fmtBRL } from '@/lib/format';
import { ESTAGIOS_APROVADO } from '@/lib/painel';

// Só para o administrador da imobiliária: a comissão DELA (percentual e valor sobre os orçamentos aprovados).
// Não mostra custo, margem nem nada da FixIn: a visão protegida só entrega o percentual da própria imobiliária.
export default function SuaComissao({ orcamentos }) {
  const fechados = (orcamentos || []).filter((o) => ESTAGIOS_APROVADO.includes(o.status) && o.comissao_percentual != null);
  if (!fechados.length) return null;
  const pcts = [...new Set(fechados.map((o) => Number(o.comissao_percentual)))];
  const rot = pcts.length === 1 ? `${pcts[0]}%` : 'percentuais variados';
  const total = fechados.reduce((a, o) => a + ((Number(o.total) || 0) * Number(o.comissao_percentual)) / 100, 0);
  const jaPago = fechados.reduce((a, o) => a + ((Math.min(Number(o.valor_pago) || 0, Number(o.total) || 0)) * Number(o.comissao_percentual)) / 100, 0);
  return (
    <section className="mb-6 bg-white border border-linha rounded-lg shadow-sm p-5 flex flex-wrap items-center gap-x-10 gap-y-3" style={{ borderLeft: '4px solid #3F7A5E' }} data-sua-comissao>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wide text-marinho/55">Sua comissão</div>
        <div className="font-slab text-4xl font-bold text-marinho leading-tight">{rot}</div>
        <div className="text-xs text-marinho/55">sobre o valor de cada orçamento aprovado</div>
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wide text-marinho/55">Nos {fechados.length} orçamento(s) aprovados</div>
        <div className="font-slab text-2xl font-bold text-marinho">{fmtBRL(total)}</div>
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wide text-marinho/55">Sobre o que o cliente já pagou</div>
        <div className="font-slab text-2xl font-bold text-sucesso">{fmtBRL(jaPago)}</div>
      </div>
    </section>
  );
}
