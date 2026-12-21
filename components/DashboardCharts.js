'use client';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Rosca, BarrasRanking } from '@/components/Graficos';

const CORES_STATUS = {
  pendente: '#8A5A00', em_preparacao: '#6C9BB8', enviado: '#1D5FA8', aprovado: '#17704A',
  em_execucao: '#174C86', finalizado: '#475569', rejeitado: '#B42318',
};
const CORES = ['#182F50', '#17704A', '#8A5A00', '#1D5FA8', '#B42318', '#475569', '#6C9BB8', '#14532F'];

export function GraficoPizzaStatus({ dados }) {
  const lista = (dados || []).filter((d) => d.value > 0).map((d, i) => ({ nome: d.name, valor: d.value, cor: CORES_STATUS[d.key] || CORES[i % CORES.length] }));
  const total = lista.reduce((a, d) => a + d.valor, 0);
  return <Rosca dados={lista} formato="num" centroTitulo="orçamentos" centroValor={String(total)} />;
}

export function GraficoBarrasClientes({ dados }) {
  return <BarrasRanking dados={(dados || []).map((d) => ({ nome: d.nome, valor: d.valor }))} />;
}

export function GraficoBarrasAprovadoReprovado({ dados }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={dados} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={4}>
        <CartesianGrid strokeDasharray="3 3" stroke="#ECEDE6" vertical={false} />
        <XAxis dataKey="tipo" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} width={46} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)} mil` : v)} />
        <Tooltip formatter={(v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} cursor={{ fill: 'rgba(24,47,80,.05)' }} contentStyle={{ borderRadius: 10, border: '1px solid #D5DBE3', fontSize: 12 }} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Aprovado" fill="#17704A" radius={[6, 6, 0, 0]} maxBarSize={44} />
        <Bar dataKey="Reprovado" fill="#B42318" radius={[6, 6, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}
