import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, FileSpreadsheet, HandCoins, Send, TrendingUp, Wallet } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { visaoDoTodo } from '@/lib/painel';
import { porImobiliaria, potencialFunil, resumoFechados, serieMensal } from '@/lib/analitico';
import { Barras, Cascata } from '@/components/financeiro/Financeiro';
import { Colunas, MiniArea } from '@/components/PainelGraficos';
import { Espera, Falta, Funil, inteiro, Numero, OrcamentosPorSituacao, Quadro, TaxaAprovacao } from '@/components/Quadros';
import Recolhivel from '@/components/Recolhivel';
import SimuladorCaixa from '@/components/SimuladorCaixa';

const ICONES = { atraso: AlertTriangle, espera: Clock, orcar: FileSpreadsheet, enviar: Send, aprovar: CheckCircle2, valores: HandCoins, pagar: Wallet };
const pctTxt = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d).replace('.', ',')}%`);

// Painel da equipe FixIn, no jeito de um quadro de BI: números com gráfico, colunas, cascata, funil e rosca que filtra a lista.
// dono = false (equipe): só quantidades; nenhum gráfico de dinheiro.
export default function PainelEquipe({ orcamentos, hoje, dono, escopo = null, agora = new Date() }) {
  const v = visaoDoTodo(orcamentos, agora);
  const acoes = hoje.filter((i) => i.n > 0);

  return (
    <div className="space-y-4" data-painel-equipe>
      {dono && <Numeros orcamentos={orcamentos} v={v} agora={agora} />}

      {acoes.length > 0 ? (
        <nav aria-label="Para resolver hoje" className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {acoes.map((i) => {
            const Icone = ICONES[i.icone] || Clock;
            return (
              <Link key={i.rotulo} href={i.href} className="flex items-center gap-3 rounded-[14px] px-4 py-3 text-marinho hover:brightness-95" style={{ background: i.icone === 'atraso' ? 'var(--t-erro)' : 'var(--t-alerta)' }}>
                <Icone size={20} className={`shrink-0 ${i.icone === 'atraso' ? 'text-erro' : 'text-alerta'}`} aria-hidden="true" /><b className="text-2xl font-semibold tabular-nums">{i.n}</b><span className="text-sm leading-tight">{i.rotulo}</span>
              </Link>
            );
          })}
        </nav>
      ) : <p className="text-sm text-marinho/75">Tudo em dia. Nada esperando por você.</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12 gap-4">
        {dono && <Dinheiro orcamentos={orcamentos} escopo={escopo} agora={agora} />}
        {dono && <CaixaLivre orcamentos={orcamentos} />}
        <Funil orcamentos={orcamentos} className={dono ? 'lg:col-span-5' : 'lg:col-span-12'} />
        <OrcamentosPorSituacao orcamentos={orcamentos} veTotais={dono} agora={agora} className="lg:col-span-12" />
      </div>

      {dono && <Tabelas orcamentos={orcamentos} v={v} escopo={escopo} />}
    </div>
  );
}

function Numeros({ orcamentos, v, agora }) {
  const f = resumoFechados(orcamentos);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <Numero icone={TrendingUp} cor="var(--v3)" nome="Caixa livre" valor={inteiro(f.sobra)} nota={`${inteiro(f.sobraRealizada)} já realizado`}><MiniArea dados={serieMensal(orcamentos, agora)} /></Numero>
      <Falta nome="A receber dos clientes" pago={f.recebido} falta={f.aReceber} atraso={v.atraso} />
      <Espera nome="Esperando a imobiliária" v={v} veValores />
      <TaxaAprovacao v={v} nota={`Ticket médio ${inteiro(f.ticket)}`} />
    </div>
  );
}

function Dinheiro({ orcamentos, escopo, agora }) {
  const imobs = porImobiliaria(orcamentos).filter((x) => x.receita > 0).sort((a, b) => b.receita - a.receita);
  const ranking = !escopo && imobs.length > 1;
  return (
    <>
      <Quadro titulo="Para onde foi o dinheiro de cada mês" sub="orçamentos aprovados, por mês de aprovação" className={ranking ? 'lg:col-span-8' : 'lg:col-span-12'}><Colunas dados={serieMensal(orcamentos, agora).map((d) => ({ nome: d.mes, Prestador: d.faturamento - d.margem, Comissões: d.margem - d.caixa, 'Caixa livre': d.caixa }))} series={[['Prestador', 'var(--v1)'], ['Comissões', 'var(--v2)'], ['Caixa livre', 'var(--v3)']]} /></Quadro>
      {ranking && <Quadro titulo="Quem mais fatura" sub="clique no nome para filtrar o painel" className="lg:col-span-4"><Barras cor="var(--v1)" itens={imobs.slice(0, 6).map((x) => ({ chave: x.id, nome: x.nome, valor: x.receita, href: `?cliente=${x.id}` }))} /></Quadro>}
    </>
  );
}

function CaixaLivre({ orcamentos }) {
  const f = resumoFechados(orcamentos);
  return (
    <Quadro titulo="Do que o cliente paga até o caixa livre" sub={`em reais, ${f.qtd} orçamento(s) aprovados${f.receita > 0 ? `, sobra ${pctTxt(f.sobraPct)}` : ''}`} className="lg:col-span-7">
      <Cascata etapas={[{ nome: 'Cliente paga', valor: f.receita, total: true, cor: 'var(--vn)' }, { nome: 'Prestador', valor: -f.prestador, cor: 'var(--v1)' }, { nome: 'Imobiliária', valor: -f.imob, cor: 'var(--v2)' }, { nome: 'Equipe', valor: -f.equipe, cor: 'var(--v2)' }, { nome: 'Caixa livre', valor: f.sobra, total: true, cor: f.sobra < 0 ? 'var(--g-erro)' : 'var(--v3)' }]} />
    </Quadro>
  );
}

// O que ainda é tabela ou simulação fica fechado no pé da página.
function Tabelas({ orcamentos, v, escopo }) {
  const f = resumoFechados(orcamentos), funil = potencialFunil(orcamentos), imobs = porImobiliaria(orcamentos);
  return (
    <div className="pt-4">
      {!escopo && imobs.length > 1 && (
        <Recolhivel titulo="Tabela por imobiliária" resumo={`${imobs.length} imobiliárias`}>
<div className="overflow-x-auto">
          <table className="[&_tr>*:first-child]:pl-0 [&_tr>*:last-child]:pr-0 w-full min-w-[38rem] text-sm">
            <thead>
              <tr className="text-sm font-semibold text-marinho/75 border-b border-linha">
                <th className="text-left font-semibold px-2 pb-2">Imobiliária</th>
                <th className="text-right font-semibold px-2 pb-2">Fechados</th>
                <th className="text-right font-semibold px-2 pb-2">Faturamento</th>
                <th className="text-right font-semibold px-2 pb-2">Margem %</th>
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
                  <td className="px-2 py-2.5 text-right tabular-nums">{pctTxt(x.margemPct)}</td>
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
                <td className="px-2 py-2.5 text-right tabular-nums">{pctTxt(f.margemPct)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums" style={f.sobra < 0 ? { color: 'var(--c-rosa)' } : undefined}>{fmtBRL(f.sobra)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{v.taxaAprovacao != null ? `${v.taxaAprovacao}%` : '—'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        </Recolhivel>
      )}
      <Recolhivel titulo="Simulador do caixa livre">
        <div className="max-w-xl"><SimuladorCaixa receita={f.receita} margem={f.margem} imob={f.imob} equipe={f.equipe} lucroAntes={f.lucroAntes} funilReceita={funil.receita} funilMargem={funil.margem} aprovacao={v.taxaAprovacao} /></div>
      </Recolhivel>
    </div>
  );
}
