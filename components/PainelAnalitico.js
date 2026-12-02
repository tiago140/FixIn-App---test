import Link from 'next/link';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { EvolucaoMensal } from '@/components/Graficos';

const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);
const rotPct = (arr) => (arr.length === 1 ? `${arr[0]}%` : 'variável');

function Kpi({ rotulo, valor, sub, destaque = false, tom = null }) {
  return (
    <div className={`rounded-lg p-4 border ${destaque ? 'bg-marinho text-white border-marinho' : 'bg-white border-linha'} shadow-sm`}>
      <div className={`text-[11px] font-semibold uppercase tracking-wide ${destaque ? 'text-white/70' : 'text-marinho/55'}`}>{rotulo}</div>
      <div className={`font-slab text-[26px] leading-tight font-bold mt-1 ${destaque ? 'text-white' : tom === 'erro' ? 'text-erro' : 'text-marinho'}`}>{valor}</div>
      {sub && <div className={`text-xs mt-1 ${destaque ? 'text-white/70' : 'text-marinho/55'}`}>{sub}</div>}
    </div>
  );
}

// Cascata horizontal: uma linha por etapa; a barra flutua de `de` até `ate` na escala do faturamento. Sem eixos, sem rótulos sobrepostos.
function CascataLinhas({ dados, max }) {
  const pc = (x) => `${Math.max(0, Math.min(100, (x / max) * 100))}%`;
  return (
    <div>
      <div className="grid grid-cols-[minmax(7.5rem,11rem)_1fr_minmax(8rem,10.5rem)] gap-x-3 text-[10.5px] uppercase tracking-wide text-marinho/45 pb-1.5 border-b border-linha">
        <span>Etapa</span>
        <span className="flex justify-between"><span>R$ 0</span><span>{fmtBRL(max)}</span></span>
        <span className="text-right">Valor · % do faturamento</span>
      </div>
      {dados.map((d, i) => {
        const ini = Math.min(d.de, d.ate), tam = Math.abs(d.ate - d.de);
        return (
          <div key={d.nome} className={`grid grid-cols-[minmax(7.5rem,11rem)_1fr_minmax(8rem,10.5rem)] gap-x-3 items-center py-2.5 ${d.destaque ? 'bg-papel -mx-2 px-2 rounded' : ''} ${i ? 'border-t border-linha/70' : ''}`}>
            <span className={`text-sm leading-tight ${d.total ? 'font-semibold text-marinho' : 'text-marinho/80'}`}>{d.nome}{d.nota && <span className="block text-[11px] font-normal text-marinho/50">{d.nota}</span>}</span>
            <div className="relative h-6 rounded-sm" style={{ background: 'repeating-linear-gradient(90deg, transparent 0, transparent calc(25% - 1px), #ECEDE6 calc(25% - 1px), #ECEDE6 25%)' }}>
              <div className="absolute top-0.5 bottom-0.5 rounded-[3px]" style={{ left: pc(ini), width: `max(3px, ${pc(tam)})`, background: d.cor }} />
            </div>
            <span className="text-right font-mono text-sm whitespace-nowrap"><b className={d.total ? 'text-marinho' : 'text-marinho/80'}>{d.rotulo}</b> <span className="text-[11px] text-marinho/50">· {d.sub}</span></span>
          </div>
        );
      })}
    </div>
  );
}

