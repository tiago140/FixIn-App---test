'use client';

import { useState } from 'react';
import { fmtBRL } from '@/lib/format';

const pc = (v) => `${String(v).replace('.', ',')}%`;
const lim = (x) => Math.max(0, Math.min(100, x));

// Simulador "e se…?": mexe na margem, nas comissões e na taxa de aprovação e mostra o caixa livre projetado.
// Só simula na tela: não grava nada nem altera nenhum orçamento.
// Conta: receita × (margem% − comissão da imobiliária%) × (1 − comissão da equipe%), no fechado e no funil enviado.
export default function SimuladorCaixa({ receita = 0, margem = 0, imob = 0, equipe = 0, lucroAntes = 0, funilReceita = 0, funilMargem = 0, aprovacao = null }) {
  const imobBase = receita > 0 ? Math.round((imob / receita) * 200) / 2 : 10;       // % do total, em passos de 0,5
  const eqBase = lucroAntes > 0 ? Math.round((equipe / lucroAntes) * 200) / 2 : 10;  // % do lucro
  const aprBase = aprovacao ?? 70;
  const base = { dm: 0, imob: lim(imobBase), eq: lim(eqBase), apr: aprBase };
  const [s, setS] = useState(base);

  const m0 = receita > 0 ? margem / receita : 0;
  const mf0 = funilReceita > 0 ? funilMargem / funilReceita : m0;
  const conta = (r, m, i, e) => r * (m - i / 100) * (1 - e / 100);
  const calc = (x) => {
    const fech = conta(receita, m0 + x.dm / 100, x.imob, x.eq);
    const fun = conta(funilReceita, mf0 + x.dm / 100, x.imob, x.eq) * (x.apr / 100);
    return { fech, fun, tot: fech + fun };
  };
  const hoje = calc(base), sim = calc(s);
  const delta = sim.tot - hoje.tot;
  const cenarios = [
    ['Atual', base],
    ['Pessimista', { dm: -3, imob: lim(base.imob + 2), eq: base.eq, apr: Math.max(30, base.apr - 14) }],
    ['Otimista', { dm: 3, imob: lim(base.imob - 2), eq: base.eq, apr: Math.min(100, base.apr + 11) }],
  ];
  const igual = (a) => a.dm === s.dm && a.imob === s.imob && a.eq === s.eq && a.apr === s.apr;
  const campo = (rotulo, valor, txt, min, max, step, chave) => (
    <label className="block text-sm text-slate-100">
      <span className="flex justify-between"><span>{rotulo}</span><b className="tabular-nums">{txt}</b></span>
      <input type="range" min={min} max={max} step={step} value={valor} onChange={(e) => setS({ ...s, [chave]: Number(e.target.value) })} className="w-full mt-1 accent-emerald-400" />
    </label>
  );

  return (
    <div className="space-y-4" data-simulador>
      <div className="flex flex-wrap gap-2">
        {cenarios.map(([n, v]) => (
          <button key={n} type="button" onClick={() => setS(v)} className={`rounded-full border px-3.5 py-1.5 text-sm ${igual(v) ? 'border-emerald-400/60 bg-emerald-400/20 text-white' : 'border-white/20 text-slate-200 hover:bg-white/5'}`}>{n}</button>
        ))}
      </div>
      {campo('Margem bruta (ajuste)', s.dm, `${s.dm > 0 ? '+' : s.dm < 0 ? '−' : ''}${pc(Math.abs(s.dm)).replace('%', ' pp')}`, -5, 5, 0.5, 'dm')}
      {campo('Comissão da imobiliária', s.imob, pc(s.imob), 0, 20, 0.5, 'imob')}
      {campo('Comissão da minha equipe', s.eq, pc(s.eq), 0, 20, 0.5, 'eq')}
      {campo('Taxa de aprovação do funil', s.apr, pc(s.apr), 30, 100, 1, 'apr')}
      <div className="border-t border-white/15 pt-3 space-y-1.5 text-sm">
        <div className="flex justify-between"><span className="text-slate-300">Caixa livre do fechado</span><b className="tabular-nums text-white">{fmtBRL(sim.fech)}</b></div>
        <div className="flex justify-between"><span className="text-slate-300">+ esperado do funil ({fmtBRL(funilReceita)} enviados)</span><b className="tabular-nums text-white">{fmtBRL(sim.fun)}</b></div>
        <div className="flex justify-between items-baseline gap-3"><span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Caixa livre projetado</span><b className="font-slab text-2xl tabular-nums text-white">{fmtBRL(sim.tot)}</b></div>
        <div className="flex justify-between"><span className="text-slate-300">Diferença para hoje</span><b className="tabular-nums" style={{ color: delta > 0.5 ? '#4ADE9E' : delta < -0.5 ? '#FF8A9A' : '#B4C0D0' }}>{delta > 0.5 ? '+ ' : ''}{fmtBRL(delta)}</b></div>
      </div>
      <p className="text-xs text-slate-400 leading-relaxed">Simulação na tela: nada é gravado. Parte das taxas de hoje: comissão da imobiliária {pc(base.imob)} do total e da equipe {pc(base.eq)} do lucro, aprovação {pc(base.apr)}{aprovacao == null ? ' (sem histórico ainda, valor de partida)' : ''}.</p>
    </div>
  );
}
