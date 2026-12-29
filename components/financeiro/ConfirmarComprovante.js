'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Quem confirma digita o que está escrito no comprovante: a imobiliária às vezes informa outro valor ao enviar.
export default function ConfirmarComprovante({ orcamentoId, comprovanteId, valor }) {
  const router = useRouter();
  const [pago, setPago] = useState(Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, useGrouping: false }));
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  async function confirmar(e) {
    e.preventDefault();
    setOcupado(true); setAviso('');
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/comprovantes`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ comprovante_id: comprovanteId, valor: pago }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setAviso(d.error || 'Não foi possível confirmar.');
      else {
        if (d.somou === false) setAviso('Conferido sem somar: esse dinheiro já estava no recebido. Se for outro pagamento, registre a baixa no Financeiro.');
        router.refresh();
      }
    } catch { setAviso('Sem conexão. Tente de novo.'); }
    setOcupado(false);
  }
  return (
    <form onSubmit={confirmar} className="flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-1.5 text-xs text-marinho/75">Pago R$<input inputMode="decimal" value={pago} onChange={(e) => setPago(e.target.value)} required aria-label="Valor pago, como está no comprovante" className="w-24 border border-linha-forte rounded px-2 py-1.5 bg-white text-sm text-marinho text-right tabular-nums" /></label>
      <button disabled={ocupado} className="btn btn-primario !text-xs !px-3 !py-1.5 disabled:opacity-50">{ocupado ? 'Confirmando…' : 'Confirmar'}</button>
      {aviso && <span role="alert" className="basis-full text-xs text-erro">{aviso}</span>}
    </form>
  );
}
