'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Botão de envio rápido na lista de ordens: só para ordens em rascunho.
export default function EnviarOrdemRapido({ id, numero }) {
  const router = useRouter();
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar() {
    if (!window.confirm(`Enviar a ordem ${numero} ao prestador agora? Ele será avisado.`)) return;
    setCarregando(true); setErro('');
    try {
      const r = await fetch(`/api/ordens/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'enviar' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Não foi possível enviar.');
      router.refresh();
    } catch (e) { setErro(e.message); }
    setCarregando(false);
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" onClick={enviar} disabled={carregando} className="btn btn-primario text-xs px-3 py-1.5">
        {carregando ? 'Enviando…' : 'Enviar ao prestador'}
      </button>
      {erro && <span className="text-xs text-erro">{erro}</span>}
    </span>
  );
}
