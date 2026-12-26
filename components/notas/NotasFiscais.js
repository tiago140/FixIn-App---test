'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ROT = { SCHEDULED: 'Agendada', SYNCHRONIZED: 'Na prefeitura', AUTHORIZED: 'Emitida', ERROR: 'Erro', ERRO: 'Erro', PROCESSING_CANCELLATION: 'Cancelando', CANCELED: 'Cancelada', CANCELLATION_DENIED: 'Cancelamento negado' };
const st = (n) => n.nota_fiscal?.status || 'ERRO';
const deuErro = (n) => ['ERRO', 'ERROR'].includes(st(n));
const inp = 'w-full rounded-lg border border-linha-forte px-3 py-2 text-sm bg-white text-marinho';
const btn = 'rounded-lg px-3 py-1.5 text-sm font-medium border border-linha bg-white text-marinho hover:border-marinho disabled:opacity-50';
const btnP = 'btn btn-primario';

const tomadorDe = (x) => x?.tomador || { nome: x?.cliente || '' };
const valorDe = (x) => (x ? x.mo.toFixed(2).replace('.', ',') : '');

async function chamar(corpo) {
  const r = await fetch('/api/nfse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  return r.json().catch(() => ({ error: 'Falha de rede.' }));
}

export default function NotasFiscais({ ajustes = false, cfg, opcoes, notas, ambiente, orcInicial }) {
  const router = useRouter();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [c, setC] = useState({ nf_ativo: false, nf_retem_iss: false, ...cfg });
  const comNota = new Set(notas.filter((n) => !deuErro(n) && st(n) !== 'CANCELED').map((n) => n.orcamento_id));
  const inicial = opcoes.find((x) => x.id === orcInicial);
  const [orc, setOrc] = useState(inicial?.id || '');
  const [linha, setLinha] = useState(inicial ? (comNota.has(inicial.id) ? notas.find((n) => n.orcamento_id === inicial.id).id : inicial.id) : null); // onde o formulário está aberto
  const o = opcoes.find((x) => x.id === orc);
  const [t, setT] = useState(tomadorDe(inicial));
  const [valor, setValor] = useState(valorDe(inicial));
  const [desc, setDesc] = useState('');

  function escolher(id, naLinha) {
    const fechar = naLinha === linha;
    const x = fechar ? undefined : opcoes.find((y) => y.id === id);
    setLinha(fechar ? null : naLinha); setOrc(x?.id || ''); setMsg(null); setT(tomadorDe(x)); setValor(valorDe(x)); setDesc('');
  }
  async function rodar(fn) { setBusy(true); setMsg(null); try { await fn(); } finally { setBusy(false); } }
  const salvarCfg = () => rodar(async () => { const r = await chamar({ acao: 'config', ...c }); setMsg(r.ok ? { ok: 'Configuração salva.' } : { erro: r.error }); if (r.ok) router.refresh(); });
  const emitir = () => rodar(async () => {
    const r = await chamar({ acao: 'emitir', orcamento_id: orc, tomador: t, valor, descricao: desc });
    if (r.ja_tem && confirm(r.error + '\n\nEmitir outra mesmo assim?')) { const r2 = await chamar({ acao: 'emitir', orcamento_id: orc, tomador: t, valor, descricao: desc, confirmar_outra: true }); return fim(r2); }
    fim(r);
  });
  function fim(r) { if (r.ok) { setMsg({ ok: 'Nota pedida. A prefeitura responde em instantes; use "Atualizar".' }); setOrc(''); setLinha(null); router.refresh(); } else { setMsg({ erro: r.error || 'Não foi possível emitir.' }); router.refresh(); } }
  const acao = (a, id) => rodar(async () => { if (a === 'cancelar' && !confirm('Cancelar esta nota fiscal?')) return; const r = await chamar({ acao: a, id }); setMsg(r.error ? { erro: r.error } : { ok: a === 'atualizar' ? `Atualizado (${r.mudou ?? 0} mudança(s)).` : a === 'cancelar' ? 'Cancelamento pedido.' : 'Pedido enviado.' }); router.refresh(); });

  const semNota = opcoes.filter((x) => !comNota.has(x.id));
  const comErro = notas.filter(deuErro);
  const pedidas = notas.filter((n) => !deuErro(n));
  const pronto = c.nf_ativo && c.nf_servico_nome && (c.nf_servico_id || c.nf_servico_codigo);
  const setCt = (k) => (e) => setC({ ...c, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setTt = (k) => (e) => setT({ ...t, [k]: e.target.value });

  const formulario = o && (
          <div className="px-3 sm:px-4 pb-6 pt-1 max-w-3xl space-y-3">
            <p className="text-sm text-marinho">A nota cobre só a mão de obra, {brl(o.mo)}. O material, {brl(o.ma)}, vai em NF-e de produto e fica fora desta nota.</p>
            <label className="block text-xs text-marinho/75 max-w-[220px]">Valor da nota (até {brl(o.mo)})<input className={inp} value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" /></label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-xs text-marinho/75">Tomador (nome / razão social)<input className={inp} value={t.nome || ''} onChange={setTt('nome')} /></label>
              <label className="block text-xs text-marinho/75">CPF ou CNPJ<input className={inp} value={t.cpf_cnpj || ''} onChange={setTt('cpf_cnpj')} /></label>
              <label className="block text-xs text-marinho/75">E-mail<input className={inp} value={t.email || ''} onChange={setTt('email')} /></label>
              <label className="block text-xs text-marinho/75">Telefone<input className={inp} value={t.telefone || ''} onChange={setTt('telefone')} /></label>
              <label className="block text-xs text-marinho/75">CEP *<input className={inp} value={t.cep || ''} onChange={setTt('cep')} /></label>
              <label className="block text-xs text-marinho/75">Rua *<input className={inp} value={t.endereco || ''} onChange={setTt('endereco')} /></label>
              <label className="block text-xs text-marinho/75">Número *<input className={inp} value={t.numero || ''} onChange={setTt('numero')} /></label>
              <label className="block text-xs text-marinho/75">Bairro<input className={inp} value={t.bairro || ''} onChange={setTt('bairro')} /></label>
            </div>
            <label className="block text-xs text-marinho/75">Descrição do serviço (se ficar vazio, usa um texto padrão)<textarea className={inp} rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
            <button className={btnP} disabled={busy} onClick={emitir}>{busy ? 'Enviando…' : 'Emitir NFS-e'}</button>
          </div>
  );

  return (
    <div className="space-y-5">
      {msg && <div className={`rounded-lg px-4 py-2 text-sm ${msg.ok ? 'bg-verde-claro text-verde-escuro' : 'bg-erro/10 text-erro'}`}>{msg.ok || msg.erro}</div>}
      {ambiente === 'producao' && <div className="rounded-lg bg-alerta/10 text-alerta text-sm px-4 py-2">O Asaas está em <b>produção</b>: nota emitida aqui vale de verdade e vai para a prefeitura. Só ligue a emissão depois que o contador confirmar os códigos fiscais.</div>}

      {ajustes ? (
      <section className="max-w-3xl">
        <h2 className="font-semibold text-marinho mb-1">Configuração fiscal</h2>
        <p className="text-xs text-marinho/75 mb-3">Estes códigos vêm do contador. Ative a nota fiscal no Asaas e confira a série do DPS antes de ligar.</p>
        <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" checked={!!c.nf_ativo} onChange={setCt('nf_ativo')} /> Emissão ligada</label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block text-xs text-marinho/75">Nome do serviço municipal<input className={inp} value={c.nf_servico_nome || ''} onChange={setCt('nf_servico_nome')} /></label>
          <label className="block text-xs text-marinho/75">Código do serviço municipal<input className={inp} value={c.nf_servico_codigo || ''} onChange={setCt('nf_servico_codigo')} /></label>
          <label className="block text-xs text-marinho/75">ID do serviço no Asaas (se tiver)<input className={inp} value={c.nf_servico_id || ''} onChange={setCt('nf_servico_id')} /></label>
          <label className="block text-xs text-marinho/75">Observações padrão<input className={inp} value={c.nf_obs || ''} onChange={setCt('nf_obs')} /></label>
          {[['nf_iss', 'ISS %'], ['nf_cofins', 'COFINS %'], ['nf_csll', 'CSLL %'], ['nf_inss', 'INSS %'], ['nf_ir', 'IR %'], ['nf_pis', 'PIS %'], ['nf_nbs', 'NBS'], ['nf_cst', 'CST'], ['nf_class_trib', 'Class. tributária'], ['nf_ind_op', 'Ind. operação']].map(([k, l]) => (
            <label key={k} className="block text-xs text-marinho/75">{l}<input className={inp} value={c[k] ?? ''} onChange={setCt(k)} /></label>
          ))}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!c.nf_retem_iss} onChange={setCt('nf_retem_iss')} /> Tomador retém ISS</label>
        </div>
        <button className={`${btnP} mt-4`} disabled={busy} onClick={salvarCfg}>Salvar configuração</button>
      </section>
      ) : (<>
      {!pronto && <p className="text-sm text-marinho">Para emitir, preencha e ligue a emissão em “Ajustes fiscais”.</p>}
      <Grupo titulo="Obras sem nota" qtd={semNota.length} total={semNota.reduce((a, x) => a + x.mo, 0)}>
        {semNota.map((x) => (
          <Linha key={x.id} titulo={x.endereco || x.numero} sub={x.numero} quem={x.cliente} valor={x.mo}
            acoes={<button className={btn} disabled={!pronto} aria-expanded={linha === x.id} onClick={() => escolher(x.id, x.id)}>{linha === x.id ? 'Fechar' : 'Emitir'}</button>}>
            {linha === x.id && o && formulario}
          </Linha>
        ))}
      </Grupo>
      {[['Com erro', comErro], ['Pedidas e emitidas', pedidas]].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.reduce((a, n) => a + Number(n.valor || 0), 0)}
          acao={titulo !== 'Com erro' && <button className={btn} disabled={busy} onClick={() => acao('atualizar')}>Atualizar todas</button>}>
          {ls.map((n) => (
            <Linha key={n.id} titulo={n.tomador?.nome || 'Sem tomador'} sub={[n.numero_orc || 'Orçamento', n.nota_fiscal?.numero && `nota ${n.nota_fiscal.numero}`].filter(Boolean).join(', ')} valor={n.valor}
              quem={<span className={deuErro(n) ? 'text-erro' : ''}>{n.nota_fiscal?.erro || ROT[st(n)] || st(n)}, {new Date(n.criado_em).toLocaleDateString('pt-BR')}</span>}
              acoes={<>
                {deuErro(n) && <button className={btn} disabled={busy} onClick={() => acao('emitir', n.id)}>Tentar de novo</button>}
                {n.nota_fiscal?.pdf && <a className={btn} href={n.nota_fiscal.pdf} target="_blank" rel="noreferrer">PDF</a>}
                {n.nota_fiscal?.xml && <a className={btn} href={n.nota_fiscal.xml} target="_blank" rel="noreferrer">XML</a>}
                {n.nota_fiscal?.id && <button className={btn} disabled={busy} onClick={() => acao('atualizar', n.id)}>Atualizar</button>}
                {!deuErro(n) && opcoes.some((x) => x.id === n.orcamento_id) && <button className={btn} disabled={!pronto} aria-expanded={linha === n.id} onClick={() => escolher(n.orcamento_id, n.id)}>{linha === n.id ? 'Fechar' : 'Emitir outra'}</button>}
                {!['CANCELED', 'PROCESSING_CANCELLATION'].includes(st(n)) && n.nota_fiscal?.id && <button className={btn} disabled={busy} onClick={() => acao('cancelar', n.id)}>Cancelar</button>}
              </>}>
              {linha === n.id && o && formulario}
            </Linha>
          ))}
        </Grupo>
      ))}
      </>)}
    </div>
  );
}

