'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AcoesRenova({ id, status }) {
  const [ocupado, setOcupado] = useState(null);
  const [msg, setMsg] = useState('');
  const router = useRouter();
  async function acao(a) {
    if (a === 'excluir' && !confirm('Excluir este pré-orçamento?')) return;
    setOcupado(a); setMsg('');
    try {
      const r = await fetch(`/api/renova/entradas/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: a }) });
      const j = await r.json();
      setMsg(j.ok === false || j.error ? (j.error || j.erro || 'Não deu certo') : 'Feito.');
      router.refresh();
    } catch (e) { setMsg('Falha de conexão.'); }
    setOcupado(null);
  }
  const b = 'rounded border px-3 py-1 disabled:opacity-50';
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {status !== 'pronto' && <button disabled={!!ocupado} onClick={() => acao('liberar')} className="rounded bg-marinho px-3 py-1 text-white disabled:opacity-50">{ocupado === 'liberar' ? '…' : 'Liberar para a Renova'}</button>}
      <button disabled={!!ocupado} onClick={() => acao('refazer')} className={b}>{ocupado === 'refazer' ? 'Refazendo…' : 'Refazer valores'}</button>
      <button disabled={!!ocupado} onClick={() => acao('aprovar')} className={b}>{ocupado === 'aprovar' ? 'Aprovando…' : 'Aprovar (virar orçamento FixIn)'}</button>
      <button disabled={!!ocupado} onClick={() => acao('excluir')} className={b}>Excluir</button>
      {msg && <span className="text-marinho/70">{msg}</span>}
    </div>
  );
}
