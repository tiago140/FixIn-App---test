'use client';

import { useState } from 'react';
import { Grupo, Linha } from '@/components/Lista';
import { useRouter } from 'next/navigation';

export default function ClientesLista({ clientes }) {
  return (
    <>
      {[['Ativas', clientes.filter((c) => c.ativo !== false)], ['Desativadas', clientes.filter((c) => c.ativo === false)]].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length}>{ls.map((c) => <Cliente key={c.id} c={c} />)}</Grupo>
      ))}
    </>
  );
}

function Cliente({ c }) {
  const router = useRouter();
  const [modo, setModo] = useState(null); // null | 'editar' | 'desativar'
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [form, setForm] = useState({ nome_empresa: c.nome_empresa || '', nome: c.nome === c.nome_empresa ? '' : c.nome || '', email: c.email || '', cnpj: c.cnpj || '' });
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const desativada = c.ativo === false;

  async function enviar(corpo, aoOk) {
    setErro('');
    setAviso('');
    setCarregando(true);
    const res = await fetch(`/api/clientes/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const d = await res.json().catch(() => ({}));
    setCarregando(false);
    if (!res.ok) return setErro(d.error || 'Não foi possível concluir.');
    setModo(null);
    setAviso(aoOk(d));
    router.refresh();
  }

  const botao = 'btn btn-secundario !px-3 !py-1.5';

  return (
    <Linha href={`/master/clientes/${c.id}`} titulo={c.nome_empresa} sub={[c.nome, c.cnpj].filter(Boolean).join(', ')} quem={c.email || 'Sem e-mail'} info={`${c.qtd_usuarios} usuário(s) ativo(s)`} valor={`${c.qtd_orcamentos} orçam.`}
      larguraAcoes="190px" acoes={modo === null ? <>
        <button type="button" className={botao} onClick={() => { setModo('editar'); setErro(''); setAviso(''); }}>Editar</button>
        {desativada
          ? <button type="button" disabled={carregando} className={botao} onClick={() => enviar({ acao: 'reativar' }, (d) => `Imobiliária reativada. ${d.usuarios_liberados || 0} usuário(s) com acesso de volta.`)}>Reativar</button>
          : <button type="button" className={botao} onClick={() => { setModo('desativar'); setErro(''); setAviso(''); }}>Desativar</button>}
      </> : null}>
      {modo === 'editar' && (
        <form onSubmit={(e) => { e.preventDefault(); enviar({ acao: 'editar', ...form }, () => 'Cadastro atualizado.'); }} className="pb-5 grid sm:grid-cols-2 gap-3 max-w-3xl">
          <label className="block text-xs text-marinho/75">Nome da imobiliária
            <input value={form.nome_empresa} onChange={set('nome_empresa')} required className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          <label className="block text-xs text-marinho/75">Responsável / contato
            <input value={form.nome} onChange={set('nome')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          <label className="block text-xs text-marinho/75">E-mail do cadastro
            <input type="email" value={form.email} onChange={set('email')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          <label className="block text-xs text-marinho/75">CNPJ
            <input value={form.cnpj} onChange={set('cnpj')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" placeholder="00.000.000/0000-00" />
          </label>
          <div className="sm:col-span-2 flex gap-2 justify-end">
            <button type="button" className={botao} onClick={() => setModo(null)}>Cancelar</button>
            <button disabled={carregando} className="btn btn-primario disabled:opacity-50">{carregando ? 'Salvando…' : 'Salvar alterações'}</button>
          </div>
        </form>
      )}

      {modo === 'desativar' && (
        <div className="pb-5 text-sm space-y-3 max-w-3xl">
          <div>
            Desativar <b>{c.nome_empresa}</b>?
            <ul className="list-disc ml-5 mt-1 text-marinho/75 space-y-0.5">
              <li>Os <b>{c.qtd_usuarios}</b> usuário(s) ativo(s) dela <b>perdem o acesso na hora</b>.</li>
              <li>Orçamentos, financeiro e histórico <b>continuam todos</b> no sistema.</li>
              <li>Ela deixa de aparecer ao criar orçamento, visita ou usuário, e não recebe mais lembretes automáticos.</li>
              <li>Dá para reativar a qualquer momento: os acessos voltam sozinhos (menos de quem já estava desativado antes).</li>
            </ul>
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" className={botao} onClick={() => setModo(null)}>Cancelar</button>
            <button disabled={carregando} onClick={() => enviar({ acao: 'desativar' }, (d) => `Imobiliária desativada. ${d.usuarios_bloqueados || 0} usuário(s) bloqueado(s).`)} className="btn btn-perigo">{carregando ? 'Desativando…' : 'Sim, desativar'}</button>
          </div>
        </div>
      )}

      {erro && <div role="alert" className="pb-4 text-sm font-semibold text-erro">{erro}</div>}
      {aviso && <div role="status" className="pb-4 text-sm text-sucesso">{aviso}</div>}
    </Linha>
  );
}
