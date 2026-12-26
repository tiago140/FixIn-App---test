'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Grupo, Linha } from '@/components/Lista';
import SenhaInput from '@/components/SenhaInput';
import { gerarSenha, SENHA_MIN } from '@/lib/senha';
import { fmtDate, fmtDataHora } from '@/lib/format';

// Equipe da imobiliária, para o administrador: ver quem está cadastrado e gerenciar cada pessoa.
export default function EquipeImobiliariaLista({ equipe, meuId }) {
  return (
    <>
      {[['Com acesso', equipe.filter((p) => p.ativo !== false)], ['Desativados', equipe.filter((p) => p.ativo === false)]].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length}>{ls.map((p) => <Pessoa key={p.id} p={p} eu={p.id === meuId} />)}</Grupo>
      ))}
    </>
  );
}

function Pessoa({ p, eu }) {
  const router = useRouter();
  const [modo, setModo] = useState(null); // null | 'editar' | 'senha' | 'desativar' | 'excluir'
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [form, setForm] = useState({ nome_completo: p.nome_completo || '', email: p.email || '', cpf: p.cpf || '', subrole: p.subrole === 'operacional' ? 'operacional' : 'admin' });
  const [senha, setSenha] = useState('');

  const admin = p.subrole !== 'operacional';
  const desativado = p.ativo === false;
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  function abrir(m) {
    setModo((atual) => (atual === m ? null : m));
    setErro('');
    setAviso('');
  }

  async function chamar(metodo, corpo, aoSucesso) {
    setErro('');
    setCarregando(true);
    const res = await fetch(`/api/imobiliaria/acessos/${p.id}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo || {}),
    });
    const d = await res.json().catch(() => ({}));
    setCarregando(false);
    if (!res.ok) {
      setErro(d.error || 'Não foi possível concluir.');
      return;
    }
    aoSucesso?.();
    router.refresh();
  }

  const botao = 'btn btn-secundario !px-3 !py-1.5';

  return (
    <Linha titulo={`${p.nome_completo}${eu ? ' (você)' : ''}`} sub={p.email} quem={<><span className="block">{admin ? 'Administrador' : 'Operacional'}</span><span className="block text-xs">{p.cpf ? `CPF ${p.cpf}, ` : ''}criado em {fmtDate(p.criado_em)}</span></>}
      info={p.ultimo_acesso ? `Último acesso ${fmtDataHora(p.ultimo_acesso)}` : 'Ainda não entrou'}
      larguraAcoes="410px" acoes={<>
        <button type="button" className={botao} onClick={() => abrir('editar')}>Editar</button>
        {!eu && <button type="button" className={botao} onClick={() => abrir('senha')}>Trocar senha</button>}
        {!eu && (desativado
          ? <button type="button" className={botao} disabled={carregando} onClick={() => chamar('PATCH', { acao: 'reativar' })}>Reativar</button>
          : <button type="button" className={botao} onClick={() => abrir('desativar')}>Desativar</button>)}
        {!eu && <button type="button" className={`${botao} text-erro`} onClick={() => abrir('excluir')}>Excluir</button>}
      </>}>
      {!modo && erro && <p role="alert" className="pb-4 text-sm font-semibold text-erro">{erro}</p>}
      {modo && (
        <div className="pb-5 max-w-3xl">
          {erro && <div className="mb-3 text-sm font-semibold text-erro">{erro}</div>}
          {aviso && <div className="mb-3 text-sm font-semibold text-sucesso">{aviso}</div>}

          {modo === 'editar' && (
            <form
              onSubmit={(e) => { e.preventDefault(); chamar('PATCH', { acao: 'editar', ...form }, () => { setModo(null); }); }}
              className="grid sm:grid-cols-2 gap-3"
            >
              <label className="block text-xs text-marinho/75">Nome completo
                <input value={form.nome_completo} onChange={set('nome_completo')} required className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
              </label>
              <label className="block text-xs text-marinho/75">E-mail (é o login)
                <input type="email" value={form.email} onChange={set('email')} required className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
              </label>
              <label className="block text-xs text-marinho/75">CPF (opcional)
                <input value={form.cpf} onChange={set('cpf')} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho" />
              </label>
              <label className="block text-xs text-marinho/75">Perfil
                <select value={form.subrole} onChange={set('subrole')} disabled={eu} className="mt-1 w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm text-marinho disabled:opacity-60">
                  <option value="admin">Administrador: vê tudo, inclusive valores e a equipe</option>
                  <option value="operacional">Operacional: sem valores em R$</option>
                </select>
                {eu && <span className="block mt-1 text-xs">Você não pode mudar o seu próprio perfil.</span>}
              </label>
              <div className="sm:col-span-2 flex gap-2 justify-end">
                <button type="button" onClick={() => setModo(null)} className={botao}>Cancelar</button>
                <button disabled={carregando} className="btn btn-primario disabled:opacity-50">{carregando ? 'Salvando…' : 'Salvar alterações'}</button>
              </div>
            </form>
          )}

          {modo === 'senha' && (
            <div className="space-y-3">
              <div className="text-sm text-marinho/75">Defina uma nova senha para <b>{p.nome_completo}</b> (mínimo de {SENHA_MIN} caracteres). Depois avise a pessoa por fora (WhatsApp, telefone).</div>
              <div className="flex gap-2 flex-wrap items-start">
                <div className="w-full max-w-xs">
                  <SenhaInput value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" placeholder="Nova senha" className="w-full border border-linha-forte rounded px-3 py-2 bg-white text-sm" />
                </div>
                <button type="button" className={botao} onClick={() => { setSenha(gerarSenha()); setAviso(''); }}>Gerar senha</button>
                <button
                  type="button"
                  disabled={carregando || senha.length < SENHA_MIN}
                  className="btn btn-primario disabled:opacity-50"
                  onClick={() => chamar('PATCH', { acao: 'redefinir_senha', senha }, () => setAviso(`Senha redefinida. Passe para a pessoa: ${senha}`))}
                >
                  {carregando ? 'Salvando…' : 'Salvar nova senha'}
                </button>
                {aviso && (
                  <button type="button" className={botao} onClick={() => navigator.clipboard?.writeText(senha)}>Copiar</button>
                )}
              </div>
            </div>
          )}

          {modo === 'desativar' && (
            <div className="space-y-3">
              <div className="text-sm">Desativar o acesso de <b>{p.nome_completo}</b>? A pessoa deixa de conseguir entrar na hora, mas o histórico dela é mantido e você pode reativar quando quiser.</div>
              <div className="flex gap-2 justify-end">
                <button type="button" className={botao} onClick={() => setModo(null)}>Cancelar</button>
                <button disabled={carregando} onClick={() => chamar('PATCH', { acao: 'desativar' }, () => setModo(null))} className="btn btn-perigo !px-3 !py-1.5">
                  {carregando ? 'Desativando…' : 'Sim, desativar'}
                </button>
              </div>
            </div>
          )}

          {modo === 'excluir' && (p.tem_historico ? (
            <div className="space-y-3">
              <div className="text-sm">
                <b>{p.nome_completo}</b> já tem histórico no sistema (orçamentos, mensagens, comprovantes…). Excluir apagaria o registro de quem fez o quê, por isso só é possível <b>desativar</b> o acesso.
              </div>
              <div className="flex gap-2 justify-end">
                <button type="button" className={botao} onClick={() => setModo(null)}>Fechar</button>
                {!desativado && <button type="button" className="btn btn-perigo !px-3 !py-1.5" onClick={() => abrir('desativar')}>Desativar acesso</button>}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-sm">Excluir <b>{p.nome_completo}</b> ({p.email}) de forma definitiva? Essa pessoa nunca usou o sistema. <b>Não dá para desfazer.</b></div>
              <div className="flex gap-2 justify-end">
                <button type="button" className={botao} onClick={() => setModo(null)}>Cancelar</button>
                <button disabled={carregando} onClick={() => chamar('DELETE', {}, () => setModo(null))} className="btn btn-perigo !px-3 !py-1.5">
                  {carregando ? 'Excluindo…' : 'Sim, excluir definitivamente'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Linha>
  );
}
