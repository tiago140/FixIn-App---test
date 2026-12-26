import Link from 'next/link';
import { Wallet, Ticket, BadgeCheck, Coins, Hourglass, Target, ClipboardList, CircleX, Banknote } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { resumoFechados, potencialFunil, serieMensal, porImobiliaria } from '@/lib/analitico';
import { EvolucaoMensal } from '@/components/Graficos';
import SimuladorCaixa from '@/components/SimuladorCaixa';

const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);
const rotPct = (arr) => (arr.length === 1 ? `${arr[0]}%` : 'variável');
const limita = (x) => Math.max(0, Math.min(100, x));

// Paleta do painel de comando (fundo escuro, um acento por assunto)
const COR = { ciano: 'var(--c-ciano)', verde: 'var(--c-verde)', azul: 'var(--c-azul)', ambar: 'var(--c-ambar)', rosa: 'var(--c-rosa)', violeta: 'var(--c-violeta)', cinza: 'var(--c-cinza)' };

// "R$ 10.939,43" -> R$ pequeno, reais grandes, centavos pequenos
function ValorGrande({ valor }) {
  const [inteiro, cent] = fmtBRL(Math.abs(valor)).replace(/^R\$\s*/, '').split(',');
  const neg = valor < 0;
  return (
    <span className="font-slab font-bold leading-none tabular-nums" style={{ color: neg ? COR.rosa : 'var(--p-txt)' }}>
      {neg && <span className="text-3xl mr-1">−</span>}
      <span className="text-xl text-marinho/75 mr-1.5">R$</span>
      <span className="text-5xl 2xl:text-6xl">{inteiro}</span>
      <span className="text-2xl text-marinho/75">,{cent}</span>
    </span>
  );
}

// Anel: quanto da receita vira caixa livre
function Anel({ pct, rotulo }) {
  const r = 54, c = 2 * Math.PI * r, v = limita(pct || 0);
  return (
    <div className="relative w-32 h-32 shrink-0" role="img" aria-label={`${pctTxt(pct)} ${rotulo}`}>
      <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--p-trilho)" strokeWidth="10" />
        <circle cx="64" cy="64" r={r} fill="none" stroke={COR.verde} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} style={{ filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--c-verde) 55%, transparent))' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-slab text-2xl font-bold tabular-nums text-marinho">{pctTxt(pct)}</span>
        <span className="text-xs text-marinho/75 leading-tight">{rotulo}</span>
      </div>
    </div>
  );
}

