'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtBRL, fmtDate, fmtDataHora, PAGAMENTO_CLIENTE_LABEL } from '@/lib/format';

// Hoje no fuso do navegador, no formato aaaa-mm-dd (o que o campo de data usa).
const hojeLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const CLASSE_STATUS = {
  aguardando: 'bg-alerta/15 text-alerta',
  entrada_paga: 'bg-info/15 text-info',
  pago_total: 'bg-sucesso/15 text-sucesso',
};

export default function ComprovantesPagamento({ orcamentoId, comprovantes, role, total, valorPago, pagamentoClienteStatus, veValores = true }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [verificando, setVerificando] = useState(null);
  const [erro, setErro] = useState('');
  const [tipo, setTipo] = useState('entrada');
  const [valor, setValor] = useState(total ? Math.round(total / 2) : '');
  const [dataPagamento, setDataPagamento] = useState(hojeLocal);

  async function enviar(e) {
    e.preventDefault();
    const file = e.target.arquivo.files?.[0];
    if (!file) { setErro('Selecione o comprovante (PDF ou foto).'); return; }
    if (file.size > 10 * 1024 * 1024) { setErro('Arquivo muito grande (máximo 10 MB).'); return; }
    setErro('');
    setEnviando(true);
    const fd = new FormData();
    fd.append('arquivo', file);
    fd.append('tipo_pagamento', tipo);
    if (veValores) fd.append('valor', valor);
    fd.append('data_pagamento', dataPagamento);
    const res = await fetch(`/api/orcamentos/${orcamentoId}/comprovantes`, { method: 'POST', body: fd });
    setEnviando(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErro(d.error || 'Não foi possível enviar.');
      return;
    }
    e.target.reset();
    router.refresh();
  }

  async function verificar(comp) {
    setVerificando(comp.id);
    setErro('');
    const res = await fetch(`/api/orcamentos/${orcamentoId}/comprovantes`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        comprovante_id: comp.id,
      }),
    });
    setVerificando(null);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setErro(d.error || 'Não foi possível confirmar.');
      return;
    }
    if ((await res.json().catch(() => ({}))).somou === false) setErro('Comprovante conferido sem somar: esse dinheiro já estava no recebido. Se for outro pagamento, registre a baixa no Financeiro.');
    router.refresh();
  }

  const pendente = Math.max(0, (total || 0) - (valorPago || 0));

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-sm">Pagamento do cliente</h3>
        <span className={`text-xs font-bold px-2 py-0.5 rounded ${CLASSE_STATUS[pagamentoClienteStatus] || CLASSE_STATUS.aguardando}`}>
          {PAGAMENTO_CLIENTE_LABEL[pagamentoClienteStatus] || PAGAMENTO_CLIENTE_LABEL.aguardando}
        </span>
      </div>
      {veValores && (
        <div className="text-xs text-marinho/75 mb-3">
          Total {fmtBRL(total)}, Pago {fmtBRL(valorPago || 0)}, <span className={pendente > 0 ? 'text-erro font-semibold' : ''}>Faltando {fmtBRL(pendente)}</span>
        </div>
      )}

      {erro && <div className="text-xs bg-erro/10 border border-erro text-erro px-3 py-2 rounded mb-3">{erro}</div>}

      {comprovantes.length === 0 ? (
        <div className="text-xs text-marinho/75 mb-3">Nenhum comprovante enviado ainda.</div>
      ) : (
        <div className="mb-3 space-y-2">
          {comprovantes.map((c) => (
            <div key={c.id} className="flex items-center justify-between border border-linha rounded px-3 py-2">
              <div>
                <a href={c.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-marinho underline">
                  Comprovante — {c.tipo_pagamento === 'integral' ? 'Pago integral' : 'Entrada 50%'}
                </a>
                <div className="text-xs text-marinho/75">{veValores && c.valor != null ? `${fmtBRL(c.valor)}, ` : ''}pago em {fmtDate(c.data_pagamento)}, enviado em {fmtDataHora(c.criado_em)}</div>
              </div>
              {c.verificado ? (
                <span className="text-xs text-sucesso font-semibold">✓ Verificado</span>
              ) : role === 'master' ? (
                <button
                  onClick={() => verificar(c)}
                  disabled={verificando === c.id}
                  className="btn btn-primario !text-xs !px-3 !py-1.5 disabled:opacity-50"
                >
                  {verificando === c.id ? 'Confirmando…' : 'Aprovado — confirmar'}
                </button>
              ) : (
                <span className="text-xs text-alerta font-semibold">Aguardando o dono conferir</span>
              )}
            </div>
          ))}
        </div>
      )}

      {role === 'imobiliaria' && (
        <form onSubmit={enviar} className="border-t border-linha pt-3 space-y-2">
          <div className="text-xs font-semibold">Anexar comprovante (PDF ou foto)</div>
          <div className="flex flex-wrap gap-2 items-end">
            <div>
              <label className="block text-xs text-marinho/75 mb-1">Tipo</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="border border-linha-forte rounded px-2 py-1.5 bg-white text-sm">
                <option value="entrada">Entrada 50%</option>
                <option value="integral">Pago integral</option>
              </select>
            </div>
            {veValores && (
              <div>
                <label className="block text-xs text-marinho/75 mb-1">Valor pago (R$)</label>
                <input type="number" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} className="border border-linha-forte rounded px-2 py-1.5 bg-white text-sm w-32" />
              </div>
            )}
            <div>
              <label className="block text-xs text-marinho/75 mb-1">Data do pagamento</label>
              <input type="date" value={dataPagamento} max={hojeLocal()} onChange={(e) => setDataPagamento(e.target.value)} required className="border border-linha-forte rounded px-2 py-1.5 bg-white text-sm" />
            </div>
            <div>
              <label className="block text-xs text-marinho/75 mb-1">Arquivo (PDF, JPG ou PNG)</label>
              <input type="file" name="arquivo" accept="application/pdf,image/*" className="text-sm" />
            </div>
            <button disabled={enviando} className="btn btn-primario !text-xs !px-3 !py-1.5 disabled:opacity-50">
              {enviando ? 'Enviando…' : 'Enviar comprovante'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
