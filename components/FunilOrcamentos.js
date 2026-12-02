import { Hourglass, PencilRuler, CheckCircle2, XCircle, AlertTriangle, Clock } from 'lucide-react';
import AlvoRolagem from '@/components/AlvoRolagem';
import { Rosca } from '@/components/Graficos';
import { fmtBRL } from '@/lib/format';
import { SITUACOES, FAIXAS_ESPERA, resumoPorSituacao, visaoDoTodo } from '@/lib/painel';

const TONS_ESPERA = ['#3B6B8C', '#B8862E', '#D9822B', '#C0392B'];

// "O todo": quantos orçamentos E quanto dinheiro em cada situação — o que está esperando resposta, o que ainda vai ser orçado,
// o que foi fechado e o que foi recusado. Cada linha clica e leva à lista abaixo, destacando os orçamentos que entram na conta.
// veValores = false (operacional da imobiliária): só quantidades, nenhum R$.
export default function FunilOrcamentos({ orcamentos, papel = 'master', veValores = true, agora = new Date(), escopo = null }) {
  const lista = orcamentos || [];
  if (lista.length === 0) return null;
  const v = visaoDoTodo(lista, agora);
  const linhas = resumoPorSituacao(lista);
  const master = papel === 'master';
  const totalValor = v.total.valor;

  const tituloBase = master ? 'O todo: onde está o dinheiro' : veValores ? 'Seus orçamentos: situação e valores' : 'Seus orçamentos por situação';
  const titulo = escopo ? `${tituloBase} — ${escopo}` : tituloBase;

  const rotulosCartao = master
    ? { espera: 'Esperando resposta da imobiliária', orcar: 'A orçar (FixIn)', fechado: 'Fechado (aprovado)', recusado: 'Recusado (perdido)' }
    : { espera: 'Esperando a sua resposta', orcar: 'A FixIn está orçando', fechado: 'Aprovado', recusado: 'Recusado' };


  return (
    <section className="mb-6" aria-label={titulo} data-funil>
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
        <h2 className="font-slab text-xl font-bold text-marinho">{titulo}</h2>
        <span className="text-sm text-marinho/60">
          {v.total.qtd} orçamento(s){veValores ? <> · valor total <b className="text-marinho">{fmtBRL(totalValor)}</b></> : null}
        </span>
      </div>

      {veValores && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
            <Cartao alvo="st-enviado" n={v.aguardando.qtd} cor="#3B6B8C" icone={Hourglass} titulo={rotulosCartao.espera} valor={fmtBRL(v.aguardando.valor)} destaque
              linhas={[`${v.aguardando.qtd} orçamento(s)`, v.aguardando.maisAntigoDias >= 8 ? `⚠ o mais antigo espera há ${v.aguardando.maisAntigoDias} dias` : null]} />
            <Cartao alvo="aorcar" n={v.aOrcar.qtd} cor="#B8862E" icone={PencilRuler} titulo={rotulosCartao.orcar} valor={fmtBRL(v.aOrcar.valor)}
              linhas={[`${v.aOrcar.qtd} orçamento(s)`, v.aOrcar.semPreco > 0 ? `${v.aOrcar.semPreco} ainda sem preço` : null]} />
            <Cartao alvo="aprovado" n={v.aprovados.qtd} cor="#3F7A5E" icone={CheckCircle2} titulo={rotulosCartao.fechado} valor={fmtBRL(v.aprovados.valor)}
              linhas={[`${v.aprovados.qtd} orçamento(s)`, `Recebido ${fmtBRL(v.aprovados.recebido)} · A receber ${fmtBRL(v.aprovados.aReceber)}`]} />
            <Cartao alvo="st-rejeitado" n={v.recusados.qtd} cor="#A63A2D" icone={XCircle} titulo={rotulosCartao.recusado} valor={fmtBRL(v.recusados.valor)}
              linhas={[`${v.recusados.qtd} orçamento(s)`, v.taxaAprovacao !== null ? `Taxa de aprovação ${v.taxaAprovacao}% (${v.aprovados.qtd} de ${v.decididos} decididos)` : null]} />
          </div>
        </>
      )}

      {veValores && master && (() => {
        const aprov = lista.filter((o) => ['aprovado', 'em_execucao', 'finalizado'].includes(o.status));
        if (!aprov.length) return null;
        const pct = (o, k, pad) => (o[k] != null ? Number(o[k]) : pad);
        const soma = (k, pad, base) => aprov.reduce((a, o) => a + ((base(o) * pct(o, k, pad)) / 100), 0);
        const rot = (k, pad) => { const u = [...new Set(aprov.map((o) => pct(o, k, pad)))]; return u.length === 1 ? `${u[0]}%` : 'percentuais variados'; };
        const cheio = (o) => Number(o.total) || 0;
        const pago = (o) => Math.min(Number(o.valor_pago) || 0, Number(o.total) || 0);
        const blocos = [
          ['Comissão da imobiliária', rot('comissao_percentual', 10), soma('comissao_percentual', 10, cheio), soma('comissao_percentual', 10, pago)],
          ['Comissão da minha equipe', rot('comissao_equipe_percentual', 10), soma('comissao_equipe_percentual', 10, cheio), soma('comissao_equipe_percentual', 10, pago)],
        ];
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4" data-comissoes>
            {blocos.map(([nome, p, devida, jaRecebida]) => (
              <div key={nome} className="bg-white border border-linha rounded-lg p-4 shadow-sm" style={{ borderLeft: '4px solid #5A6459' }}>
                <div className="text-[11px] font-bold text-marinho/60 uppercase tracking-wide">{nome} · {p}</div>
                <div className="font-slab text-2xl leading-tight font-bold text-marinho mt-1">{fmtBRL(devida)}</div>
                <div className="text-xs text-marinho/60 mt-0.5">sobre os {aprov.length} orçamento(s) fechados · já sobre o recebido: {fmtBRL(jaRecebida)}</div>
              </div>
            ))}
          </div>
        );
      })()}

      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 mb-4 items-start">
      <div className="bg-white border border-linha rounded-xl overflow-hidden">
        {linhas.filter((l) => l.qtd > 0).map((l, i) => {
          const s = SITUACOES.find((x) => x.chave === l.chave);
          const linha = (
            <div data-situacao={l.chave} className={`grid ${veValores ? 'grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto]'} gap-x-5 px-4 py-3 ${i ? 'border-t border-linha' : ''} items-center hover:bg-papel`}>
              <span className="flex items-center gap-2.5 text-sm font-semibold text-marinho"><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: s.cor }} />{s.rotulo[master ? 'master' : 'imobiliaria']}</span>
              <span className="text-right font-mono font-bold text-marinho w-8">{l.qtd}</span>
              {veValores && <span className="text-right font-mono text-sm text-marinho/80 min-w-[5.5rem] whitespace-nowrap">{fmtBRL(l.valor)}{l.semPreco > 0 ? <>{' '}<span className="hidden sm:inline text-[11px] text-alerta">({l.semPreco} sem preço)</span></> : null}</span>}
            </div>
          );
          return (
            <AlvoRolagem key={l.chave} alvo={`st-${l.chave}`} n={l.qtd} dica={false} rotulo={`Ver ${l.qtd} orçamento(s): ${s.rotulo[master ? 'master' : 'imobiliaria']}`} className="rounded-none block">{linha}</AlvoRolagem>
          );
        })}
        {v.atraso.qtd > 0 && (
          <AlvoRolagem alvo="atraso" n={v.atraso.qtd} dica={false} rotulo={`Ver ${v.atraso.qtd} orçamento(s) com pagamento em atraso`} className="rounded-none block">
            <div data-situacao="atraso" className="flex items-center justify-between gap-3 px-4 py-2.5 border-t-2 border-erro/30 bg-erro/5 text-sm hover:bg-erro/10">
              <span className="flex items-center gap-2 font-semibold text-marinho"><AlertTriangle size={15} className="text-erro" /> Pagamento em atraso <span className="font-normal text-marinho/60">(já contados nos aprovados acima)</span></span>
              <span className="font-mono"><b>{v.atraso.qtd}</b>{veValores ? <> · falta receber <b>{fmtBRL(v.atraso.valor)}</b></> : null}</span>
            </div>
          </AlvoRolagem>
        )}
      </div>
      <div className="bg-white border border-linha rounded-xl p-5">
        <h3 className="font-semibold text-marinho mb-3">Distribuição {veValores ? 'por valor' : 'por quantidade'}</h3>
        <Rosca altura={170} formato={veValores ? 'brl' : 'num'} centroTitulo={veValores ? 'valor total' : 'orçamentos'}
          dados={linhas.filter((l) => l.qtd > 0).map((l) => ({ nome: SITUACOES.find((x) => x.chave === l.chave).rotulo[master ? 'master' : 'imobiliaria'], valor: veValores ? l.valor : l.qtd, cor: SITUACOES.find((x) => x.chave === l.chave).cor }))} />
      </div>
      </div>

      {v.aguardando.qtd > 0 && (
        <div className="bg-white border border-linha rounded-lg p-4" data-espera>
          <div className="flex items-center gap-2 text-sm font-semibold text-marinho mb-0.5"><Clock size={16} /> {master ? 'Parados esperando resposta da imobiliária' : 'Esperando a sua resposta'}: há quanto tempo?</div>
          <div className="text-xs text-marinho/50 mb-3">Desde a última atualização de cada orçamento.</div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {v.espera.map((f, i) => (
              <AlvoRolagem key={f.chave} alvo={`espera-${f.chave}`} n={f.qtd} dica={false} rotulo={`Ver ${f.qtd} orçamento(s) parados ${f.rotulo}`} className="block h-full">
                <div data-faixa={f.chave} className={`rounded-lg border p-3 h-full ${f.qtd === 0 ? 'opacity-50 border-linha' : 'border-linha'}`} style={{ borderTop: `4px solid ${TONS_ESPERA[i]}` }}>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-marinho/60">{f.rotulo}</div>
                  <div className="font-slab text-2xl font-bold text-marinho">{f.qtd}</div>
                  {veValores && <div className="text-xs font-mono text-marinho/70">{fmtBRL(f.valor)}</div>}
                </div>
              </AlvoRolagem>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Cartao({ alvo, n, cor, icone: Icone, titulo, valor, linhas = [], destaque = false }) {
  const corpo = (
    <div className={`bg-white border border-linha rounded-lg p-4 h-full shadow-sm ${destaque ? 'ring-1 ring-marinho/15' : ''}`} style={{ borderLeft: `4px solid ${cor}` }}>
      <div className="flex items-center gap-2 text-[11px] font-bold text-marinho/60 uppercase tracking-wide"><Icone size={15} style={{ color: cor }} /> {titulo}</div>
      <div className="font-slab text-[28px] leading-tight font-bold text-marinho mt-1">{valor}</div>
      {linhas.filter(Boolean).map((l, i) => <div key={i} className="text-xs text-marinho/60 mt-0.5">{l}</div>)}
    </div>
  );
  return <AlvoRolagem alvo={alvo} n={n} dica={false} rotulo={`Ver na lista abaixo: ${titulo}`} className="block h-full">{corpo}</AlvoRolagem>;
}
