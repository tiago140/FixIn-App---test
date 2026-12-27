import Link from 'next/link';
import { AlertTriangle, Clock, Percent, Wallet } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { funilDoPainel, gruposDoPainel } from '@/lib/painel';
import { RoscaComLista } from '@/components/PainelGraficos';
import ListaOrcamentos from '@/components/ListaOrcamentos';
import OrcamentoLinha from '@/components/OrcamentoLinha';

const TETO_NA_LISTA = 120; // acima disso o resto só na tela Orçamentos (evita página gigante)

// As peças dos painéis: todo indicador do sistema sai daqui, sempre com um gráfico junto do número.
export const inteiro = (v) => `${v < 0 ? '−' : ''}R$ ${Math.abs(Math.round(v)).toLocaleString('pt-BR')}`;

export function Quadro({ titulo, sub, className = '', children }) {
  return (
    <section aria-label={titulo} className={`painel p-5 ${className}`}>
      <h2 className="text-sm font-semibold text-marinho">{titulo}</h2>
      {sub && <p className="text-xs text-marinho/75 mt-0.5">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Numero({ icone: Icone, cor, nome, valor, nota, erro, children }) {
  return (
    <section aria-label={nome} className="painel p-5 flex flex-col text-marinho">
      <div className="flex items-center gap-2.5 text-sm text-marinho/75"><span aria-hidden="true" className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}><Icone size={17} /></span>{nome}</div>
      <p className="text-[28px] font-semibold leading-tight mt-3 whitespace-nowrap">{valor}</p>
      <p className={`text-xs mt-0.5 ${erro ? 'text-erro font-semibold' : 'text-marinho/75'}`}>{nota}</p>
      <div className="mt-auto pt-3 min-h-[64px] flex flex-col justify-end">{children}</div>
    </section>
  );
}

// Barra partida em pedaços proporcionais. partes: [{ nome, valor, cor }]
export function BarraPartida({ partes, fmt }) {
  const ativas = partes.filter((p) => p.valor > 0), soma = ativas.reduce((a, p) => a + p.valor, 0) || 1;
  return (
    <>
      <div className="flex gap-0.5 h-3 rounded-full overflow-hidden" aria-hidden="true">{ativas.map((p) => <span key={p.nome} title={`${p.nome}: ${fmt(p.valor)}`} style={{ width: `${(p.valor / soma) * 100}%`, background: p.cor }} />)}</div>
      <ul className="flex flex-wrap gap-x-3 gap-y-0.5 mt-2 text-xs text-marinho/75">{ativas.map((p) => <li key={p.nome} className="flex items-center gap-1.5"><span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: p.cor }} />{p.nome}</li>)}</ul>
    </>
  );
}

// Quanto falta receber (ou pagar), com o que já entrou, o que está no prazo e o que atrasou. atraso: { qtd, valor }
export function Falta({ nome, pago, falta, atraso, rotuloPago = 'Recebido' }) {
  const atrasou = atraso.qtd > 0;
  return (
    <Numero icone={atrasou ? AlertTriangle : Wallet} cor={atrasou ? 'var(--g-erro)' : 'var(--v1)'} nome={nome} valor={inteiro(falta)} erro={atrasou} nota={atrasou ? `${inteiro(atraso.valor)} em atraso` : 'nada em atraso'}>
      <BarraPartida fmt={fmtBRL} partes={[{ nome: rotuloPago, valor: pago, cor: 'var(--v3)' }, { nome: 'No prazo', valor: Math.max(0, falta - atraso.valor), cor: 'var(--v1)' }, { nome: 'Atrasado', valor: atraso.valor, cor: 'var(--g-erro)' }]} />
    </Numero>
  );
}

// Orçamentos sem resposta, por tempo de espera. veValores = false (operacional da imobiliária): só a quantidade.
export function Espera({ nome, v, veValores = false }) {
  return (
    <Numero icone={Clock} cor="var(--v1)" nome={nome} valor={veValores ? inteiro(v.aguardando.valor) : v.aguardando.qtd} nota={v.aguardando.qtd ? `${veValores ? `${v.aguardando.qtd} ` : ''}orçamento(s), por tempo de espera` : 'nada esperando'}>
      <BarraPartida fmt={(n) => `${n} orçamento(s)`} partes={v.espera.map((e, i) => ({ nome: ['até 3 dias', '4 a 7', '8 a 14', 'mais de 14'][i], valor: e.qtd, cor: `var(--e${i + 1})` }))} />
    </Numero>
  );
}

