import { fmtDate } from '@/lib/format';

const dh = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const COR = { aprovado: 'bg-sucesso', recusado: 'bg-erro', rejeitado: 'bg-erro', concluida: 'bg-sucesso', pago: 'bg-sucesso' };
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// Linha do tempo do orçamento (servidor). `lt` vem de montarLinhaDoTempo().
export default function LinhaDoTempoOrcamento({ lt }) {
  if (!lt?.marcos?.length) return null;
  return (
    <div className="card rounded-xl p-4">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="text-xs uppercase tracking-wide text-marinho/50">Linha do tempo</div>
        <div className="text-xs text-marinho/60">{lt.encerrado ? 'Ciclo completo em' : 'Aberto há'} <b className="text-marinho">{plural(lt.totalDias, 'dia', 'dias')}</b></div>
      </div>

      {lt.decisao && (
        <div className="mb-4 text-sm rounded-lg bg-papel border border-linha px-3 py-2">
          <b>{lt.decisao.decisao === 'aprovado' ? 'Aprovado' : 'Recusado'}</b>
          {lt.decisao.quem ? <> por <b>{lt.decisao.quem}</b>{lt.decisao.papel ? <span className="text-marinho/60"> ({lt.decisao.papel})</span> : null}</> : <span className="text-marinho/60"> (quem aprovou não foi registrado)</span>}
          {' '}em {dh(lt.decisao.quando)}
        </div>
      )}

      <ol className="relative border-l-2 border-linha ml-2 space-y-4">
        {lt.marcos.map((m) => (
          <li key={m.id} className="pl-5 relative">
            <span className={`absolute -left-[7px] top-1.5 w-3 h-3 rounded-full ${COR[m.id] || 'bg-marinho'} ${m.emAndamento ? 'ring-4 ring-alerta/30' : ''}`} />
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-semibold text-marinho text-sm">{m.rotulo}</span>
              <span className="text-xs text-marinho/60">{dh(m.quando)}</span>
              {m.quem && <span className="text-xs text-marinho/60">· {m.quem}{m.papel ? ` (${m.papel})` : ''}</span>}
            </div>
            {m.dias != null && (
              <div className="text-xs mt-0.5 text-marinho/70">
                {m.emAndamento ? <b className="text-alerta">Está nesta etapa há {plural(m.dias, 'dia', 'dias')}</b> : <>{plural(m.dias, 'dia', 'dias')} até a próxima etapa</>}
              </div>
            )}
          </li>
        ))}
      </ol>

      {(lt.percentual != null || lt.previsao) && (
        <div className="mt-5 pt-4 border-t border-linha grid gap-4 sm:grid-cols-2">
          {lt.percentual != null && (
            <div>
              <div className="text-xs text-marinho/60 mb-1">Progresso da obra</div>
              <div className="h-2.5 rounded-full bg-papel border border-linha overflow-hidden"><div className="h-full bg-sucesso" style={{ width: `${Math.min(100, Math.max(0, lt.percentual))}%` }} /></div>
              <div className="text-sm font-semibold text-marinho mt-1">{lt.percentual}%</div>
            </div>
          )}
          {lt.previsao && (
            <div>
              <div className="text-xs text-marinho/60 mb-1">Previsão de entrega</div>
              <div className="text-sm font-semibold text-marinho">{fmtDate(lt.previsao)}</div>
              <div className="text-xs text-marinho/60">{lt.previsaoBase}</div>
              {lt.atrasoDias > 0 && <div className="text-xs font-semibold text-erro mt-0.5">Atrasado há {plural(lt.atrasoDias, 'dia', 'dias')}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
