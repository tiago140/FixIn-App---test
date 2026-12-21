'use client';
import { useState } from 'react';

const ent = 'w-full border border-linha-forte rounded-lg px-3 py-2.5 bg-white text-sm';
const Campo = ({ rotulo, dica, children }) => (
  <label className="block"><span className="block text-xs font-semibold text-marinho/75 mb-1">{rotulo}</span>{children}{dica && <span className="block text-[11px] text-marinho/75 mt-1">{dica}</span>}</label>
);

export default function CadastroImobiliariaForm() {
  const [f, setF] = useState({ nome_empresa: '', cnpj: '', responsavel: '', telefone: '', email: '', cidade: '', aceite: false, site: '' });
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (c) => (e) => setF((x) => ({ ...x, [c]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function enviar(e) {
    e.preventDefault(); setErro(''); setBusy(true);
    try {
      const r = await fetch('/api/cadastro-imobiliaria', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error || 'Não foi possível enviar.'); return; }
      setEnviado(true);
    } finally { setBusy(false); }
  }

  if (enviado) return (
    <div className="bg-white rounded-xl border border-linha p-6 text-center">
      <div className="text-lg font-semibold text-marinho">Cadastro enviado!</div>
      <p className="text-sm text-marinho/75 mt-2">A equipe da FixIn vai conferir os dados e enviar o acesso para o e-mail informado.</p>
    </div>
  );

  return (
    <form onSubmit={enviar} className="space-y-5">
      {erro && <div className="text-sm bg-red-50 border border-red-300 text-red-800 px-3 py-2 rounded-lg">{erro}</div>}
      <div className="hidden" aria-hidden="true"><input tabIndex={-1} autoComplete="off" value={f.site} onChange={set('site')} /></div>
      <section className="bg-white border border-linha rounded-xl p-5 space-y-3">
        <h2 className="font-semibold text-marinho">A imobiliária</h2>
        <Campo rotulo="Nome da imobiliária *"><input value={f.nome_empresa} onChange={set('nome_empresa')} required className={ent} /></Campo>
        <div className="grid sm:grid-cols-2 gap-3">
          <Campo rotulo="CNPJ *"><input value={f.cnpj} onChange={set('cnpj')} inputMode="numeric" className={ent} /></Campo>
          <Campo rotulo="Cidade *"><input value={f.cidade} onChange={set('cidade')} placeholder="Ex.: Sorocaba" className={ent} /></Campo>
        </div>
      </section>
      <section className="bg-white border border-linha rounded-xl p-5 space-y-3">
        <h2 className="font-semibold text-marinho">Quem vai usar o sistema</h2>
        <Campo rotulo="Nome do responsável *"><input value={f.responsavel} onChange={set('responsavel')} required className={ent} /></Campo>
        <div className="grid sm:grid-cols-2 gap-3">
          <Campo rotulo="Telefone / WhatsApp com DDD *"><input value={f.telefone} onChange={set('telefone')} inputMode="tel" className={ent} /></Campo>
          <Campo rotulo="E-mail *" dica="Recebe o acesso e os orçamentos."><input type="email" value={f.email} onChange={set('email')} className={ent} /></Campo>
        </div>
      </section>
      <label className="flex items-start gap-2 text-sm text-marinho"><input type="checkbox" checked={f.aceite} onChange={set('aceite')} className="mt-1" /> Declaro que as informações acima são verdadeiras.</label>
      <button disabled={busy} className="w-full rounded-lg bg-marinho text-white py-3 font-semibold disabled:opacity-60">{busy ? 'Enviando…' : 'Enviar cadastro'}</button>
    </form>
  );
}
