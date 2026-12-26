import Link from 'next/link';
import { Wallet, Ticket, BadgeCheck, Coins, Hourglass, Target, ClipboardList, CircleX } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { EvolucaoMensal } from '@/components/Graficos';

const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);
const rotPct = (arr) => (arr.length === 1 ? `${arr[0]}%` : 'variável');

const ESC = '#34D399'; // verde-néon do tema escuro

const limita = (x) => Math.max(0, Math.min(100, x));

// "R$ 10.939,43" -> R$ pequeno, reais grandes, centavos pequenos (fica fácil de ler de longe)
function ValorGrande({ valor, negativo = false }) {
  const [inteiro, cent] = fmtBRL(Math.abs(valor)).replace(/^R\$\s*/, '').split(',');
  return (
    <span className={`font-slab font-bold leading-none tabular-nums ${negativo ? 'text-red-300' : 'text-white'}`}>
      {negativo && <span className="text-3xl sm:text-4xl mr-1">−</span>}
      <span className="text-xl sm:text-2xl text-white/60 mr-1.5 align-baseline">R$</span>
      <span className="text-5xl sm:text-6xl">{inteiro}</span>
      <span className="text-2xl sm:text-3xl text-white/60">,{cent}</span>
    </span>
  );
}

// Anel: quanto da receita vira caixa livre
function Anel({ pct, rotulo }) {
  const r = 54, c = 2 * Math.PI * r, v = limita(pct || 0);
  return (
    <div className="relative w-36 h-36 shrink-0" role="img" aria-label={`${pctTxt(pct)} ${rotulo}`}>
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" />
        <circle cx="64" cy="64" r={r} fill="none" stroke={ESC} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} style={{ filter: 'drop-shadow(0 0 6px rgba(52,211,153,.55))' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-slab text-2xl font-bold tabular-nums text-white">{pctTxt(pct)}</span>
        <span className="text-xs text-white/70 leading-tight">{rotulo}</span>
      </div>
    </div>
  );
}

function Vidro({ rotulo, valor, sub }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 backdrop-blur-sm">
      <div className="text-xs font-semibold uppercase tracking-wider text-white/70">{rotulo}</div>
      <div className="font-slab text-xl font-bold tabular-nums mt-0.5">{valor}</div>
      {sub && <div className="text-xs text-white/70 mt-0.5">{sub}</div>}
    </div>
  );
}

// Indicador: ícone colorido, número, explicação e (opcional) barra de progresso.
function Kpi({ icone: Icone, cor = '#182F50', rotulo, valor, sub, tom = null, barra = null }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white border border-linha shadow-sm p-4 flex flex-col gap-2">
      <span className="absolute inset-x-0 top-0 h-0.5" style={{ background: `linear-gradient(90deg, ${cor}, transparent)` }} />
      <div className="flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${cor}1A`, color: cor }}><Icone size={18} /></span>
        <span className="text-xs font-semibold uppercase tracking-wide text-marinho/75 leading-tight">{rotulo}</span>
      </div>
      <div className={`font-slab text-2xl font-bold leading-tight tabular-nums ${tom === 'erro' ? 'text-erro' : 'text-marinho'}`}>{valor}</div>
      {barra != null && <div className="h-1.5 rounded-full bg-linha/70 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${limita(barra)}%`, background: cor }} /></div>}
      {sub && <div className="text-xs text-marinho/75 leading-snug">{sub}</div>}
    </div>
  );
}

