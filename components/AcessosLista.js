'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import { SENHA_MIN, gerarSenha } from '@/lib/senha';

export default function AcessosLista({ equipe, imobiliarias, outros, meuId, souDono }) {
  return (
    <div>
      <Secao
        titulo="Equipe FixIn (acesso total)"
        vazio={souDono ? 'Nenhum funcionário cadastrado ainda. Use "Novo funcionário".' : 'Nenhum funcionário cadastrado.'}
        lista={equipe}
        meuId={meuId}
        souDono={souDono}
      />
      <Secao titulo="Imobiliárias" vazio="Nenhum acesso de imobiliária ainda." lista={imobiliarias} meuId={meuId} souDono={souDono} />
      {outros.length > 0 && <Secao titulo="Prestadores" lista={outros} meuId={meuId} souDono={souDono} />}
    </div>
  );
}

function Secao({ titulo, lista, vazio, meuId, souDono }) {
  return (
    <Grupo titulo={titulo} qtd={lista.length}>
      {lista.length === 0 ? <li><Vazio>{vazio}</Vazio></li> : lista.map((a) => <Acesso key={a.id} a={a} meuId={meuId} souDono={souDono} />)}
    </Grupo>
  );
}

function Acesso({ a, meuId, souDono }) {
  const router = useRouter();
  const [modo, setModo] = useState(null); // null | 'senha' | 'desativar' | 'editar' | 'excluir'
  const [form, setForm] = useState({ nome_completo: a.nome_completo || '', email: a.email || '', cpf: a.cpf || '', subrole: a.subrole === 'operacional' ? 'operacional' : 'admin' });
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);

  const eu = a.id === meuId;
  const ehMaster = a.role === 'master';
  const podeGerenciar = ehMaster ? souDono && !a.dono : true; // master: só o dono gerencia; e ninguém mexe no dono
  const podeSenha = podeGerenciar && !a.dono;
  const podeDesativar = podeGerenciar && !a.dono && !eu;
  const podeEditar = ehMaster ? souDono : true; // o dono edita qualquer um (inclusive ele mesmo); funcionário master só mexe em imobiliária
  const podeExcluir = podeGerenciar && !a.dono && !eu;
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  async function enviar(corpo, textoOk, metodo = 'PATCH') {
    setErro('');
    setAviso('');
    setCarregando(true);
    const res = await fetch(`/api/acessos/${a.id}`, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) });
    setCarregando(false);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErro(d.error || 'Não foi possível concluir.');
      return;
    }
    setModo(null);
    setSenha('');
    setAviso(textoOk);
    router.refresh();
  }

  const botao = 'btn btn-secundario !px-3 !py-1.5';
  const abrir = (m) => { setModo(m); setErro(''); setAviso(''); };
  const perfil = a.dono ? 'Dono' : ehMaster ? 'Equipe' : a.subrole === 'operacional' ? 'Operacional' : a.role === 'prestador' ? 'Prestador' : 'Administrador';

  return (
    <Linha titulo={`${a.nome_completo}${eu ? ' (você)' : ''}`} sub={a.email} quem={a.clientes?.nome_empresa || ''} info={a.ativo === false ? <span className="font-semibold text-erro">Desativado</span> : perfil}
      larguraAcoes="410px" acoes={modo === null ? <>
        {podeEditar && <button type="button" onClick={() => abrir('editar')} className={botao}>Editar</button>}
        {podeSenha && <button type="button" onClick={() => abrir('senha')} className={botao}>Trocar senha</button>}
        {podeDesativar && (a.ativo === false
          ? <button type="button" disabled={carregando} onClick={() => enviar({ acao: 'reativar' }, 'Acesso reativado.')} className={botao}>Reativar</button>
          : <button type="button" onClick={() => abrir('desativar')} className={botao}>Desativar</button>)}
        {podeExcluir && <button type="button" onClick={() => abrir('excluir')} className={`${botao} text-erro`}>Excluir</button>}
      </> : null}>
      {modo === 'editar' && (
        <form onSubmit={(e) => { e.preventDefault(); enviar({ acao: 'editar', ...form }, 'Cadastro atualizado.'); }} className="pb-5 grid sm:grid-cols-2 gap-3 max-w-3xl">
          <label className="block text-xs text-marinho/75">Nome completo
            <input value={form.nome_completo} onChange={set('nome_completo')} required className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          <label className="block text-xs text-marinho/75">E-mail (é o login)
            <input type="email" value={form.email} onChange={set('email')} required className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          <label className="block text-xs text-marinho/75">CPF (opcional)
            <input value={form.cpf} onChange={set('cpf')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
          </label>
          {!ehMaster && (
            <label className="block text-xs text-marinho/75">Perfil na imobiliária
              <select value={form.subrole} onChange={set('subrole')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho">
                <option value="admin">Administrador: vê tudo, inclusive valores e a equipe</option>
                <option value="operacional">Operacional: só vê valor do que ela pediu</option>
              </select>
            </label>
          )}
          <div className="sm:col-span-2 flex gap-2 justify-end">
            <button type="button" onClick={() => setModo(null)} className={botao}>Cancelar</button>
            <button disabled={carregando} className="btn btn-primario !px-3 !py-1.5">{carregando ? 'Salvando…' : 'Salvar alterações'}</button>
          </div>
        </form>
      )}

      {modo === 'excluir' && (a.tem_historico ? (
        <div className="pb-4 flex gap-2 items-center flex-wrap text-sm">
          <span><b>{a.nome_completo}</b> já tem histórico no sistema (orçamentos, mensagens, Auditoria…). Excluir apagaria o registro de quem fez o quê, por isso só dá para <b>desativar</b> o acesso.</span>
          {a.ativo !== false && <button onClick={() => setModo('desativar')} className="btn btn-perigo !px-3 !py-1.5">Desativar acesso</button>}
          <button onClick={() => setModo(null)} className="text-xs text-marinho/75 underline">Fechar</button>
        </div>
      ) : (
        <div className="pb-4 flex gap-2 items-center flex-wrap text-sm">
          <span>Excluir <b>{a.nome_completo}</b> ({a.email}) de forma definitiva? Essa pessoa nunca usou o sistema. <b>Não dá para desfazer.</b></span>
          <button disabled={carregando} onClick={() => enviar({}, 'Usuário excluído.', 'DELETE')} className="btn btn-perigo !px-3 !py-1.5">Sim, excluir definitivamente</button>
          <button onClick={() => setModo(null)} className="text-xs text-marinho/75 underline">Cancelar</button>
        </div>
      ))}

      {modo === 'senha' && (
        <div className="pb-4 flex gap-2 items-center flex-wrap">
          <input
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder={`Nova senha (mín. ${SENHA_MIN})`}
            className="border border-linha rounded px-2.5 py-1 text-sm bg-white w-56"
          />
          <button type="button" onClick={() => setSenha(gerarSenha())} className="text-xs underline text-marinho/75">Gerar senha</button>
          <button disabled={carregando || senha.length < SENHA_MIN} onClick={() => enviar({ acao: 'redefinir_senha', senha }, 'Senha alterada. Avise a pessoa por fora (WhatsApp, telefone).')} className="btn btn-primario !px-3 !py-1.5">
            Salvar senha
          </button>
          <button onClick={() => { setModo(null); setSenha(''); }} className="text-xs text-marinho/75 underline">Cancelar</button>
        </div>
      )}

      {modo === 'desativar' && (
        <div className="pb-4 flex gap-2 items-center flex-wrap text-sm">
          <span>Desativar <b>{a.nome_completo}</b>? A pessoa perde o acesso na hora. O histórico dela continua.</span>
          <button disabled={carregando} onClick={() => enviar({ acao: 'desativar' }, 'Acesso desativado.')} className="btn btn-perigo !px-3 !py-1.5">Sim, desativar</button>
          <button onClick={() => setModo(null)} className="text-xs text-marinho/75 underline">Cancelar</button>
        </div>
      )}

      {erro && <div className="pb-4 text-sm text-erro">{erro}</div>}
      {aviso && <div className="pb-4 text-sm text-sucesso">{aviso}</div>}
    </Linha>
  );
}