function Grupo({ titulo, qtd, total, acao, children }) {
  if (!qtd) return null;
  return (
    <section aria-label={titulo} className="pt-3">
      <div className="flex items-center gap-4 border-b border-marinho pb-2 px-3 sm:px-4">
        <h2 className="text-sm font-semibold text-marinho flex-1">{titulo} <span className="font-normal text-marinho/75">{qtd}</span></h2>
        {acao}
        <span className="text-sm font-semibold tabular-nums text-marinho">{brl(total)}</span>
      </div>
      <ul>{children}</ul>
    </section>
  );
}

function Linha({ titulo, sub, quem, valor, acoes, children }) {
  return (
    <li className={`border-b border-linha ${children ? 'bg-marinho/5' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 sm:px-4 py-3 text-sm text-marinho">
        <span className="flex-1 min-w-[180px]"><span className="block font-medium break-words">{titulo}</span><span className="block text-xs text-marinho/75">{sub}</span></span>
        <span className="flex-1 min-w-[160px] text-marinho/75">{quem}</span>
        <span className="tabular-nums font-semibold whitespace-nowrap">{brl(valor)}</span>
        <span className="flex flex-wrap gap-2 sm:justify-end sm:min-w-[104px]">{acoes}</span>
      </div>
      {children}
    </li>
  );
}
