'use client';

import { useEffect, useRef, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtBRL } from '@/lib/format';

const curto = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)} mil` : String(Math.round(v)));
const dica = { background: 'var(--card)', border: '1px solid var(--linha)', borderRadius: 10, color: 'var(--p-txt)', fontSize: 12, boxShadow: '0 4px 14px rgba(24,47,80,.12)' };

// Linha pequena do cartão de caixa livre.
export function MiniArea({ dados }) {
  return (
    <ResponsiveContainer width="100%" height={52}>
      <AreaChart data={dados} margin={{ top: 6, right: 4, left: 4, bottom: 2 }}>
        <Tooltip formatter={(v) => [fmtBRL(v), 'Caixa livre']} labelFormatter={(_, p) => p?.[0]?.payload?.mes} contentStyle={dica} />
        <Area type="monotone" dataKey="caixa" stroke="var(--v3)" strokeWidth={2} fill="var(--v3)" fillOpacity={0.14} isAnimationActive={false} activeDot={{ r: 4 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// Colunas em reais. series: [[nome, cor]]; empilhada: a coluna inteira é a soma das partes.
export function Colunas({ dados, series, empilhada = true, vazio = 'Sem orçamento aprovado nos últimos meses' }) {
  if (!dados.some((d) => series.some(([k]) => d[k]))) return <p className="h-[290px] flex items-center justify-center text-sm text-marinho/75">{vazio}</p>;
  return (
    <ResponsiveContainer width="100%" height={290}>
      <BarChart data={dados} stackOffset="sign" barGap={2} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--p-trilho)" vertical={false} />
        <XAxis dataKey="nome" tick={{ fontSize: 12, fill: 'var(--p-txt)' }} axisLine={{ stroke: 'var(--p-trilho)' }} tickLine={false} />
        <YAxis tick={{ fontSize: 12, fill: 'var(--p-mut)' }} axisLine={false} tickLine={false} tickFormatter={curto} width={64} />
        <Tooltip formatter={(v, n) => [fmtBRL(v), n]} labelFormatter={(m, p) => (empilhada ? `${m}, total ${fmtBRL((p || []).reduce((a, x) => a + x.value, 0))}` : m)} cursor={{ fill: 'var(--p-trilho)' }} contentStyle={dica} itemStyle={{ color: 'var(--p-txt)' }} />
        <Legend iconType="circle" iconSize={9} itemSorter={null} formatter={(n) => <span className="text-marinho">{n}</span>} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {series.map(([k, cor], i) => <Bar key={k} dataKey={k} stackId={empilhada ? 'm' : undefined} fill={cor} stroke="var(--card)" strokeWidth={2} radius={!empilhada || i === series.length - 1 ? [5, 5, 0, 0] : 0} maxBarSize={52} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

// Rosca das situações com a lista ao lado: clicar na fatia ou no nome troca a lista.
// grupos: [{ chave, rotulo, nota, cor, qtd, valor, aparte, conteudo }]; aparte = não entra na rosca (atraso repete orçamentos aprovados).
export function RoscaComLista({ grupos, inicial, total, nomeTotal, veTotais }) {
  const [sel, setSel] = useState((grupos.find((g) => g.chave === inicial) || grupos[0])?.chave);
  const quadro = useRef(null);
  // a faixa "para resolver hoje" aponta para #atraso, #aguardando...: escolhe a situação e rola até aqui
  const chaves = grupos.map((g) => g.chave).join();
  useEffect(() => {
    const ir = (e) => {
      const k = e?.type === 'click' ? e.target.closest?.('a[href^="#"]')?.getAttribute('href').slice(1) : window.location.hash.slice(1);
      if (!k || !chaves.split(',').includes(k)) return;
      setSel(k);
      quadro.current?.scrollIntoView({ block: 'start' });
    };
    ir();
    document.addEventListener('click', ir);
    return () => document.removeEventListener('click', ir);
  }, [chaves]);
  const atual = grupos.find((g) => g.chave === sel) || grupos[0];
  const fatias = grupos.filter((g) => !g.aparte);
  if (!atual) return <p className="py-10 text-center text-sm text-marinho/75">Nada por aqui ainda.</p>;
  return (
    <div ref={quadro} className="scroll-mt-32 grid lg:grid-cols-[300px_minmax(0,1fr)] gap-x-8 gap-y-6">
      <div>
        <div className="relative h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={fatias} dataKey="qtd" nameKey="rotulo" innerRadius={68} outerRadius={104} stroke="var(--card)" strokeWidth={3} startAngle={90} endAngle={-270} isAnimationActive={false} onClick={(_, i) => setSel(fatias[i].chave)} className="cursor-pointer focus:outline-none">
                {fatias.map((g) => <Cell key={g.chave} fill={g.cor} fillOpacity={atual.aparte || g.chave === atual.chave ? 1 : 0.4} />)}
              </Pie>
              <Tooltip formatter={(v, n) => [`${v} ${nomeTotal}`, n]} contentStyle={dica} itemStyle={{ color: 'var(--p-txt)' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-marinho"><b className="text-3xl font-semibold tabular-nums leading-none">{total}</b><span className="text-xs text-marinho/75 mt-1">{nomeTotal}</span></div>
        </div>
        <div className="mt-4 space-y-1">
          {grupos.map((g) => (
            <button key={g.chave} type="button" data-situacao={g.chave} aria-pressed={g.chave === atual.chave} onClick={() => setSel(g.chave)}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-left text-marinho ${g.chave === atual.chave ? 'bg-marinho/10 font-semibold' : 'hover:bg-marinho/5'}`}>
              <span aria-hidden="true" className="w-3 h-3 rounded-[4px] shrink-0" style={{ background: g.cor }} />
              <span className="flex-1 min-w-0">{g.rotulo}</span>
              <span className="tabular-nums">{g.qtd}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0" aria-live="polite">
        <div className="flex flex-wrap items-baseline gap-x-3 border-b border-linha pb-3 text-marinho">
          <span aria-hidden="true" className="w-3 h-3 rounded-[4px]" style={{ background: atual.cor }} />
          <h3 className="font-semibold">{atual.rotulo}</h3>
          {atual.nota && <span className="text-xs text-marinho/75">{atual.nota}</span>}
          {veTotais && <b className="ml-auto text-xl font-semibold tabular-nums">{fmtBRL(atual.valor)}</b>}
        </div>
        <ul key={atual.chave}>{atual.conteudo}</ul>
      </div>
    </div>
  );
}
