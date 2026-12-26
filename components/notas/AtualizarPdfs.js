'use client';
import { useState } from 'react';

export default function AtualizarPdfs() {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function rodar() {
    setBusy(true); setMsg('Atualizando…');
    let total = 0, erros = 0;
    try {
      for (let i = 0; i < 40; i++) {
        const r = await fetch('/api/orcamentos/atualizar-pdfs', { method: 'POST' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setMsg(j.error || 'Falhou.'); return; }
        total += j.feitos; erros += j.erros;
        setMsg(`${total} atualizado(s)… restam ${j.restam}`);
        if (!j.restam || (j.feitos === 0)) break;
      }
      setMsg(`Pronto: ${total} PDF(s) atualizado(s)${erros ? `, ${erros} com erro (tente de novo)` : ''}.`);
    } finally { setBusy(false); }
  }
  return (
    <section className="max-w-3xl border-t border-linha pt-5 flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-marinho">PDFs antigos dos orçamentos</div>
        <div className="text-xs text-marinho/75">Refaz os PDFs antigos com o QR Pix do banco (100% do valor), o link do cartão e o código/imobiliária/endereço no comprovante. Orçamentos já pagos ficam sem Pix novo.</div>
        {msg && <div className="text-sm mt-1 text-marinho">{msg}</div>}
      </div>
      <button onClick={rodar} disabled={busy} className="btn btn-primario">{busy ? 'Atualizando…' : 'Atualizar PDFs'}</button>
    </section>
  );
}
