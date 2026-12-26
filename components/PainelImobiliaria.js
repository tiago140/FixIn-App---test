import { Wallet, BadgeCheck, Hourglass, ClipboardList, CircleCheck, CircleX, Banknote, Percent, TriangleAlert, Hammer, Ticket } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo, ESTAGIOS_APROVADO } from '@/lib/painel';
import { EvolucaoMensal } from '@/components/Graficos';

const COR = { ciano: 'var(--c-ciano)', verde: 'var(--c-verde)', azul: 'var(--c-azul)', ambar: 'var(--c-ambar)', rosa: 'var(--c-rosa)' };
const limita = (x) => Math.max(0, Math.min(100, x));
const nv = (x) => Number(x) || 0;

function Painel({ titulo, nota, cor = COR.verde, className = '', children }) {
  return (
    <section className={`relative overflow-hidden rounded-2xl border border-linha bg-white ${className}`}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, ${cor}, transparent 70%)` }} />
      <header className="px-5 pt-4 pb-2 flex items-baseline justify-between gap-3 flex-wrap">
        <h3 className="text-xs font-bold uppercase tracking-widest text-marinho/75">{titulo}</h3>
        {nota && <span className="text-xs text-marinho/75">{nota}</span>}
      </header>
      <div className="px-5 pb-5 pt-2">{children}</div>
    </section>
  );
}

function Tile({ icone: Icone, cor, rotulo, valor, sub, alerta = false }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-linha bg-white p-5">
      <span aria-hidden="true" className="absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl" style={{ background: `color-mix(in srgb, ${cor} var(--brilho), transparent)` }} />
      <div className="relative flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-marinho/75">
        <span className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}><Icone size={18} /></span>
        {rotulo}
      </div>
      <div className="relative font-slab text-3xl font-bold tabular-nums mt-3 whitespace-nowrap" style={{ color: alerta ? COR.rosa : 'var(--p-txt)' }}>{valor}</div>
      <div className="relative text-xs text-marinho/75 mt-1.5 leading-snug">{sub}</div>
    </div>
  );
}

// Painel da imobiliária, no mesmo desenho do painel do dono.
//  - administrador (veValores === true): valores a preço cheio e a comissão DELA. Nunca custo, margem nem nada da FixIn.
//  - operacional (veValores === false): só quantidades, nenhum R$.
export default function PainelImobiliaria({ orcamentos, veValores = false, agora = new Date() }) {
  const lista = orcamentos || [];
  const v = visaoDoTodo(lista, agora);
  const ver = veValores === true;
  const aprovados = lista.filter((o) => ESTAGIOS_APROVADO.includes(o.status));
  const finalizados = lista.filter((o) => o.status === 'finalizado').length;
  const emExecucao = lista.filter((o) => o.status === 'em_execucao').length;

  // comissão da imobiliária sobre os aprovados (a visão só entrega o percentual DELA)
  const comAprov = aprovados.filter((o) => o.comissao_percentual != null);
  const comissaoDe = (o, base) => (base * nv(o.comissao_percentual)) / 100;
  const comissaoTotal = comAprov.reduce((a, o) => a + comissaoDe(o, nv(o.total)), 0);
  const comissaoPaga = comAprov.reduce((a, o) => a + comissaoDe(o, Math.min(nv(o.valor_pago), nv(o.total))), 0);
  const pcts = [...new Set(comAprov.map((o) => nv(o.comissao_percentual)))];
  const pctRot = pcts.length === 1 ? `${pcts[0]}%` : pcts.length ? 'variada' : '—';
  const realizadoPct = comissaoTotal > 0 ? limita((comissaoPaga / comissaoTotal) * 100) : 0;
  const ticket = aprovados.length ? v.aprovados.valor / aprovados.length : 0;
  const recebidoPct = v.aprovados.valor > 0 ? (v.aprovados.recebido / v.aprovados.valor) * 100 : 0;

  // últimos 6 meses (mês da aprovação; sem data, mês de criação)
  const serie = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1); serie.push({ a: d.getFullYear(), m: d.getMonth(), mes: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), faturamento: 0, margem: 0, caixa: 0 }); }
  for (const o of comAprov) {
    const d = new Date(o.aprovado_em || o.criado_em);
    const k = serie.find((x) => x.a === d.getFullYear() && x.m === d.getMonth());
    if (k) { k.faturamento += nv(o.total); k.caixa += comissaoDe(o, nv(o.total)); }
  }

  const taxa = v.taxaAprovacao;

  return (
    <div className="mb-8 space-y-4" data-painel-imobiliaria>
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest" style={{ color: COR.verde }}>{ver ? 'Sua visão' : 'Visão geral'}</div>
          <h2 className="font-slab text-2xl font-bold text-marinho">Seus orçamentos</h2>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-marinho bg-marinho/5 border border-linha rounded-full px-3 py-1">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: COR.verde }} />
          {v.total.qtd} orçamento(s) · {aprovados.length} aprovado(s)
        </span>
      </div>

      {ver ? (
        <section data-sua-comissao className="relative overflow-hidden rounded-2xl border border-verde/40 p-5 sm:p-7" style={{ background: 'radial-gradient(70% 120% at 100% 0%, color-mix(in srgb, var(--c-verde) var(--brilho), transparent), transparent 60%), var(--card)' }}>
          <div className="grid lg:grid-cols-2 gap-8">
            <div className="space-y-4 min-w-0">
              <div className="text-xs font-semibold uppercase tracking-widest text-marinho">Sua comissão · {pctRot} sobre cada orçamento aprovado</div>
              <div className="font-slab font-bold leading-none tabular-nums text-marinho"><span className="text-xl text-marinho/75 mr-1.5">R$</span><span className="text-5xl 2xl:text-6xl">{fmtBRL(comissaoTotal).replace(/^R\$\s*/, '').split(',')[0]}</span><span className="text-2xl text-marinho/75">,{fmtBRL(comissaoTotal).split(',')[1]}</span></div>
              <div className="text-sm text-marinho">nos {comAprov.length} orçamento(s) aprovados</div>
              <div>
                <div className="flex items-baseline justify-between gap-3 text-xs text-marinho/75 mb-1.5"><span>Sobre o que o cliente já pagou ({Math.round(realizadoPct)}%)</span><span>A receber ({100 - Math.round(realizadoPct)}%)</span></div>
                <div className="h-3 rounded-full bg-marinho/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${realizadoPct}%`, background: COR.verde }} /></div>
                <div className="flex justify-between gap-4 mt-2.5">
                  <div><b className="font-mono tabular-nums text-lg text-marinho">{fmtBRL(comissaoPaga)}</b><span className="block text-xs text-marinho/75">já corresponde a pagamentos feitos</span></div>
                  <div className="text-right"><b className="font-mono tabular-nums text-lg text-marinho">{fmtBRL(Math.max(0, comissaoTotal - comissaoPaga))}</b><span className="block text-xs text-marinho/75">quando o cliente pagar o resto</span></div>
                </div>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-widest text-marinho mb-1">Sua comissão e o valor aprovado por mês</div>
              <EvolucaoMensal dados={serie} altura={230} semMargem nomeCaixa="Sua comissão" />
            </div>
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-2xl border border-verde/40 p-5 sm:p-7" style={{ background: 'radial-gradient(70% 120% at 100% 0%, color-mix(in srgb, var(--c-verde) var(--brilho), transparent), transparent 60%), var(--card)' }}>
          <div className="text-xs font-semibold uppercase tracking-widest text-marinho">Orçamentos aprovados</div>
          <div className="font-slab text-6xl font-bold tabular-nums text-marinho mt-3 leading-none">{aprovados.length}</div>
          <div className="text-sm text-marinho mt-2">{emExecucao} em execução · {finalizados} finalizado(s) · taxa de aprovação {taxa != null ? `${taxa}%` : '—'}</div>
        </section>
      )}

      <div className="grid grid-cols-1 min-[560px]:grid-cols-2 xl:grid-cols-4 gap-4">
        {ver ? (
          <>
            <Tile icone={Banknote} cor={COR.ciano} rotulo="Valor aprovado" valor={fmtBRL(v.aprovados.valor)} sub={`${aprovados.length} orçamento(s) aprovados`} />
            <Tile icone={Wallet} cor={COR.verde} rotulo="Já pago pelos clientes" valor={fmtBRL(v.aprovados.recebido)} sub={`${Math.round(recebidoPct)}% do valor aprovado`} />
            <Tile icone={Hourglass} cor={COR.ambar} rotulo="Falta receber" valor={fmtBRL(Math.max(0, v.aprovados.valor - v.aprovados.recebido))} sub={v.atraso.qtd > 0 ? `${v.atraso.qtd} com pagamento em atraso` : 'nenhum pagamento em atraso'} alerta={v.atraso.qtd > 0} />
            <Tile icone={Ticket} cor={COR.azul} rotulo="Ticket médio" valor={fmtBRL(ticket)} sub="valor médio por orçamento aprovado" />
          </>
        ) : (
          <>
            <Tile icone={Hourglass} cor={COR.azul} rotulo="Aguardando você" valor={v.aguardando.qtd} sub={v.aguardando.maisAntigoDias >= 8 ? `o mais antigo há ${v.aguardando.maisAntigoDias} dias` : 'orçamentos enviados para aprovação'} />
            <Tile icone={TriangleAlert} cor={COR.rosa} rotulo="Em atraso" valor={v.atraso.qtd} sub="com pagamento pendente" alerta={v.atraso.qtd > 0} />
            <Tile icone={Hammer} cor={COR.ciano} rotulo="Em execução" valor={emExecucao} sub="obras em andamento" />
            <Tile icone={CircleCheck} cor={COR.verde} rotulo="Finalizados" valor={finalizados} sub="obras entregues" />
          </>
        )}
      </div>

      <div className="rounded-2xl border border-linha bg-white px-5 py-4 flex flex-wrap gap-x-10 gap-y-2 text-sm text-marinho">
        <span className="inline-flex items-center gap-2"><BadgeCheck size={16} style={{ color: COR.verde }} />Taxa de aprovação <b className="font-slab text-lg tabular-nums">{taxa != null ? `${taxa}%` : '—'}</b><span className="text-xs text-marinho/75">{v.aprovados.qtd} aprovados de {v.decididos} decididos</span></span>
        <span className="inline-flex items-center gap-2"><Hourglass size={16} style={{ color: COR.azul }} />Aguardando você <b className="font-slab text-lg tabular-nums">{v.aguardando.qtd}</b>{ver && <span className="text-xs text-marinho/75">{fmtBRL(v.aguardando.valor)}</span>}</span>
        <span className="inline-flex items-center gap-2"><ClipboardList size={16} style={{ color: COR.ambar }} />Sendo orçados pela FixIn <b className="font-slab text-lg tabular-nums">{v.aOrcar.qtd}</b></span>
        <span className="inline-flex items-center gap-2"><CircleX size={16} style={{ color: COR.rosa }} />Recusados <b className="font-slab text-lg tabular-nums">{v.recusados.qtd}</b>{ver && <span className="text-xs text-marinho/75">{fmtBRL(v.recusados.valor)}</span>}</span>
        {ver && pcts.length > 0 && <span className="inline-flex items-center gap-2"><Percent size={16} style={{ color: COR.ambar }} />Sua comissão <b className="font-slab text-lg tabular-nums">{pctRot}</b></span>}
      </div>
    </div>
  );
}
