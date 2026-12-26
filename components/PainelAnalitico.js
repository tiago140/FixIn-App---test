import Link from 'next/link';
import { Wallet, Ticket, BadgeCheck, Coins, Hourglass, Target, ClipboardList, CircleX, Trophy, Banknote } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { EvolucaoMensal } from '@/components/Graficos';

const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);
const rotPct = (arr) => (arr.length === 1 ? `${arr[0]}%` : 'variável');
const limita = (x) => Math.max(0, Math.min(100, x));

// Paleta do painel de comando (fundo escuro, um acento por assunto)
const COR = { ciano: '#22D3EE', verde: '#34D399', azul: '#60A5FA', ambar: '#FBBF24', rosa: '#FB7185', violeta: '#A78BFA', cinza: '#94A3B8' };

// "R$ 10.939,43" -> R$ pequeno, reais grandes, centavos pequenos
function ValorGrande({ valor }) {
  const [inteiro, cent] = fmtBRL(Math.abs(valor)).replace(/^R\$\s*/, '').split(',');
  const neg = valor < 0;
  return (
    <span className="font-slab font-bold leading-none tabular-nums" style={{ color: neg ? COR.rosa : '#fff' }}>
      {neg && <span className="text-3xl mr-1">−</span>}
      <span className="text-xl text-slate-300 mr-1.5">R$</span>
      <span className="text-5xl 2xl:text-6xl">{inteiro}</span>
      <span className="text-2xl text-slate-300">,{cent}</span>
    </span>
  );
}

// Anel: quanto da receita vira caixa livre
function Anel({ pct, rotulo }) {
  const r = 54, c = 2 * Math.PI * r, v = limita(pct || 0);
  return (
    <div className="relative w-32 h-32 shrink-0" role="img" aria-label={`${pctTxt(pct)} ${rotulo}`}>
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="rgba(148,163,184,.18)" strokeWidth="10" />
        <circle cx="64" cy="64" r={r} fill="none" stroke={COR.verde} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} style={{ filter: 'drop-shadow(0 0 6px rgba(52,211,153,.6))' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-slab text-2xl font-bold tabular-nums text-white">{pctTxt(pct)}</span>
        <span className="text-xs text-slate-300 leading-tight">{rotulo}</span>
      </div>
    </div>
  );
}

// Cartão escuro com um fio de luz no topo
function Painel({ titulo, nota, cor = COR.verde, className = '', children }) {
  return (
    <section className={`relative overflow-hidden rounded-2xl border border-white/10 bg-[#122038] ${className}`}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, ${cor}, transparent 70%)` }} />
      {(titulo || nota) && (
        <header className="px-5 pt-4 pb-2 flex items-baseline justify-between gap-3 flex-wrap">
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-100">{titulo}</h3>
          {nota && <span className="text-xs text-slate-300">{nota}</span>}
        </header>
      )}
      <div className="px-5 pb-5 pt-2">{children}</div>
    </section>
  );
}

// Indicador grande do topo
function Tile({ icone: Icone, cor, rotulo, valor, sub, alerta = false }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#122038] p-5">
      <span aria-hidden="true" className="absolute -top-10 -right-10 w-28 h-28 rounded-full opacity-20 blur-2xl" style={{ background: cor }} />
      <div className="relative flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-slate-100">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${cor}22`, color: cor }}><Icone size={18} /></span>
        {rotulo}
      </div>
      <div className="relative font-slab text-3xl font-bold tabular-nums mt-3 whitespace-nowrap" style={{ color: alerta ? COR.rosa : '#fff' }}>{valor}</div>
      <div className="relative text-xs text-slate-300 mt-1.5 leading-snug">{sub}</div>
    </div>
  );
}

