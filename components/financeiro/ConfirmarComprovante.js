'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ConfirmarComprovante({ orcamentoId, comprovanteId, children }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  async function confirmar() {
    setOcupado(true); setErro('');
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/comprovantes`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ comprovante_id: comprovanteId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErro(d.error || 'Não foi possível confirmar.'); else router.refresh();
    } catch { setErro('Sem conexão. Tente de novo.'); }
    setOcupado(false);
  }
  return (
    <>
      <button type="button" onClick={confirmar} disabled={ocupado} className="btn btn-primario !text-xs !px-3 !py-1.5 disabled:opacity-50">{ocupado ? 'Confirmando…' : children}</button>
      {erro && <span role="alert" className="text-xs text-erro">{erro}</span>}
    </>
  );
}