function Secao({ titulo, nota, children, className = '' }) {
  return (
    <section className={`bg-white border border-linha rounded-2xl shadow-sm overflow-hidden ${className}`}>
      <header className="px-5 py-3.5 border-b border-linha flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-slab text-base font-bold text-marinho flex items-center gap-2"><span className="w-1 h-4 rounded-full" style={{ background: ESC }} />{titulo}</h3>
        {nota && <span className="text-xs text-marinho/75">{nota}</span>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Grupo({ titulo, children }) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-widest text-marinho/75 mb-2">{titulo}</h3>
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3">{children}</div>
    </div>
  );
}

// Demonstrativo: cada linha mostra a conta e, ao lado, a barra de quanto pesa no faturamento (une a tabela e a cascata de antes).
function Demonstrativo({ linhas, max }) {
  const pc = (x) => `${limita((x / max) * 100)}%`;
  return (
    <div className="text-sm">
      <div className="hidden md:grid grid-cols-[minmax(11rem,1.1fr)_1.4fr_minmax(8.5rem,auto)_4.5rem] gap-x-4 pb-2 text-xs font-semibold uppercase tracking-wide text-marinho/75 border-b border-linha">
        <span>Etapa</span><span>Escala: R$ 0 a {fmtBRL(max)}</span><span className="text-right">Valor</span><span className="text-right">% do fat.</span>
      </div>
      {linhas.map((d, i) => {
        const ini = Math.min(d.de, d.ate), tam = Math.abs(d.ate - d.de);
        return (
          <div key={d.nome} className={`grid grid-cols-[1fr_auto_auto] md:grid-cols-[minmax(11rem,1.1fr)_1.4fr_minmax(8.5rem,auto)_4.5rem] gap-x-4 gap-y-1.5 items-center py-3 ${i ? 'border-t border-linha/70' : ''} ${d.total ? 'bg-papel -mx-5 px-5' : ''} ${d.destaque ? 'bg-verde-claro -mx-5 px-5 border-t-2 border-verde/30' : ''}`}>
            <span className={`leading-tight ${d.total ? 'font-bold text-marinho' : 'text-marinho/85'}`}>
              {d.nome}
              {d.nota && <span className="block text-xs font-normal text-marinho/75">{d.nota}</span>}
            </span>
            <div className="relative h-3 rounded-full bg-linha/50 hidden md:block overflow-hidden">
              <div className="absolute inset-y-0 rounded-full" style={{ left: pc(ini), width: `max(4px, ${pc(tam)})`, background: d.cor }} />
            </div>
            <span className={`text-right font-mono tabular-nums whitespace-nowrap ${d.total ? 'font-bold text-marinho' : 'text-marinho/85'} ${d.destaque ? (d.negativo ? 'text-erro' : 'text-sucesso') : ''}`}>{d.rotulo}</span>
            <span className="text-right font-mono tabular-nums text-marinho/75">{d.sub}</span>
          </div>
        );
      })}
    </div>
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
  const linhas = f.qtd ? [
    { nome: 'Cliente paga', de: 0, ate: f.receita, cor: '#182F50', rotulo: fmtBRL(f.receita), sub: '100%', total: true },
    { nome: '− Prestador', nota: 'mão de obra + material', de: f.receita, ate: f.receita - f.prestador, cor: '#94A3B8', rotulo: neg(f.prestador), sub: pf(f.prestador) },
    { nome: '= Margem bruta', de: 0, ate: f.margem, cor: '#1D5FA8', rotulo: fmtBRL(f.margem), sub: pf(f.margem), total: true },
    { nome: '− Comissão da imobiliária', nota: `${rotPct(f.pctImob)} do total do orçamento`, de: f.margem, ate: f.lucroAntes, cor: '#F59E0B', rotulo: neg(f.imob), sub: pf(f.imob) },
    { nome: '= Lucro antes da equipe', de: 0, ate: f.lucroAntes, cor: '#5E8FB0', rotulo: fmtBRL(f.lucroAntes), sub: pf(f.lucroAntes), total: true },
    { nome: '− Comissão da minha equipe', nota: `${rotPct(f.pctEquipe)} do lucro líquido`, de: f.lucroAntes, ate: f.sobra, cor: '#A78BFA', rotulo: neg(f.equipe), sub: pf(f.equipe) },
    { nome: '= Caixa livre', nota: 'o que sobra para mim', de: 0, ate: f.sobra, cor: f.sobra >= 0 ? '#17704A' : '#B42318', rotulo: fmtBRL(f.sobra), sub: pf(f.sobra), total: true, destaque: true, negativo: f.sobra < 0 },
  ] : [];

  const centavos = f.receita > 0 ? [
    ['Prestador', 'mão de obra + material', (f.prestador / f.receita) * 100, '#94A3B8'],
    ['Imobiliária', `comissão ${rotPct(f.pctImob)}`, (f.imob / f.receita) * 100, '#F59E0B'],
    ['Minha equipe', `comissão ${rotPct(f.pctEquipe)} do lucro`, (f.equipe / f.receita) * 100, '#A78BFA'],
    ['Caixa livre', 'meu lucro', (f.sobra / f.receita) * 100, f.sobra >= 0 ? ESC : '#F87171'],
  ] : [];
  const realizadoPct = f.sobra > 0 ? limita((f.sobraRealizada / f.sobra) * 100) : 0;
  const recebidoPct = f.receita > 0 ? (f.recebido / f.receita) * 100 : 0;

  return (
    <div className="mb-6 space-y-6" data-analitico>
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <h2 className="font-slab text-2xl font-bold text-marinho">Resultado{escopo ? ` — ${escopo}` : ''}</h2>
        <span className="inline-flex items-center gap-2 text-xs text-marinho/75 bg-white border border-linha rounded-full px-3 py-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: ESC }} />
          Base: {f.qtd} orçamento(s) fechados (aprovados, em execução e finalizados)
        </span>
      </div>

      {/* Painel principal: caixa livre, quanto já entrou e para onde vai cada R$ 100 */}
      <section data-resultado className="relative overflow-hidden rounded-2xl text-white shadow-lg" style={{ background: 'radial-gradient(70% 90% at 92% 0%, rgba(52,211,153,.22), transparent 60%), linear-gradient(135deg, #0F1F36 0%, #0B1626 100%)' }}>
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.05) 1px, transparent 1px)', backgroundSize: '32px 32px', WebkitMaskImage: 'linear-gradient(to bottom, #000, transparent 90%)', maskImage: 'linear-gradient(to bottom, #000, transparent 90%)' }} />
        <div className="relative p-5 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-6 flex-wrap">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/75">
                <span className="relative flex w-2 h-2"><span className="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping" style={{ background: ESC }} /><span className="relative inline-flex w-2 h-2 rounded-full" style={{ background: ESC }} /></span>
                Caixa livre · lucro líquido do fechado
              </div>
              <div className="mt-4"><ValorGrande valor={f.sobra} negativo={f.sobra < 0} /></div>
              <div className="mt-3 text-sm text-white/80">{pctTxt(f.sobraPct)} de margem líquida sobre {fmtBRL(f.receita)} faturados</div>
            </div>
            <Anel pct={f.sobraPct} rotulo="margem líquida" />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3 text-xs uppercase tracking-wide text-white/75 mb-1.5">
              <span>Do caixa livre: já realizado × a realizar</span>
              <span className="font-mono tabular-nums">{Math.round(realizadoPct)}% realizado</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${realizadoPct}%`, background: `linear-gradient(90deg, #059669, ${ESC})`, boxShadow: '0 0 12px rgba(52,211,153,.5)' }} /></div>
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 mt-2.5">
              <div><span className="text-xs text-white/75">Já realizado </span><b className="font-mono tabular-nums text-lg">{fmtBRL(f.sobraRealizada)}</b><span className="block text-xs text-white/70">proporcional ao já recebido</span></div>
              <div className="sm:text-right"><span className="text-xs text-white/75">A realizar </span><b className="font-mono tabular-nums text-lg">{fmtBRL(f.sobraAReceber)}</b><span className="block text-xs text-white/70">quando o cliente pagar o resto</span></div>
            </div>
          </div>

          {centavos.length > 0 && (
            <div>
              <div className="text-xs uppercase tracking-wide text-white/75 mb-1.5">Para cada R$ 100 que o cliente paga</div>
              <div className="flex h-3.5 rounded-full overflow-hidden bg-white/10 gap-px">
                {centavos.map(([n, , p, c]) => <div key={n} title={`${n}: ${pctTxt(p)}`} style={{ width: `${limita(p)}%`, background: c }} />)}
              </div>
              <ul className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3 mt-3">
                {centavos.map(([n, d, p, c]) => (
                  <li key={n} className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm mt-1 shrink-0" style={{ background: c }} />
                    <span className="min-w-0 leading-tight"><span className="block text-sm text-white/90">{n}</span><span className="block text-xs text-white/70">{d}</span><b className="font-mono tabular-nums text-sm">R$ {p.toFixed(2).replace('.', ',')}</b></span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-3">
            <Vidro rotulo="Faturamento" valor={fmtBRL(f.receita)} sub="o que o cliente paga" />
            <Vidro rotulo="Margem bruta" valor={fmtBRL(f.margem)} sub={`${pctTxt(f.margemPct)} do faturamento`} />
            <Vidro rotulo="Lucro antes da equipe" valor={fmtBRL(f.lucroAntes)} sub={`${pf(f.lucroAntes)} do faturamento`} />
          </div>
        </div>
      </section>

      <Grupo titulo="Dinheiro">
        <Kpi icone={Wallet} cor="#B42318" rotulo="A receber dos clientes" valor={fmtBRL(f.aReceber)} sub={`recebido ${fmtBRL(f.recebido)} de ${fmtBRL(f.receita)}`} tom={v.atraso.qtd > 0 ? 'erro' : null} barra={recebidoPct} />
        <Kpi icone={Coins} cor="#8A5A00" rotulo="Comissões a pagar" valor={fmtBRL(f.imob + f.equipe)} sub={`imobiliária ${fmtBRL(f.imob)} · equipe ${fmtBRL(f.equipe)}`} />
        <Kpi icone={Ticket} cor="#1D5FA8" rotulo="Ticket médio" valor={fmtBRL(f.ticket)} sub={`margem bruta média ${pctTxt(f.margemPct)}`} />
        <Kpi icone={BadgeCheck} cor="#17704A" rotulo="Taxa de aprovação" valor={v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'} sub={`${v.aprovados.qtd} aprovados de ${v.decididos} decididos`} barra={v.taxaAprovacao} />
      </Grupo>

      <Grupo titulo="Funil de orçamentos">
        <Kpi icone={Hourglass} cor="#1D5FA8" rotulo="Esperando resposta" valor={fmtBRL(v.aguardando.valor)} sub={`${v.aguardando.qtd} orçamento(s)${v.aguardando.maisAntigoDias >= 8 ? ` · o mais antigo há ${v.aguardando.maisAntigoDias} dias` : ''}`} />
        <Kpi icone={Target} cor="#17704A" rotulo="Caixa livre potencial no funil" valor={fmtBRL(funil.sobra)} sub={`se todos os enviados fossem aprovados (margem bruta ${fmtBRL(funil.margem)})`} />
        <Kpi icone={ClipboardList} cor="#8A5A00" rotulo="A orçar (FixIn)" valor={fmtBRL(v.aOrcar.valor)} sub={`${v.aOrcar.qtd} orçamento(s)${v.aOrcar.semPreco ? ` · ${v.aOrcar.semPreco} sem preço` : ''}`} />
        <Kpi icone={CircleX} cor="#B42318" rotulo="Recusado (perdido)" valor={fmtBRL(v.recusados.valor)} sub={`${v.recusados.qtd} orçamento(s)`} />
      </Grupo>

      <Secao titulo="Do que o cliente paga até o seu caixa livre" nota={`${f.qtd} orçamento(s) fechados · demonstrativo de resultado`}>
        {f.qtd ? (
          <>
            <Demonstrativo linhas={linhas} max={f.receita || 1} />
            <p className="text-xs text-marinho/75 mt-4 max-w-3xl">Margem bruta = o que não vai para o prestador. A comissão da imobiliária é sobre o total do orçamento. A da equipe é sobre o lucro que sobra depois do prestador e da imobiliária. Caixa livre = lucro menos a comissão da equipe.</p>
          </>
        ) : <p className="text-sm text-marinho/75">Ainda não há orçamentos fechados neste filtro.</p>}
      </Secao>

      <Secao titulo="Evolução mensal" nota="por mês de aprovação, últimos 6 meses">
        <EvolucaoMensal dados={serie} altura={280} />
      </Secao>

      {!escopo && imobs.length > 1 && (
        <Secao titulo="Desempenho por imobiliária" nota="clique no nome para filtrar · ordenado por caixa livre">
          <div className="overflow-x-auto -mx-5">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-marinho/75 border-b border-linha">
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
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{x.qtd}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.receita)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-marinho/75">{fmtBRL(x.prestador)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.margem)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{pctTxt(x.margemPct)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-marinho/75">{fmtBRL(x.imob + x.equipe)}</td>
                    <td className={`px-2 py-2.5 text-right font-mono tabular-nums font-bold ${x.sobra >= 0 ? 'text-sucesso' : 'text-erro'}`}>{fmtBRL(x.sobra)}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{x.taxa != null ? `${x.taxa}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-marinho bg-papel">
                  <td className="px-5 py-2.5">Total</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{f.qtd}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.receita)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.prestador)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.margem)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{pctTxt(f.margemPct)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.imob + f.equipe)}</td>
                  <td className={`px-2 py-2.5 text-right font-mono tabular-nums ${f.sobra >= 0 ? 'text-sucesso' : 'text-erro'}`}>{fmtBRL(f.sobra)}</td>
                  <td className="px-5 py-2.5 text-right font-mono tabular-nums">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Secao>
      )}
    </div>
  );
}