// Linha de indicador compacta (ícone, rótulo, valor, explicação e barra opcional)
function Indicador({ icone: Icone, cor, rotulo, valor, sub, barra = null }) {
  return (
    <div className="py-3 border-t border-white/10 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-sm text-slate-100"><Icone size={16} style={{ color: cor }} />{rotulo}</span>
        <b className="font-slab text-lg tabular-nums text-white whitespace-nowrap">{valor}</b>
      </div>
      {barra != null && <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-2"><div className="h-full rounded-full" style={{ width: `${limita(barra)}%`, background: cor }} /></div>}
      <div className="text-xs text-slate-300 mt-1.5 leading-snug">{sub}</div>
    </div>
  );
}

// Demonstrativo: cada linha tem o valor e, embaixo, a barra de quanto pesa no faturamento
function Demonstrativo({ linhas, max }) {
  const pc = (x) => `${limita((x / max) * 100)}%`;
  return (
    <ul>
      {linhas.map((d, i) => {
        const ini = Math.min(d.de, d.ate), tam = Math.abs(d.ate - d.de);
        return (
          <li key={d.nome} className={`py-2.5 ${i ? 'border-t border-white/10' : ''} ${d.destaque ? 'rounded-lg bg-emerald-400/10 -mx-2 px-2 border-t-0 mt-1' : ''}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className={`text-sm leading-tight ${d.total ? 'font-bold text-white' : 'text-slate-100'}`}>
                {d.nome}
                {d.nota && <span className="block text-xs font-normal text-slate-300">{d.nota}</span>}
              </span>
              <span className="text-right whitespace-nowrap">
                <b className={`font-mono tabular-nums text-sm ${d.total ? 'text-white' : 'text-slate-200'}`} style={d.destaque ? { color: d.negativo ? COR.rosa : COR.verde } : undefined}>{d.rotulo}</b>
                <span className="font-mono tabular-nums text-xs text-slate-300 ml-2 inline-block w-12">{d.sub}</span>
              </span>
            </div>
            <div className="relative h-1.5 rounded-full bg-white/10 mt-1.5 overflow-hidden">
              <div className="absolute inset-y-0 rounded-full" style={{ left: pc(ini), width: `max(4px, ${pc(tam)})`, background: d.cor }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Painel analítico do dono: faturamento, margem real, comissões e caixa livre (visão de CEO).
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
    { nome: 'Cliente paga', de: 0, ate: f.receita, cor: COR.ciano, rotulo: fmtBRL(f.receita), sub: '100%', total: true },
    { nome: '− Prestador', nota: 'mão de obra + material', de: f.receita, ate: f.receita - f.prestador, cor: COR.cinza, rotulo: neg(f.prestador), sub: pf(f.prestador) },
    { nome: '= Margem bruta', de: 0, ate: f.margem, cor: COR.azul, rotulo: fmtBRL(f.margem), sub: pf(f.margem), total: true },
    { nome: '− Comissão da imobiliária', nota: `${rotPct(f.pctImob)} do total do orçamento`, de: f.margem, ate: f.lucroAntes, cor: COR.ambar, rotulo: neg(f.imob), sub: pf(f.imob) },
    { nome: '= Lucro antes da equipe', de: 0, ate: f.lucroAntes, cor: COR.azul, rotulo: fmtBRL(f.lucroAntes), sub: pf(f.lucroAntes), total: true },
    { nome: '− Comissão da minha equipe', nota: `${rotPct(f.pctEquipe)} do lucro líquido`, de: f.lucroAntes, ate: f.sobra, cor: COR.violeta, rotulo: neg(f.equipe), sub: pf(f.equipe) },
    { nome: '= Caixa livre', nota: 'o que sobra para mim', de: 0, ate: f.sobra, cor: f.sobra >= 0 ? COR.verde : COR.rosa, rotulo: fmtBRL(f.sobra), sub: pf(f.sobra), total: true, destaque: true, negativo: f.sobra < 0 },
  ] : [];

  const centavos = f.receita > 0 ? [
    ['Prestador', 'mão de obra + material', (f.prestador / f.receita) * 100, COR.cinza],
    ['Imobiliária', `comissão ${rotPct(f.pctImob)}`, (f.imob / f.receita) * 100, COR.ambar],
    ['Minha equipe', `comissão ${rotPct(f.pctEquipe)} do lucro`, (f.equipe / f.receita) * 100, COR.violeta],
    ['Caixa livre', 'meu lucro', (f.sobra / f.receita) * 100, f.sobra >= 0 ? COR.verde : COR.rosa],
  ] : [];
  const realizadoPct = f.sobra > 0 ? limita((f.sobraRealizada / f.sobra) * 100) : 0;
  const recebidoPct = f.receita > 0 ? (f.recebido / f.receita) * 100 : 0;

  const funilLinhas = [
    { icone: Hourglass, cor: COR.azul, rotulo: 'Esperando resposta', valor: v.aguardando.valor, sub: `${v.aguardando.qtd} orçamento(s)${v.aguardando.maisAntigoDias >= 8 ? ` · o mais antigo há ${v.aguardando.maisAntigoDias} dias` : ''}` },
    { icone: Target, cor: COR.verde, rotulo: 'Caixa livre potencial no funil', valor: funil.sobra, sub: `se todos os enviados fossem aprovados (margem bruta ${fmtBRL(funil.margem)})` },
    { icone: ClipboardList, cor: COR.ambar, rotulo: 'A orçar (FixIn)', valor: v.aOrcar.valor, sub: `${v.aOrcar.qtd} orçamento(s)${v.aOrcar.semPreco ? ` · ${v.aOrcar.semPreco} sem preço` : ''}` },
    { icone: CircleX, cor: COR.rosa, rotulo: 'Recusado (perdido)', valor: v.recusados.valor, sub: `${v.recusados.qtd} orçamento(s)` },
  ];
  const maxFunil = Math.max(1, ...funilLinhas.map((x) => x.valor));
  const topImobs = imobs.slice(0, 6);
  const maxImob = Math.max(1, ...topImobs.map((x) => Math.abs(x.sobra)));
  const mostraRanking = !escopo && imobs.length > 1;

  return (
    <div className="mb-8 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-1 pb-6 space-y-4 bg-[#0B1526] text-slate-200" data-analitico>
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest" style={{ color: COR.verde }}>Visão do dono</div>
          <h2 className="font-slab text-2xl font-bold text-white">Resultado{escopo ? ` — ${escopo}` : ''}</h2>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-slate-100 bg-white/5 border border-white/10 rounded-full px-3 py-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: COR.verde }} />
          Base: {f.qtd} orçamento(s) fechados (aprovados, em execução e finalizados)
        </span>
      </div>

      {/* Linha 1: os quatro números que o dono olha primeiro */}
      <div className="grid grid-cols-1 min-[560px]:grid-cols-2 xl:grid-cols-4 gap-4">
        <Tile icone={Banknote} cor={COR.ciano} rotulo="Faturamento" valor={fmtBRL(f.receita)} sub={`o que o cliente paga · ${f.qtd} fechados`} />
        <Tile icone={Coins} cor={COR.azul} rotulo="Margem bruta" valor={fmtBRL(f.margem)} sub={`${pctTxt(f.margemPct)} do faturamento · antes das comissões`} />
        <Tile icone={Coins} cor={COR.ambar} rotulo="Lucro antes da equipe" valor={fmtBRL(f.lucroAntes)} sub={`${pf(f.lucroAntes)} do faturamento · depois da imobiliária`} />
        <Tile icone={Wallet} cor={COR.rosa} rotulo="A receber dos clientes" valor={fmtBRL(f.aReceber)} sub={`recebido ${fmtBRL(f.recebido)} de ${fmtBRL(f.receita)} (${Math.round(recebidoPct)}%)`} alerta={v.atraso.qtd > 0} />
      </div>

      {/* Linha 2: caixa livre, demonstrativo e indicadores */}
      <div className="grid xl:grid-cols-12 gap-4">
        <section data-resultado className="xl:col-span-5 relative overflow-hidden rounded-2xl border border-emerald-400/25 p-5 sm:p-6 space-y-5" style={{ background: 'radial-gradient(80% 70% at 100% 0%, rgba(52,211,153,.18), transparent 60%), #122038' }}>
          <div className="flex items-center justify-between gap-5 flex-wrap">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-100">
                <span className="relative flex w-2 h-2"><span className="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping" style={{ background: COR.verde }} /><span className="relative inline-flex w-2 h-2 rounded-full" style={{ background: COR.verde }} /></span>
                Caixa livre · lucro líquido do fechado
              </div>
              <div className="mt-3"><ValorGrande valor={f.sobra} /></div>
              <div className="mt-2.5 text-sm text-slate-100">{pctTxt(f.sobraPct)} de margem líquida sobre {fmtBRL(f.receita)} faturados</div>
            </div>
            <Anel pct={f.sobraPct} rotulo="margem líquida" />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3 text-xs uppercase tracking-wide text-slate-300 mb-1.5">
              <span>Já realizado × a realizar</span>
              <span className="font-mono tabular-nums">{Math.round(realizadoPct)}% realizado</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${realizadoPct}%`, background: `linear-gradient(90deg, #059669, ${COR.verde})`, boxShadow: '0 0 12px rgba(52,211,153,.5)' }} /></div>
            <div className="grid grid-cols-2 gap-4 mt-2.5">
              <div><span className="block text-xs text-slate-300">Já realizado</span><b className="font-mono tabular-nums text-lg text-white">{fmtBRL(f.sobraRealizada)}</b><span className="block text-xs text-slate-300">proporcional ao já recebido</span></div>
              <div className="text-right"><span className="block text-xs text-slate-300">A realizar</span><b className="font-mono tabular-nums text-lg text-white">{fmtBRL(f.sobraAReceber)}</b><span className="block text-xs text-slate-300">quando o cliente pagar o resto</span></div>
            </div>
          </div>

          {centavos.length > 0 && (
            <div>
              <div className="text-xs uppercase tracking-wide text-slate-300 mb-1.5">Para cada R$ 100 que o cliente paga</div>
              <div className="flex h-3 rounded-full overflow-hidden bg-white/10 gap-px">
                {centavos.map(([n, , p, c]) => <div key={n} title={`${n}: ${pctTxt(p)}`} style={{ width: `${limita(p)}%`, background: c }} />)}
              </div>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-3 mt-3">
                {centavos.map(([n, d, p, c]) => (
                  <li key={n} className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm mt-1 shrink-0" style={{ background: c }} />
                    <span className="min-w-0 leading-tight"><span className="block text-sm text-slate-200">{n}</span><span className="block text-xs text-slate-300">{d}</span><b className="font-mono tabular-nums text-sm text-white">R$ {p.toFixed(2).replace('.', ',')}</b></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <Painel className="xl:col-span-4" titulo="Do cliente ao caixa livre" nota="demonstrativo de resultado" cor={COR.azul}>
          {f.qtd ? (
            <>
              <Demonstrativo linhas={linhas} max={f.receita || 1} />
              <p className="text-xs text-slate-300 mt-3 leading-relaxed">Margem bruta = o que não vai para o prestador. A comissão da imobiliária é sobre o total do orçamento. A da equipe é sobre o lucro que sobra depois do prestador e da imobiliária. Caixa livre = lucro menos a comissão da equipe.</p>
            </>
          ) : <p className="text-sm text-slate-300">Ainda não há orçamentos fechados neste filtro.</p>}
        </Painel>

        <Painel className="xl:col-span-3" titulo="Indicadores" nota="dinheiro e vendas" cor={COR.ambar}>
          <Indicador icone={Coins} cor={COR.ambar} rotulo="Comissões a pagar" valor={fmtBRL(f.imob + f.equipe)} sub={`imobiliária ${fmtBRL(f.imob)} · equipe ${fmtBRL(f.equipe)}`} />
          <Indicador icone={Ticket} cor={COR.ciano} rotulo="Ticket médio" valor={fmtBRL(f.ticket)} sub={`margem bruta média ${pctTxt(f.margemPct)}`} />
          <Indicador icone={BadgeCheck} cor={COR.verde} rotulo="Taxa de aprovação" valor={v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'} sub={`${v.aprovados.qtd} aprovados de ${v.decididos} decididos`} barra={v.taxaAprovacao} />
        </Painel>
      </div>

      {/* Linha 3: funil, evolução e ranking */}
      <div className="grid xl:grid-cols-12 gap-4">
        <Painel className="xl:col-span-3" titulo="Funil de orçamentos" nota="em R$" cor={COR.azul}>
          {funilLinhas.map((x) => (
            <Indicador key={x.rotulo} icone={x.icone} cor={x.cor} rotulo={x.rotulo} valor={fmtBRL(x.valor)} sub={x.sub} barra={(x.valor / maxFunil) * 100} />
          ))}
        </Painel>

        <Painel className={mostraRanking ? 'xl:col-span-6' : 'xl:col-span-9'} titulo="Evolução mensal" nota="por mês de aprovação, últimos 6 meses" cor={COR.ciano}>
          <EvolucaoMensal dados={serie} altura={300} escuro />
        </Painel>

        {mostraRanking && (
          <Painel className="xl:col-span-3" titulo="Ranking por caixa livre" nota="clique para filtrar" cor={COR.ambar}>
            <ol className="space-y-3">
              {topImobs.map((x, i) => (
                <li key={x.id}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <Link href={`?cliente=${x.id}`} className="min-w-0 truncate text-slate-100 hover:underline"><span className="font-mono text-xs text-slate-300 mr-1.5">{i === 0 ? <Trophy size={12} className="inline -mt-0.5" style={{ color: COR.ambar }} /> : `${i + 1}º`}</span>{x.nome}</Link>
                    <b className="font-mono tabular-nums text-sm whitespace-nowrap" style={{ color: x.sobra >= 0 ? COR.verde : COR.rosa }}>{fmtBRL(x.sobra)}</b>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-1"><div className="h-full rounded-full" style={{ width: `${limita((Math.abs(x.sobra) / maxImob) * 100)}%`, background: x.sobra >= 0 ? COR.verde : COR.rosa }} /></div>
                </li>
              ))}
            </ol>
          </Painel>
        )}
      </div>

      {mostraRanking && (
        <Painel titulo="Desempenho por imobiliária" nota="clique no nome para filtrar · ordenado por caixa livre" cor={COR.verde}>
          <div className="overflow-x-auto -mx-5">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-slate-300 border-b border-white/10">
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
                  <tr key={x.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="px-5 py-2.5"><Link href={`?cliente=${x.id}`} className="font-semibold text-slate-100 hover:underline">{x.nome}</Link></td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{x.qtd}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.receita)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-300">{fmtBRL(x.prestador)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.margem)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{pctTxt(x.margemPct)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-300">{fmtBRL(x.imob + x.equipe)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-bold" style={{ color: x.sobra >= 0 ? COR.verde : COR.rosa }}>{fmtBRL(x.sobra)}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{x.taxa != null ? `${x.taxa}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-white bg-white/5">
                  <td className="px-5 py-2.5">Total</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{f.qtd}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.receita)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.prestador)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.margem)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{pctTxt(f.margemPct)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(f.imob + f.equipe)}</td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums" style={{ color: f.sobra >= 0 ? COR.verde : COR.rosa }}>{fmtBRL(f.sobra)}</td>
                  <td className="px-5 py-2.5 text-right font-mono tabular-nums">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Painel>
      )}
    </div>
  );
}
