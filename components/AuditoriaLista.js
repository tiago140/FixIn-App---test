'use client';

import { Grupo, Linha, Vazio } from '@/components/Lista';
import { fmtDate, fmtDataHora } from '@/lib/format';

export default function AuditoriaLista({ registros }) {
  function exportarCsv() {
    const dados = [['Data/hora', 'Autor', 'Papel', 'Ação', 'Detalhe']];
    registros.forEach((r) => dados.push([fmtDataHora(r.criado_em), r.autor_nome, r.autor_role, r.acao, r.detalhe || '']));
    const csv = dados.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'auditoria-fixin.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const dias = [...new Set(registros.map((r) => fmtDate(r.criado_em)))];

  return (
    <div>
      <button onClick={exportarCsv} className="btn btn-secundario mb-6">Baixar planilha (CSV)</button>
      {!registros.length && <Vazio>Nenhum registro ainda.</Vazio>}
      {dias.map((d) => {
        const ls = registros.filter((r) => fmtDate(r.criado_em) === d);
        return (
          <Grupo key={d} titulo={d} qtd={ls.length}>
            {ls.map((r) => (
              <Linha key={r.id} href={r.alvo_tipo === 'orcamento' && r.alvo_id && r.alvo_id !== 'x' ? `/master/orcamentos/${r.alvo_id}` : undefined}
                titulo={r.acao} sub={r.detalhe} quem={`${r.autor_nome} (${r.autor_role})`} info={fmtDataHora(r.criado_em).split(' ').pop()} />
            ))}
          </Grupo>
        );
      })}
    </div>
  );
}
