'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AcoesRenova({ id, status, orcamentoId }) {
  const [ocupado, setOcupado] = useState(null);
  const [msg, setMsg] = useState('');
  const router = useRouter();
  async function acao(a) {
    setOcupado(a); setMsg('');
    try {
      const r = await fetch(`/api/renova/entradas/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acao: a }) });
      const j = await r.json();
      setMsg(j.ok === false || j.error ? (j.error || j.erro || 'Não deu certo') : 'Feito.');
      router.refresh();
    } catch (e) { setMsg('Falha de conexão.'); }
    setOcupado(null);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {orcamentoId && <a className="underline" href={`/master/orcamentos/${orcamentoId}`}>Abrir e editar orçamento</a>}
      {orcamentoId && status !== 'enviado' && <button disabled={!!ocupado} onClick={() => acao('liberar')} className="rounded bg-marinho px-3 py-1 text-white disabled:opacity-50">{ocupado === 'liberar' ? 'Enviando…' : 'Liberar e devolver à Renova'}</button>}
      {status === 'enviado' && <button disabled={!!ocupado} onClick={() => acao('liberar')} className="rounded border px-3 py-1 disabled:opacity-50">Devolver de novo</button>}
      {status !== 'enviado' && <button disabled={!!ocupado} onClick={() => acao('reprocessar')} className="rounded border px-3 py-1 disabled:opacity-50">{ocupado === 'reprocessar' ? 'Refazendo…' : 'Refazer do zero'}</button>}
      {msg && <span className="text-marinho/70">{msg}</span>}
    </div>
  );
}
