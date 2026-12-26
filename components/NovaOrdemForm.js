'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const ent = 'w-full border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm';
const ORIGENS = [
  ['visita', 'Visita'], ['chamado', 'Chamado'], ['orcamento', 'Orçamento'], ['avulsa', 'Avulsa'],
];

export default function NovaOrdemForm({ prestadores, visitas, chamados, orcamentos, clientes, inicial = {} }) {
  const router = useRouter();
  const [area, setArea] = useState('');
  const todasAreas = [...new Set(prestadores.flatMap((p) => p.areas || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const visiveis = prestadores.map((p) => ({ ...p, areas: p.areas || [] })).filter((p) => !area || p.areas.includes(area));
  const [f, setF] = useState({
    prestador_id: inicial.prestador_id || '', origem: inicial.origem || 'visita',
    visita_id: inicial.visita_id || '', chamado_id: inicial.chamado_id || '', orcamento_id: inicial.orcamento_id || '',
    cliente_id: '', endereco: '', descricao: '', chaves: '',
  });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (c) => (e) => setF((x) => ({ ...x, [c]: e.target.value }));

  async function enviar(e) {
    e.preventDefault();
    setErro(''); setSalvando(true);
    const res = await fetch('/api/ordens', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    const data = await res.json().catch(() => ({}));
    setSalvando(false);
    if (!res.ok) return setErro(data.error || 'Erro ao criar a ordem');
    router.push(`/master/ordens/${data.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="card p-5 rounded-xl max-w-2xl space-y-4">
      {erro && <div className="text-sm bg-erro/10 border border-erro text-erro px-3 py-2 rounded-lg">{erro}</div>}
      <div>
        <span className="block text-xs font-semibold text-marinho/75 mb-1">Prestador</span>
        {todasAreas.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Filtrar por área">
            <button type="button" onClick={() => setArea('')} className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${!area ? 'bg-marinho/10 text-marinho' : 'text-marinho/75 hover:text-marinho'}`}>Todas as áreas</button>
            {todasAreas.map((a) => (
              <button key={a} type="button" onClick={() => setArea(a === area ? '' : a)} className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${area === a ? 'bg-marinho/10 text-marinho' : 'text-marinho/75 hover:text-marinho'}`}>{a}</button>
            ))}
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto" role="radiogroup" aria-label="Prestador">
          {visiveis.map((p) => {
            const sel = f.prestador_id === p.id;
            return (
              <button key={p.id} type="button" role="radio" aria-checked={sel} onClick={() => setF((x) => ({ ...x, prestador_id: p.id }))}
                className={`text-left rounded-lg border p-3 ${sel ? 'border-marinho bg-marinho/5 ring-2 ring-marinho' : 'border-linha hover:bg-papel'}`}>
                <span className="block text-sm font-semibold">{p.nome}</span>
                <span className="block text-xs text-marinho/75 mt-0.5">
                  {p.abertas > 0 ? `${p.abertas} serviço(s) em aberto` : 'Sem serviços em aberto'}{p.tem_acesso ? '' : ', sem acesso ao portal'}
                </span>
                {p.areas.length > 0 && <span className="flex flex-wrap gap-1 mt-1.5">{p.areas.map((a) => <span key={a} className="text-xs bg-papel border border-linha rounded-full px-2 py-0.5">{a}</span>)}</span>}
              </button>
            );
          })}
          {visiveis.length === 0 && <p className="text-sm text-marinho/75">Nenhum prestador nessa área.</p>}
        </div>
        <input type="text" required value={f.prestador_id} onChange={() => {}} tabIndex={-1} aria-hidden="true" className="sr-only" />
      </div>

      <div>
        <span className="block text-xs font-semibold text-marinho/75 mb-1">De onde vem a ordem</span>
        <div className="flex flex-wrap gap-2">
          {ORIGENS.map(([v, r]) => (
            <button key={v} type="button" onClick={() => setF((x) => ({ ...x, origem: v }))}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${f.origem === v ? 'bg-marinho/10 text-marinho' : 'text-marinho/75 hover:text-marinho'}`}>{r}</button>
          ))}
        </div>
      </div>

      {f.origem === 'visita' && (
        <select required value={f.visita_id} onChange={set('visita_id')} className={ent}>
          <option value="">Escolha a visita…</option>
          {visitas.map((v) => <option key={v.id} value={v.id}>{v.rotulo}</option>)}
        </select>
      )}
      {f.origem === 'chamado' && (
        <select required value={f.chamado_id} onChange={set('chamado_id')} className={ent}>
          <option value="">Escolha o chamado…</option>
          {chamados.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
        </select>
      )}
      {f.origem === 'orcamento' && (
        <>
          <select required value={f.orcamento_id} onChange={set('orcamento_id')} className={ent}>
            <option value="">Escolha o orçamento…</option>
            {orcamentos.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
          <p className="text-xs text-marinho/75">Os itens e valores do orçamento (custo do prestador) vão junto na ordem. Se o orçamento já está aprovado, a ordem sai liberada para execução.</p>
        </>
      )}
      {f.origem === 'avulsa' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <select value={f.cliente_id} onChange={set('cliente_id')} className={ent}>
            <option value="">Imobiliária (opcional)</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome_empresa}</option>)}
          </select>
          <input required value={f.endereco} onChange={set('endereco')} placeholder="Endereço do serviço" className={ent} />
        </div>
      )}

      <label className="block">
        <span className="block text-xs font-semibold text-marinho/75 mb-1">Instruções para o prestador (opcional)</span>
        <textarea rows={4} value={f.descricao} onChange={set('descricao')} className={ent} placeholder="O que precisa ser visto ou feito, contato no local, horários…" />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-marinho/75 mb-1">Onde pegar as chaves (opcional)</span>
        <input value={f.chaves} onChange={set('chaves')} className={ent} placeholder="Ex.: portaria do condomínio com o João, imobiliária AE (Rua X, 100), caixinha com senha 1234…" />
      </label>

      <button disabled={salvando} className="btn btn-primario disabled:opacity-50">
        {salvando ? 'Enviando…' : 'Enviar para o prestador'}
      </button>
    </form>
  );
}
