import Link from 'next/link';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { Cascata, BarrasMensais } from '@/components/Graficos';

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

  const cascata = f.qtd ? [
    { nome: 'Cliente paga', de: 0, ate: f.receita, cor: '#182F50', rotulo: fmtBRL(f.receita) },
    { nome: 'Prestador', de: f.receita, ate: f.receita - f.prestador, cor: '#8A9088', rotulo: `− ${fmtBRL(f.prestador)}` },
    { nome: 'Margem bruta', de: 0, ate: f.margem, cor: '#3B6B8C', rotulo: fmtBRL(f.margem) },
    { nome: `Imobiliária ${rotPct(f.pctImob)}`, de: f.margem, ate: f.margem - f.imob, cor: '#B8862E', rotulo: `− ${fmtBRL(f.imob)}` },
    { nome: `Equipe ${rotPct(f.pctEquipe)}`, de: f.margem - f.imob, ate: f.margem - f.imob - f.equipe, cor: '#D9A441', rotulo: `− ${fmtBRL(f.equipe)}` },
    { nome: 'Caixa livre', de: 0, ate: f.sobra, cor: f.sobra >= 0 ? '#3F7A5E' : '#C0392B', rotulo: fmtBRL(f.sobra) },
  ] : [];

  const centavos = f.receita > 0 ? [
    ['Prestador (mão de obra + material)', (f.prestador / f.receita) * 100, '#8A9088'],
    [`Comissão da imobiliária (${rotPct(f.pctImob)})`, (f.imob / f.receita) * 100, '#B8862E'],
    [`Comissão da equipe (${rotPct(f.pctEquipe)})`, (f.equipe / f.receita) * 100, '#D9A441'],
    ['Caixa livre (meu lucro)', (f.sobra / f.receita) * 100, f.sobra >= 0 ? '#3F7A5E' : '#C0392B'],
  ] : [];

  return (
    <div className="mb-6 space-y-4" data-analitico>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 className="font-slab text-xl font-bold text-marinho">Resultado{escopo ? ` — ${escopo}` : ''}</h2>
        <span className="text-xs text-marinho/55">Base: {f.qtd} orçamento(s) fechados (aprovados, em execução e finalizados)</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi rotulo="Faturamento fechado" valor={fmtBRL(f.receita)} sub={`ticket médio ${fmtBRL(f.ticket)}`} />
        <Kpi rotulo="Margem bruta" valor={fmtBRL(f.margem)} sub={`${pctTxt(f.margemPct)} do faturamento · custo do prestador ${fmtBRL(f.prestador)}`} />
        <Kpi rotulo="Comissões" valor={fmtBRL(f.imob + f.equipe)} sub={`imobiliária ${fmtBRL(f.imob)} · equipe ${fmtBRL(f.equipe)}`} />
        <Kpi destaque rotulo="Caixa livre (sobra)" valor={fmtBRL(f.sobra)} sub={`${pctTxt(f.sobraPct)} do faturamento · já realizado ${fmtBRL(f.sobraRealizada)}`} />
        <Kpi rotulo="A receber dos clientes" valor={fmtBRL(f.aReceber)} sub={`recebido ${fmtBRL(f.recebido)} de ${fmtBRL(f.receita)}`} tom={v.atraso.qtd > 0 ? 'erro' : null} />
        <Kpi rotulo="Taxa de aprovação" valor={v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'} sub={`${v.aprovados.qtd} aprovados de ${v.decididos} decididos`} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi rotulo="Esperando resposta" valor={fmtBRL(v.aguardando.valor)} sub={`${v.aguardando.qtd} orçamento(s)${v.aguardando.maisAntigoDias >= 8 ? ` · o mais antigo há ${v.aguardando.maisAntigoDias} dias` : ''}`} />
        <Kpi rotulo="Caixa livre potencial no funil" valor={fmtBRL(funil.sobra)} sub={`se todos os enviados fossem aprovados (margem bruta ${fmtBRL(funil.margem)})`} />
        <Kpi rotulo="A orçar (FixIn)" valor={fmtBRL(v.aOrcar.valor)} sub={`${v.aOrcar.qtd} orçamento(s)${v.aOrcar.semPreco ? ` · ${v.aOrcar.semPreco} sem preço` : ''}`} />
        <Kpi rotulo="Recusado (perdido)" valor={fmtBRL(v.recusados.valor)} sub={`${v.recusados.qtd} orçamento(s)`} />
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
        <Secao titulo="Do que o cliente paga até o seu caixa livre" nota="cascata dos fechados">
          {f.qtd ? <Cascata dados={cascata} altura={290} /> : <p className="text-sm text-marinho/50">Ainda não há orçamentos fechados neste filtro.</p>}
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
              <p className="text-xs text-marinho/50 mt-4">Margem bruta = o que não vai para o prestador. Caixa livre = margem bruta menos as duas comissões (calculadas sobre o total do orçamento).</p>
            </div>
          ) : <p className="text-sm text-marinho/50">Sem dados ainda.</p>}
        </Secao>
      </div>

      <Secao titulo="Evolução mensal" nota="por mês de aprovação, últimos 6 meses">
        <BarrasMensais dados={serie} series={[{ chave: 'faturamento', nome: 'Faturamento', cor: '#182F50' }, { chave: 'margem', nome: 'Margem bruta', cor: '#3B6B8C' }, { chave: 'caixa', nome: 'Caixa livre', cor: '#3F7A5E' }]} altura={250} />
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