export function TaxaAprovacao({ v, nota }) {
  return (
    <Numero icone={Percent} cor="var(--v4)" nome="Taxa de aprovação" valor={v.taxaAprovacao == null ? 'Sem dados' : `${v.taxaAprovacao}%`} nota={`${v.aprovados.qtd} de ${v.decididos} decididos`}>
      <Medidor pct={v.taxaAprovacao || 0} cor="var(--v4)" />
      <p className="text-xs text-marinho/75 mt-2">{nota}</p>
    </Numero>
  );
}

export function Medidor({ pct, cor }) {
  return <div className="h-3 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }} aria-hidden="true"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: cor }} /></div>;
}

export function Funil({ orcamentos, className }) {
  const etapas = funilDoPainel(orcamentos), topo = Math.max(1, etapas[0].qtd);
  return (
    <Quadro titulo="Funil dos orçamentos" sub="do pedido ao pagamento" className={className}>
      <ol className="space-y-2 text-sm text-marinho">
        {etapas.map((e, i) => (
          <li key={e.nome} className="grid grid-cols-[88px_minmax(0,1fr)_44px] items-center gap-3">
            <span>{e.nome}</span>
            <span className="flex justify-center"><span className="h-9 rounded-md flex items-center justify-center font-semibold tabular-nums" style={{ width: `${Math.max(12, (e.qtd / topo) * 100)}%`, background: 'var(--v1)', color: '#fff', opacity: 1 - i * 0.06 }}>{e.qtd}</span></span>
            <span className="text-right text-xs text-marinho/75 tabular-nums">{Math.round((e.qtd / topo) * 100)}%</span>
          </li>
        ))}
      </ol>
    </Quadro>
  );
}

// Barras deitadas em pedaços, da maior para a menor, todas na mesma escala. itens: [{ chave, nome, href, valor, partes }]; legenda: [[nome, cor]]
export function BarrasEmPartes({ itens, legenda }) {
  const max = Math.max(1, ...itens.map((x) => x.valor));
  return (
    <>
      <ul className="space-y-3.5 text-sm text-marinho">
        {itens.map((x) => (
          <li key={x.chave}>
            <div className="flex items-baseline justify-between gap-3"><Link href={x.href} title={x.nome} className="min-w-0 truncate hover:underline">{x.nome}</Link><b className="font-semibold tabular-nums whitespace-nowrap">{fmtBRL(x.valor)}</b></div>
            <div className="h-3 mt-1.5 rounded-full overflow-hidden" style={{ background: 'var(--p-trilho)' }}>
              <div className="flex gap-0.5 h-full" style={{ width: `${Math.max(1, (x.valor / max) * 100)}%` }}>{x.partes.map((v, i) => v > 0 && <span key={legenda[i][0]} title={`${legenda[i][0]}: ${fmtBRL(v)}`} style={{ flexGrow: v, background: legenda[i][1] }} />)}</div>
            </div>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-4 text-xs text-marinho/75">{legenda.map(([nome, cor]) => <li key={nome} className="flex items-center gap-1.5"><span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: cor }} />{nome}</li>)}</ul>
    </>
  );
}

// Rosca das situações com a lista de orçamentos ao lado. papel: 'master' | 'imobiliaria'.
// veValores = false: nenhum R$ sai do servidor. veTotais = false: cada orçamento com valor, sem a soma da situação.
export function OrcamentosPorSituacao({ orcamentos, papel = 'master', veValores = true, veTotais = veValores, agora = new Date(), className = '' }) {
  const master = papel === 'master';
  const [base, todos] = master ? ['/master/orcamentos', '/master/orcamentos'] : ['/imobiliaria/orcamentos', '/imobiliaria/kanban'];
  const grupos = gruposDoPainel(orcamentos, agora).filter((g) => g.itens.length).map((g) => ({
    chave: g.chave, cor: g.cor, aparte: g.aparte, qtd: g.itens.length, rotulo: master ? g.rotulo : g.rotuloImob || g.rotulo,
    nota: g.aparte && !veTotais ? null : g.nota, valor: veTotais ? g.valor : null,
    conteudo: (
      <>
        <ListaOrcamentos limite={6}>{g.itens.slice(0, TETO_NA_LISTA).map((o) => <OrcamentoLinha key={o.id} o={o} basePath={base} mostrarCliente={master} veValores={veValores} papel={papel} />)}</ListaOrcamentos>
        {g.itens.length > TETO_NA_LISTA && <li className="pt-2.5"><Link href={todos} className="text-xs font-medium text-marinho/75 underline">Ver todos na tela Orçamentos</Link></li>}
      </>
    ),
  }));
  return <Quadro titulo="Orçamentos por situação" sub="clique numa cor para ver a lista" className={className}><RoscaComLista grupos={grupos} inicial="aguardando" total={orcamentos.length} nomeTotal="orçamentos" veTotais={veTotais} /></Quadro>;
}
