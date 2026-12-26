import Link from 'next/link';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { EvolucaoMensal } from '@/components/Graficos';
import { Conta } from '@/components/financeiro/Financeiro';
import { Grupo, Linha } from '@/components/Lista';
import SimuladorCaixa from '@/components/SimuladorCaixa';

const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);
const rotPct = (arr) => (arr.length === 1 ? `${arr[0]}%` : 'variável');

// Painel analítico do dono: faturamento, margem real, comissões e caixa livre (visão de CEO).
export default function PainelAnalitico({ orcamentos, escopo = null, agora = new Date() }) {
  const lista = orcamentos || [];
  const f = resumoFechados(lista);
  const funil = potencialFunil(lista);
  const v = visaoDoTodo(lista, agora);
  const serie = serieMensal(lista, agora);
  const imobs = porImobiliaria(lista);

  const pf = (x) => (f.receita > 0 ? `${((x / f.receita) * 100).toFixed(1).replace('.', ',')}%` : '—');
  const contaLinhas = [
    { nome: 'O cliente paga', nota: `${f.qtd} orçamento(s) fechados`, valor: f.receita },
    { nome: 'Prestador', nota: `mão de obra e material, ${pf(f.prestador)}`, valor: -f.prestador },
    { nome: 'Margem bruta', nota: pf(f.margem), valor: f.margem, subtotal: true },
    { nome: 'Imobiliária', nota: `comissão ${rotPct(f.pctImob)} do total`, valor: -f.imob },
    { nome: 'Lucro antes da equipe', nota: pf(f.lucroAntes), valor: f.lucroAntes, subtotal: true },
    { nome: 'Minha equipe', nota: `comissão ${rotPct(f.pctEquipe)} do lucro`, valor: -f.equipe },
  ];
  const fatos = [
    ['Caixa livre já realizado', fmtBRL(f.sobraRealizada), 'proporcional ao que o cliente pagou'],
    ['Caixa livre a realizar', fmtBRL(f.sobraAReceber), 'quando o cliente pagar o resto'],
    ['A receber dos clientes', fmtBRL(f.aReceber), `já recebido ${fmtBRL(f.recebido)}`],
    ['Comissões a pagar', fmtBRL(f.imob + f.equipe), `imobiliária ${fmtBRL(f.imob)}, equipe ${fmtBRL(f.equipe)}`],
    ['Ticket médio', fmtBRL(f.ticket), `margem bruta média ${pctTxt(f.margemPct)}`],
    ['Taxa de aprovação', v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : 'sem dados', `${v.aprovados.qtd} aprovados de ${v.decididos} decididos`],
  ];
  const emJogo = [
    ['Esperando resposta', `${v.aguardando.qtd} orçamento(s)${v.aguardando.maisAntigoDias >= 8 ? `, o mais antigo há ${v.aguardando.maisAntigoDias} dias` : ''}`, v.aguardando.valor],
    ['Caixa livre se tudo isso for aprovado', `margem bruta de ${fmtBRL(funil.margem)}`, funil.sobra],
    ['A orçar pela FixIn', `${v.aOrcar.qtd} orçamento(s)${v.aOrcar.semPreco ? `, ${v.aOrcar.semPreco} sem preço` : ''}`, v.aOrcar.valor],
    ['Recusado', `${v.recusados.qtd} orçamento(s)`, v.recusados.valor],
  ];

  // Linha do caixa livre por mês (mini gráfico do topo)
  const n = serie.length, maxC = Math.max(1, ...serie.map((x) => x.caixa)), minC = Math.min(0, ...serie.map((x) => x.caixa));
  const sx = (k) => 40 + (n > 1 ? (k * 380) / (n - 1) : 190);
  const sy = (val) => 104 - ((val - minC) / (maxC - minC || 1)) * 70;
  const pts = serie.map((x, k) => [sx(k), sy(x.caixa)]);
  const linha = pts.length ? 'M' + pts.map((q) => q.join(' ')).join(' L') : '';
  const kRot = (x) => `R$ ${Math.round(x).toLocaleString('pt-BR')}`;

  return (
    <div className="mb-10" data-analitico>
      <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-x-14 gap-y-9 items-start mb-10">
        <section data-resultado>
          <h2 className="text-sm font-semibold text-marinho mb-2">Do cliente ao caixa livre{escopo ? `, ${escopo}` : ''}</h2>
          <Conta linhas={contaLinhas} total={{ nome: 'Caixa livre', nota: f.receita > 0 ? `R$ ${((f.sobra / f.receita) * 100).toFixed(2).replace('.', ',')} de cada R$ 100` : null, valor: f.sobra }} />
        </section>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-marinho mb-1">Caixa livre por mês</h2>
            <svg viewBox="0 0 460 150" className="w-full max-h-52" role="img" aria-label={`Caixa livre por mês: ${serie.map((x) => `${x.mes} ${kRot(x.caixa)}`).join(', ')}`}>
              {linha && <path d={linha} fill="none" stroke="var(--c-verde)" strokeWidth="1.5" strokeLinejoin="round" />}
              {serie.map((x, k) => (
                <g key={x.mes + k}>
                  <circle cx={pts[k][0]} cy={pts[k][1]} r="3" fill="var(--card)" stroke="var(--c-verde)" strokeWidth="1.5" />
                  <text x={pts[k][0]} y={pts[k][1] - 12} textAnchor="middle" className="text-[13px] md:text-[8.5px]" fontWeight="600" fill="var(--p-txt)">{kRot(x.caixa)}</text>
                  <text x={pts[k][0]} y="146" textAnchor="middle" className="text-[13px] md:text-[8.5px]" fill="var(--p-mut)">{x.mes}</text>
                </g>
              ))}
            </svg>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-8 gap-y-5 mt-6 text-sm text-marinho">
            {fatos.map(([nome, valor, nota]) => (
              <div key={nome}><dt className="text-marinho/75">{nome}</dt><dd className="text-base font-semibold tabular-nums">{valor}</dd><dd className="text-xs text-marinho/75">{nota}</dd></div>
            ))}
          </dl>
        </div>
      </div>

      <Grupo titulo="Ainda em jogo" qtd={v.aguardando.qtd + v.aOrcar.qtd}>
        {emJogo.map(([nome, nota, valor]) => <Linha key={nome} titulo={nome} sub={nota} valor={fmtBRL(valor)} />)}
      </Grupo>

      <div className="grid lg:grid-cols-2 gap-x-14 gap-y-9 mb-10">
        <section>
          <h2 className="text-sm font-semibold text-marinho border-b border-marinho pb-2 mb-4">Evolução mensal, por mês de aprovação</h2>
          <EvolucaoMensal dados={serie} altura={320} />
        </section>
        <section>
          <h2 className="text-sm font-semibold text-marinho border-b border-marinho pb-2 mb-4">E se…? Arraste e veja o caixa livre mudar</h2>
          <SimuladorCaixa receita={f.receita} margem={f.margem} imob={f.imob} equipe={f.equipe} lucroAntes={f.lucroAntes} funilReceita={funil.receita} funilMargem={funil.margem} aprovacao={v.taxaAprovacao} />
        </section>
      </div>

      {!escopo && imobs.length > 1 && (
        <section>
          <h2 className="text-sm font-semibold text-marinho border-b border-marinho pb-2 mb-3">Desempenho por imobiliária</h2>
          <div className="overflow-x-auto">
            <table className="[&_tr>*:first-child]:pl-0 [&_tr>*:last-child]:pr-0 w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="text-sm font-semibold text-marinho/75 border-b border-linha">
                  <th className="text-left font-semibold px-2 pb-2">Imobiliária</th>
                  <th className="text-right font-semibold px-2 pb-2">Fechados</th>
                  <th className="text-right font-semibold px-2 pb-2">Faturamento</th>
                  <th className="text-right font-semibold px-2 pb-2">Prestador</th>
                  <th className="text-right font-semibold px-2 pb-2">Margem bruta</th>
                  <th className="text-right font-semibold px-2 pb-2">Margem %</th>
                  <th className="text-right font-semibold px-2 pb-2">Comissões</th>
                  <th className="text-right font-semibold px-2 pb-2">Caixa livre</th>
                  <th className="text-right font-semibold px-2 pb-2">Aprovação</th>
                </tr>
              </thead>
              <tbody>
                {imobs.map((x) => (
                  <tr key={x.id} className="border-b border-linha hover:bg-papel">
                    <td className="px-2 py-2.5"><Link href={`?cliente=${x.id}`} className="font-semibold text-marinho hover:underline">{x.nome}</Link></td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{x.qtd}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(x.receita)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-marinho/75">{fmtBRL(x.prestador)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(x.margem)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{pctTxt(x.margemPct)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-marinho/75">{fmtBRL(x.imob + x.equipe)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums font-bold" style={x.sobra < 0 ? { color: 'var(--c-rosa)' } : undefined}>{fmtBRL(x.sobra)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{x.taxa != null ? `${x.taxa}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-marinho ">
                  <td className="px-2 py-2.5">Total</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{f.qtd}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(f.receita)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(f.prestador)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(f.margem)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{pctTxt(f.margemPct)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtBRL(f.imob + f.equipe)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums" style={f.sobra < 0 ? { color: 'var(--c-rosa)' } : undefined}>{fmtBRL(f.sobra)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