// Cartão escuro com um fio de luz no topo
function Painel({ titulo, nota, cor = COR.verde, className = '', children }) {
  return (
    <section className={`relative overflow-hidden rounded-2xl border border-linha bg-white ${className}`}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, ${cor}, transparent 70%)` }} />
      {(titulo || nota) && (
        <header className="px-5 pt-4 pb-2 flex items-baseline justify-between gap-3 flex-wrap">
          <h3 className="text-xs font-bold uppercase tracking-widest text-marinho">{titulo}</h3>
          {nota && <span className="text-xs text-marinho/75">{nota}</span>}
        </header>
      )}
      <div className="px-5 pb-5 pt-2">{children}</div>
    </section>
  );
}

// Indicador grande do topo
function Tile({ icone: Icone, cor, rotulo, valor, sub, alerta = false }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-linha bg-white p-5">
      <span aria-hidden="true" className="absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl" style={{ background: `color-mix(in srgb, ${cor} var(--brilho), transparent)` }} />
      <div className="relative flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-marinho">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}><Icone size={18} /></span>
        {rotulo}
      </div>
      <div className="relative font-slab text-3xl font-bold tabular-nums mt-3 whitespace-nowrap" style={{ color: alerta ? COR.rosa : 'var(--p-txt)' }}>{valor}</div>
      <div className="relative text-xs text-marinho/75 mt-1.5 leading-snug">{sub}</div>
    </div>
  );
}

// Linha de indicador compacta (ícone, rótulo, valor, explicação e barra opcional)
function Indicador({ icone: Icone, cor, rotulo, valor, sub, barra = null }) {
  return (
    <div className="py-3 border-t border-linha first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-sm text-marinho"><Icone size={16} style={{ color: cor }} />{rotulo}</span>
        <b className="font-slab text-lg tabular-nums text-marinho whitespace-nowrap">{valor}</b>
      </div>
      {barra != null && <div className="h-1.5 rounded-full bg-marinho/10 overflow-hidden mt-2"><div className="h-full rounded-full" style={{ width: `${limita(barra)}%`, background: cor }} /></div>}
      <div className="text-xs text-marinho/75 mt-1.5 leading-snug">{sub}</div>
    </div>
  );
}

// Cascata: colunas do que o cliente paga até o caixa livre. Cada coluna mostra o valor, a barra, o nome, a explicação e o % do faturamento.
function Cascata({ linhas, max }) {
  const alt = 230;
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <ul className="flex gap-2 min-w-[640px]">
        {linhas.map((d) => {
          const ini = Math.min(d.de, d.ate), tam = Math.abs(d.ate - d.de);
          return (
            <li key={d.nome} className={`flex-1 min-w-0 text-center rounded-xl px-1 py-2 ${d.destaque ? 'bg-verde-claro' : ''}`}>
              <b className={`block font-mono tabular-nums text-sm whitespace-nowrap ${d.total ? 'text-marinho' : 'text-marinho'}`} style={d.destaque ? { color: d.negativo ? COR.rosa : COR.verde } : undefined}>{d.rotulo}</b>
              <div className="relative mx-auto my-2 w-12 rounded-md bg-marinho/5" style={{ height: alt }}>
                <div className="absolute inset-x-0 rounded-md" style={{ bottom: `${limita((ini / max) * 100)}%`, height: `max(4px, ${limita((tam / max) * 100)}%)`, background: d.cor }} />
              </div>
              <span className={`block text-sm leading-tight ${d.total ? 'font-bold text-marinho' : 'text-marinho'}`}>{d.nome}</span>
              {d.nota && <span className="block text-xs text-marinho/75 leading-tight mt-0.5">{d.nota}</span>}
              <span className="block font-mono tabular-nums text-xs text-marinho/75 mt-1">{d.sub} do fat.</span>
            </li>
          );
        })}
      </ul>
    </div>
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
    { nome: 'Prestador', nota: 'mão de obra + material', de: f.receita, ate: f.receita - f.prestador, cor: COR.cinza, rotulo: neg(f.prestador), sub: pf(f.prestador) },
    { nome: 'Margem bruta', de: 0, ate: f.margem, cor: COR.azul, rotulo: fmtBRL(f.margem), sub: pf(f.margem), total: true },
    { nome: 'Imobiliária', nota: `${rotPct(f.pctImob)} do total do orçamento`, de: f.margem, ate: f.lucroAntes, cor: COR.ambar, rotulo: neg(f.imob), sub: pf(f.imob) },
    { nome: 'Lucro antes da equipe', de: 0, ate: f.lucroAntes, cor: COR.azul, rotulo: fmtBRL(f.lucroAntes), sub: pf(f.lucroAntes), total: true },
    { nome: 'Minha equipe', nota: `${rotPct(f.pctEquipe)} do lucro líquido`, de: f.lucroAntes, ate: f.sobra, cor: COR.violeta, rotulo: neg(f.equipe), sub: pf(f.equipe) },
    { nome: 'Caixa livre', nota: 'o que sobra para mim', de: 0, ate: f.sobra, cor: f.sobra >= 0 ? COR.verde : COR.rosa, rotulo: fmtBRL(f.sobra), sub: pf(f.sobra), total: true, destaque: true, negativo: f.sobra < 0 },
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

  // Linha do caixa livre por mês (mini gráfico do topo)
  const n = serie.length, maxC = Math.max(1, ...serie.map((x) => x.caixa)), minC = Math.min(0, ...serie.map((x) => x.caixa));
  const sx = (k) => 40 + (n > 1 ? (k * 380) / (n - 1) : 190);
  const sy = (val) => 104 - ((val - minC) / (maxC - minC || 1)) * 70;
  const pts = serie.map((x, k) => [sx(k), sy(x.caixa)]);
  const linha = pts.length ? 'M' + pts.map((q) => q.join(' ')).join(' L') : '';
  const area = pts.length ? `${linha} L${pts[pts.length - 1][0]} 126 L${pts[0][0]} 126 Z` : '';
  const kRot = (x) => `R$ ${Math.round(x).toLocaleString('pt-BR')}`;

  return (
    <div className="mb-8 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-1 pb-6 space-y-4" data-analitico>
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest" style={{ color: COR.verde }}>Visão do dono</div>
          <h2 className="font-slab text-2xl font-bold text-marinho">Resultado{escopo ? ` — ${escopo}` : ''}</h2>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-marinho bg-marinho/5 border border-linha rounded-full px-3 py-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: COR.verde }} />
          Base: {f.qtd} orçamento(s) fechados (aprovados, em execução e finalizados)
        </span>
      </div>

      {/* Topo: caixa livre + evolução mensal do caixa + para cada R$ 100 */}
      <section data-resultado className="relative overflow-hidden rounded-2xl border border-verde/40 p-5 sm:p-7 space-y-6" style={{ background: 'radial-gradient(70% 120% at 100% 0%, color-mix(in srgb, var(--c-verde) var(--brilho), transparent), transparent 60%), var(--card)' }}>
        <div className="grid lg:grid-cols-2 gap-8">
          <div className="min-w-0 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-marinho">
              <span className="relative flex w-2 h-2"><span className="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping" style={{ background: COR.verde }} /><span className="relative inline-flex w-2 h-2 rounded-full" style={{ background: COR.verde }} /></span>
              Caixa livre · lucro líquido do que já fechou
            </div>
            <div><ValorGrande valor={f.sobra} /></div>
            <div className="text-sm text-marinho">{pctTxt(f.sobraPct)} de margem líquida sobre {fmtBRL(f.receita)} faturados</div>
            <div>
              <div className="flex items-baseline justify-between gap-3 text-xs text-marinho/75 mb-1.5"><span>Já realizado ({Math.round(realizadoPct)}%)</span><span>A realizar ({100 - Math.round(realizadoPct)}%)</span></div>
              <div className="h-3 rounded-full bg-marinho/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${realizadoPct}%`, background: `linear-gradient(90deg, color-mix(in srgb, var(--c-verde) 70%, #000), ${COR.verde})`, boxShadow: '0 0 12px color-mix(in srgb, var(--c-verde) 45%, transparent)' }} /></div>
              <div className="flex justify-between gap-4 mt-2.5">
                <div><b className="font-mono tabular-nums text-lg text-marinho">{fmtBRL(f.sobraRealizada)}</b><span className="block text-xs text-marinho/75">proporcional ao já recebido</span></div>
                <div className="text-right"><b className="font-mono tabular-nums text-lg text-marinho">{fmtBRL(f.sobraAReceber)}</b><span className="block text-xs text-marinho/75">quando o cliente pagar o resto</span></div>
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-widest text-marinho mb-1">Caixa livre por mês · últimos {n} meses</div>
            <svg viewBox="0 0 460 150" className="w-full" role="img" aria-label={`Caixa livre por mês: ${serie.map((x) => `${x.mes} ${kRot(x.caixa)}`).join(', ')}`}>
              <defs><linearGradient id="gCaixa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--c-verde)" stopOpacity=".35" /><stop offset="1" stopColor="var(--c-verde)" stopOpacity="0" /></linearGradient></defs>
              {area && <path d={area} fill="url(#gCaixa)" />}
              {linha && <path d={linha} fill="none" stroke="var(--c-verde)" strokeWidth="3" strokeLinejoin="round" />}
              {serie.map((x, k) => (
                <g key={x.mes + k}>
                  <circle cx={pts[k][0]} cy={pts[k][1]} r="4.5" fill="var(--card)" stroke="var(--c-verde)" strokeWidth="2.5" />
                  <text x={pts[k][0]} y={pts[k][1] - 12} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--p-txt)">{kRot(x.caixa)}</text>
                  <text x={pts[k][0]} y="146" textAnchor="middle" fontSize="12" fill="var(--p-mut)">{x.mes}</text>
                </g>
              ))}
            </svg>
          </div>
        </div>
        {centavos.length > 0 && (
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-marinho mb-2">Para cada R$ 100 que o cliente paga</div>
            <div className="flex h-4 rounded-full overflow-hidden bg-marinho/10 gap-0.5">
              {centavos.map(([nome, , p, c]) => <div key={nome} title={`${nome}: ${pctTxt(p)}`} style={{ width: `${limita(p)}%`, background: c }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-8 gap-y-2 mt-3">
              {centavos.map(([nome, d, p, c]) => (
                <li key={nome} className="flex items-start gap-2 text-sm">
                  <span className="w-2.5 h-2.5 rounded-sm mt-1.5 shrink-0" style={{ background: c }} />
                  <span className="leading-tight"><span className="text-marinho">{nome}</span> <b className="font-mono tabular-nums text-marinho">R$ {p.toFixed(2).replace('.', ',')}</b><span className="block text-xs text-marinho/75">{d}</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Os quatro números do dinheiro */}
      <div className="grid grid-cols-1 min-[560px]:grid-cols-2 xl:grid-cols-4 gap-4">
        <Tile icone={Banknote} cor={COR.ciano} rotulo="Faturamento" valor={fmtBRL(f.receita)} sub={`o que o cliente paga · ${f.qtd} fechados`} />
        <Tile icone={Coins} cor={COR.azul} rotulo="Margem bruta" valor={fmtBRL(f.margem)} sub={`${pctTxt(f.margemPct)} do faturamento · antes das comissões`} />
        <Tile icone={Coins} cor={COR.ambar} rotulo="Lucro antes da equipe" valor={fmtBRL(f.lucroAntes)} sub={`${pf(f.lucroAntes)} do faturamento · depois da imobiliária`} />
        <Tile icone={Wallet} cor={COR.rosa} rotulo="A receber dos clientes" valor={fmtBRL(f.aReceber)} sub={`recebido ${fmtBRL(f.recebido)} de ${fmtBRL(f.receita)} (${Math.round(recebidoPct)}%)`} alerta={v.atraso.qtd > 0} />
      </div>

      {/* Cascata + funil e indicadores */}
      <div className="grid xl:grid-cols-12 gap-4">
        <Painel className="xl:col-span-7" titulo="Do cliente ao caixa livre" nota="cascata do resultado" cor={COR.azul}>
          {f.qtd ? (
            <>
              <Cascata linhas={linhas} max={f.receita || 1} />
              <p className="text-xs text-marinho/75 mt-3 leading-relaxed">Margem bruta = o que não vai para o prestador. A comissão da imobiliária é sobre o total do orçamento. A da equipe é sobre o lucro que sobra depois do prestador e da imobiliária. Caixa livre = lucro menos a comissão da equipe.</p>
            </>
          ) : <p className="text-sm text-marinho/75">Ainda não há orçamentos fechados neste filtro.</p>}
        </Painel>
        <Painel className="xl:col-span-5" titulo="Funil de orçamentos" nota="em R$" cor={COR.ambar}>
          {funilLinhas.map((x) => (
            <Indicador key={x.rotulo} icone={x.icone} cor={x.cor} rotulo={x.rotulo} valor={fmtBRL(x.valor)} sub={x.sub} barra={(x.valor / maxFunil) * 100} />
          ))}
          <div className="mt-4 pt-4 border-t border-linha grid sm:grid-cols-3 gap-4">
            <div><div className="text-xs text-marinho/75 inline-flex items-center gap-1.5"><Coins size={14} style={{ color: COR.ambar }} />Comissões a pagar</div><b className="block font-slab text-lg tabular-nums text-marinho">{fmtBRL(f.imob + f.equipe)}</b><span className="text-xs text-marinho/75">imobiliária {fmtBRL(f.imob)} · equipe {fmtBRL(f.equipe)}</span></div>
            <div><div className="text-xs text-marinho/75 inline-flex items-center gap-1.5"><Ticket size={14} style={{ color: COR.ciano }} />Ticket médio</div><b className="block font-slab text-lg tabular-nums text-marinho">{fmtBRL(f.ticket)}</b><span className="text-xs text-marinho/75">margem bruta média {pctTxt(f.margemPct)}</span></div>
            <div><div className="text-xs text-marinho/75 inline-flex items-center gap-1.5"><BadgeCheck size={14} style={{ color: COR.verde }} />Taxa de aprovação</div><b className="block font-slab text-lg tabular-nums text-marinho">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</b><span className="text-xs text-marinho/75">{v.aprovados.qtd} aprovados de {v.decididos} decididos</span></div>
          </div>
        </Painel>
      </div>

      {/* Evolução + simulador */}
      <div className="grid xl:grid-cols-12 gap-4">
        <Painel className="xl:col-span-7" titulo="Evolução mensal" nota="por mês de aprovação, últimos 6 meses" cor={COR.ciano}>
          <EvolucaoMensal dados={serie} altura={320} escuro />
        </Painel>
        <Painel className="xl:col-span-5" titulo="Simulador · e se…?" nota="arraste e veja o caixa livre mudar" cor={COR.verde}>
          <SimuladorCaixa receita={f.receita} margem={f.margem} imob={f.imob} equipe={f.equipe} lucroAntes={f.lucroAntes} funilReceita={funil.receita} funilMargem={funil.margem} aprovacao={v.taxaAprovacao} />
        </Painel>
      </div>

      {mostraRanking && (
        <Painel titulo="Desempenho por imobiliária" nota="clique no nome para filtrar · ordenado por caixa livre" cor={COR.verde}>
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
                  <tr key={x.id} className="border-b border-linha hover:bg-papel">
                    <td className="px-5 py-2.5"><Link href={`?cliente=${x.id}`} className="font-semibold text-marinho hover:underline">{x.nome}</Link></td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{x.qtd}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.receita)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-marinho/75">{fmtBRL(x.prestador)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{fmtBRL(x.margem)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{pctTxt(x.margemPct)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-marinho/75">{fmtBRL(x.imob + x.equipe)}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-bold" style={{ color: x.sobra >= 0 ? COR.verde : COR.rosa }}>{fmtBRL(x.sobra)}</td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums">{x.taxa != null ? `${x.taxa}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-marinho bg-marinho/5">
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