function Secao({ titulo, nota, children, className = '' }) {
  return (
    <section className={`bg-white border border-linha rounded-lg shadow-sm ${className}`}>
      <header className="px-5 py-3 border-b border-linha flex items-baseline justify-between gap-3 flex-wrap">
        <h3 className="font-slab text-[15px] font-bold text-marinho">{titulo}</h3>
        {nota && <span className="text-xs text-marinho/50">{nota}</span>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

// Painel analítico do dono: faturamento, margem real, comissões e caixa livre.
export default function PainelAnalitico({ orcamentos, escopo = null, agora = new Date() }) {
  const lista = orcamentos || [];
  const f = resumoFechados(lista);
  const funil = potencialFunil(lista);
  const v = visaoDoTodo(lista, agora);
  const serie = serieMensal(lista, agora);
  const imobs = porImobiliaria(lista);

  const pf = (x) => (f.receita > 0 ? `${((x / f.receita) * 100).toFixed(1).replace('.', ',')}%` : '—');
  const neg = (x) => `− ${fmtBRL(x)}`;
  const cascata = f.qtd ? [
    { nome: 'Cliente paga', de: 0, ate: f.receita, cor: '#182F50', rotulo: fmtBRL(f.receita), sub: '100%', total: true },
    { nome: 'Prestador', nota: 'mão de obra + material', de: f.receita, ate: f.receita - f.prestador, cor: '#A9AEA3', rotulo: neg(f.prestador), sub: pf(f.prestador) },
    { nome: 'Margem bruta', de: 0, ate: f.margem, cor: '#3B6B8C', rotulo: fmtBRL(f.margem), sub: pf(f.margem), total: true },
    { nome: 'Imobiliária', nota: `${rotPct(f.pctImob)} do total`, de: f.margem, ate: f.lucroAntes, cor: '#D4A24C', rotulo: neg(f.imob), sub: pf(f.imob) },
    { nome: 'Lucro antes da equipe', de: 0, ate: f.lucroAntes, cor: '#5E8FB0', rotulo: fmtBRL(f.lucroAntes), sub: pf(f.lucroAntes), total: true },
    { nome: 'Minha equipe', nota: `${rotPct(f.pctEquipe)} do lucro`, de: f.lucroAntes, ate: f.sobra, cor: '#E3BE78', rotulo: neg(f.equipe), sub: pf(f.equipe) },
    { nome: 'Caixa livre', nota: 'o que sobra para mim', de: 0, ate: f.sobra, cor: f.sobra >= 0 ? '#3F7A5E' : '#C0392B', rotulo: fmtBRL(f.sobra), sub: pf(f.sobra), total: true, destaque: true },
  ] : [];

  const centavos = f.receita > 0 ? [
    ['Prestador (mão de obra + material)', (f.prestador / f.receita) * 100, '#8A9088'],
    [`Comissão da imobiliária (${rotPct(f.pctImob)})`, (f.imob / f.receita) * 100, '#B8862E'],
    [`Comissão da equipe (${rotPct(f.pctEquipe)} do lucro)`, (f.equipe / f.receita) * 100, '#D9A441'],
    ['Caixa livre (meu lucro)', (f.sobra / f.receita) * 100, f.sobra >= 0 ? '#3F7A5E' : '#C0392B'],
  ] : [];

  return (
    <div className="mb-6 space-y-4" data-analitico>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 className="font-slab text-xl font-bold text-marinho">Resultado{escopo ? ` — ${escopo}` : ''}</h2>
        <span className="text-xs text-marinho/55">Base: {f.qtd} orçamento(s) fechados (aprovados, em execução e finalizados)</span>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-4" data-resultado>
        <div className="rounded-lg bg-marinho text-white p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-widest text-white/65">Caixa livre · lucro líquido do fechado</div>
            <div className={`font-slab text-[44px] leading-none font-bold mt-3 ${f.sobra < 0 ? 'text-red-300' : ''}`}>{fmtBRL(f.sobra)}</div>
            <div className="mt-3 text-sm text-white/80">{pctTxt(f.sobraPct)} de margem líquida sobre {fmtBRL(f.receita)} faturados</div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4 pt-4 border-t border-white/15">
            <div><div className="text-[11px] uppercase tracking-wide text-white/60">Já realizado</div><div className="font-mono text-lg font-semibold">{fmtBRL(f.sobraRealizada)}</div><div className="text-[11px] text-white/60">proporcional ao já recebido</div></div>
            <div><div className="text-[11px] uppercase tracking-wide text-white/60">A realizar</div><div className="font-mono text-lg font-semibold">{fmtBRL(f.sobraAReceber)}</div><div className="text-[11px] text-white/60">quando o cliente pagar o resto</div></div>
          </div>
        </div>
        <Secao titulo="Demonstrativo de resultado" nota={`${f.qtd} orçamento(s) fechados`}>
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] uppercase tracking-wide text-marinho/50 border-b border-linha"><th className="text-left font-semibold pb-2"> </th><th className="text-right font-semibold pb-2">Valor</th><th className="text-right font-semibold pb-2 w-24">% do fat.</th></tr></thead>
            <tbody>
              {[
                ['Faturamento (cliente paga)', f.receita, 'total'],
                ['(−) Prestador: mão de obra + material', -f.prestador, 'ded'],
                ['(=) Margem bruta', f.margem, 'sub'],
                [`(−) Comissão da imobiliária (${rotPct(f.pctImob)} do total)`, -f.imob, 'ded'],
                ['(=) Lucro líquido antes da equipe', f.lucroAntes, 'sub'],
                [`(−) Comissão da minha equipe (${rotPct(f.pctEquipe)} do lucro líquido)`, -f.equipe, 'ded'],
                ['(=) Caixa livre', f.sobra, 'fim'],
              ].map(([n, val, t]) => (
                <tr key={n} className={`${t === 'sub' ? 'bg-papel font-semibold' : ''} ${t === 'fim' ? 'border-t-2 border-marinho/40 font-bold text-base' : 'border-b border-linha/70'}`}>
                  <td className={`py-2.5 pl-1 ${t === 'ded' ? 'text-marinho/75' : 'text-marinho'}`}>{n}</td>
                  <td className={`py-2.5 text-right font-mono ${t === 'fim' ? (f.sobra >= 0 ? 'text-sucesso' : 'text-erro') : val < 0 ? 'text-marinho/75' : 'text-marinho'}`}>{val < 0 ? `− ${fmtBRL(-val)}` : fmtBRL(val)}</td>
                  <td className="py-2.5 text-right font-mono text-marinho/60">{f.receita > 0 ? `${((Math.abs(val) / f.receita) * 100).toFixed(1).replace('.', ',')}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Secao>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi rotulo="A receber dos clientes" valor={fmtBRL(f.aReceber)} sub={`recebido ${fmtBRL(f.recebido)} de ${fmtBRL(f.receita)}`} tom={v.atraso.qtd > 0 ? 'erro' : null} />
        <Kpi rotulo="Ticket médio" valor={fmtBRL(f.ticket)} sub={`margem bruta média ${pctTxt(f.margemPct)}`} />
        <Kpi rotulo="Taxa de aprovação" valor={v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'} sub={`${v.aprovados.qtd} aprovados de ${v.decididos} decididos`} />
        <Kpi rotulo="Comissões a pagar" valor={fmtBRL(f.imob + f.equipe)} sub={`imobiliária ${fmtBRL(f.imob)} · equipe ${fmtBRL(f.equipe)}`} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi rotulo="Esperando resposta" valor={fmtBRL(v.aguardando.valor)} sub={`${v.aguardando.qtd} orçamento(s)${v.aguardando.maisAntigoDias >= 8 ? ` · o mais antigo há ${v.aguardando.maisAntigoDias} dias` : ''}`} />
        <Kpi rotulo="Caixa livre potencial no funil" valor={fmtBRL(funil.sobra)} sub={`se todos os enviados fossem aprovados (margem bruta ${fmtBRL(funil.margem)})`} />
        <Kpi rotulo="A orçar (FixIn)" valor={fmtBRL(v.aOrcar.valor)} sub={`${v.aOrcar.qtd} orçamento(s)${v.aOrcar.semPreco ? ` · ${v.aOrcar.semPreco} sem preço` : ''}`} />
        <Kpi rotulo="Recusado (perdido)" valor={fmtBRL(v.recusados.valor)} sub={`${v.recusados.qtd} orçamento(s)`} />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
        <Secao titulo="Do que o cliente paga até o seu caixa livre" nota="cascata dos fechados">
          {f.qtd ? <CascataLinhas dados={cascata} max={f.receita || 1} /> : <p className="text-sm text-marinho/50">Ainda não há orçamentos fechados neste filtro.</p>}
        </Secao>
        <Secao titulo="Para cada R$ 100 que o cliente paga" nota="composição">
          {centavos.length ? (
            <div>
              <div className="flex h-4 rounded overflow-hidden mb-4">{centavos.map(([n, p, c]) => <div key={n} title={`${n}: ${pctTxt(p)}`} style={{ width: `${Math.max(0, p)}%`, background: c }} />)}</div>
              <ul className="space-y-2.5">
                {centavos.map(([n, p, c], i) => (
                  <li key={n} className={`flex items-center gap-2 text-sm ${i === 3 ? 'pt-2.5 border-t border-linha font-bold' : ''}`}>
                    <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: c }} />
                    <span className="flex-1 text-marinho/85">{n}</span>
                    <span className="font-mono text-marinho whitespace-nowrap">R$ {p.toFixed(2).replace('.', ',')}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-marinho/50 mt-4">Margem bruta = o que não vai para o prestador. A comissão da imobiliária é sobre o total do orçamento. A da equipe é sobre o lucro que sobra depois do prestador e da imobiliária. Caixa livre = lucro menos a comissão da equipe.</p>
            </div>
          ) : <p className="text-sm text-marinho/50">Sem dados ainda.</p>}
        </Secao>
      </div>

      <Secao titulo="Evolução mensal" nota="por mês de aprovação, últimos 6 meses">
        <EvolucaoMensal dados={serie} altura={280} />
      </Secao>

      {!escopo && imobs.length > 1 && (
        <Secao titulo="Desempenho por imobiliária" nota="clique para filtrar · ordenado por caixa livre">
          <div className="overflow-x-auto -mx-5">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-marinho/55 border-b border-linha">
                  <th className="text-left font-semibold px-5 pb-2">Imobiliária</th>
                  <th className="text-right font-semibold px-2 pb-2">Fechados</th>
                  <th className="text-right font-semibold px-2 pb-2">Faturamento</th>
                  <th className="text-right font-semibold px-2 pb-2">Prestador</th>
                  <th className="text-right font-semibold px-2 pb-2">Margem bruta</th>
                  <th className="text-right font-semibold px-2 pb-2">Margem %</th>
                  <th className="text-right font-semibold px-2 pb-2">Comissões</th>
                  <th className="text-right font-semibold px-2 pb-2">Caixa livre</th>
                  <th className="text-right font-semibold px-5 pb-2">Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {imobs.map((x) => (
                  <tr key={x.id} className="border-b border-linha/70 hover:bg-papel">
                    <td className="px-5 py-2.5"><Link href={`?cliente=${x.id}`} className="font-semibold text-marinho hover:underline">{x.nome}</Link></td>
                    <td className="px-2 py-2.5 text-right font-mono">{x.qtd}</td>
                    <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(x.receita)}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-marinho/70">{fmtBRL(x.prestador)}</td>
                    <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(x.margem)}</td>
                    <td className="px-2 py-2.5 text-right font-mono">{pctTxt(x.margemPct)}</td>
                    <td className="px-2 py-2.5 text-right font-mono text-marinho/70">{fmtBRL(x.imob + x.equipe)}</td>
                    <td className={`px-2 py-2.5 text-right font-mono font-bold ${x.sobra >= 0 ? 'text-sucesso' : 'text-erro'}`}>{fmtBRL(x.sobra)}</td>
                    <td className="px-5 py-2.5 text-right font-mono">{x.taxa != null ? `${x.taxa}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-marinho bg-papel">
                  <td className="px-5 py-2.5">Total</td>
                  <td className="px-2 py-2.5 text-right font-mono">{f.qtd}</td>
                  <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(f.receita)}</td>
                  <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(f.prestador)}</td>
                  <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(f.margem)}</td>
                  <td className="px-2 py-2.5 text-right font-mono">{pctTxt(f.margemPct)}</td>
                  <td className="px-2 py-2.5 text-right font-mono">{fmtBRL(f.imob + f.equipe)}</td>
                  <td className={`px-2 py-2.5 text-right font-mono ${f.sobra >= 0 ? 'text-sucesso' : 'text-erro'}`}>{fmtBRL(f.sobra)}</td>
                  <td className="px-5 py-2.5 text-right font-mono">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Secao>
      )}
    </div>
  );
}
