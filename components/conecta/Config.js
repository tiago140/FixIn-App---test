'use client';
// Configurações da central (só administrador). Edita um rascunho; nada vale antes de Salvar.
import { useState } from 'react';
import { fmtDate } from '@/lib/format';
import { reduzirImagem } from '@/lib/reduzirImagem';
import { lerArquivo } from '@/lib/conecta/central';
import { EU, NOME_ACESSO, PASSOS, SETORES, numeroLigado, problemasConfig } from '@/lib/conecta/regras';
import { Avatar } from './Pecas';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const APROVACAO = { aprovada: ['Aprovada', 'cx-bom'], analise: ['Em análise na Meta', 'cx-atento'], recusada: ['Recusada', 'cx-ruim'] };
const CAMPOS = ['nome', 'codigo', 'quando', 'endereco'];

export default function Config({ cfg, mudou, aoMudar, aoSalvar, aoDescartar, pausada, aoPausar, agir, avisar }) {
  const [secao, setSecao] = useState('numero');
  const [nova, setNova] = useState({ nome: '', email: '' });
  const [feriado, setFeriado] = useState('');
  const [modelo, setModelo] = useState({ nome: '', texto: '' });
  const muda = (m) => aoMudar({ ...cfg, ...m });
  const pessoa = (n, m) => muda({ equipe: cfg.equipe.map((p) => (p.nome === n ? { ...p, ...m } : p)) });
  const dia = (i, h) => muda({ semana: cfg.semana.map((x, k) => (k === i ? h : x)) });
  const foto = (n) => async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { muda({ fotos: { ...cfg.fotos, [n]: `data:image/jpeg;base64,${await lerArquivo(await reduzirImagem(f, 256))}` } }); } catch (x) { avisar('Não consegui abrir essa imagem. Use JPG ou PNG.', true); }
  };
  const Foto = (n) => <span className="cx-linha"><Avatar nome={n} foto={cfg.fotos[n]} /><span><b>{n}</b><br /><label className="cx-link">{cfg.fotos[n] ? 'Trocar foto' : 'Colocar foto'}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Foto de ${n}`} onChange={foto(n)} /></label>
    {cfg.fotos[n] && <> <button type="button" className="cx-link" aria-label={`Tirar foto de ${n}`} onClick={() => { const { [n]: _, ...fotos } = cfg.fotos; muda({ fotos }); }}>Tirar</button></>}</span></span>;
  const nome = nova.nome.trim(), email = nova.email.trim().toLowerCase();
  const repetido = [EU, ...cfg.equipe.map((p) => p.nome)].some((n) => n.toLowerCase() === nome.toLowerCase());
  const podePessoa = nome && !repetido && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const problemas = problemasConfig(cfg);
  const errado = [...modelo.texto.matchAll(/\{([^}]*)\}/g)].find((x) => !CAMPOS.includes(x[1]))?.[0];
  return (
    <div className="cx-pilha">
      <nav className="cx-fichas" aria-label="Seções das configurações">{[['numero', 'Número e Meta'], ['equipe', 'Equipe'], ['horario', 'Horário e prazos'], ['modelos', 'Mensagens prontas']].map(([k, n]) => <button key={k} type="button" aria-pressed={secao === k} onClick={() => setSecao(k)}>{n}</button>)}</nav>

      {secao === 'numero' && <>
        <section className="cx-quadro"><div className="cx-entre"><div><h3>Situação</h3>
          <p>{numeroLigado(cfg) ? <span className="cx-selo cx-bom">Número ligado</span> : <span className="cx-selo cx-atento">Ainda não ligado</span>} {pausada && <span className="cx-selo cx-ruim">Envios pausados</span>}</p>
          <p className="cx-suave">A pausa vale na hora, para todos. As mensagens dos clientes continuam chegando.</p></div>
          {pausada ? <button type="button" className="btn btn-primario" onClick={() => agir('pausar', { sim: false }, 'Envios retomados')}>Retomar envios</button> : <button type="button" className="btn btn-perigo" onClick={aoPausar}>Pausar envios</button>}</div></section>
        <section className="cx-quadro"><div className="cx-entre"><h3>Passo a passo para ligar à Meta</h3><span className="cx-suave">{PASSOS.filter((p) => cfg.passos.includes(p.id)).length} de {PASSOS.length} feitos</span></div>
          <ol className="cx-lista">{PASSOS.map((p) => <li key={p.id}><label className="cx-check"><input type="checkbox" checked={cfg.passos.includes(p.id)} onChange={(e) => muda({ passos: e.target.checked ? [...cfg.passos, p.id] : cfg.passos.filter((y) => y !== p.id) })} /><span><b>{p.nome}</b> <span className="cx-selo">{p.onde}</span><small>{p.ajuda}</small></span></label></li>)}</ol></section>
      </>}

      {secao === 'equipe' && <section className="cx-quadro"><h3>Equipe</h3>
        <p className="cx-suave">Atendente vê as suas conversas e a fila do setor. Gestor vê o setor inteiro. Administrador vê tudo e mexe nas configurações.</p>
        <ul className="cx-lista">
          <li className="cx-pessoa">{Foto(EU)}<label className="cx-campo"><span>Seu nome para o cliente</span><input value={cfg.meuNome} maxLength={40} onChange={(e) => muda({ meuNome: e.target.value })} /></label></li>
          {cfg.equipe.map((p) => <li key={p.nome} className="cx-pessoa">{Foto(p.nome)}
            <select className="cx-entrada" aria-label={`Setor de ${p.nome}`} value={p.setor} onChange={(e) => pessoa(p.nome, { setor: e.target.value })}>{SETORES.map((s) => <option key={s}>{s}</option>)}</select>
            <select className="cx-entrada" aria-label={`Acesso de ${p.nome}`} value={p.acesso} onChange={(e) => pessoa(p.nome, { acesso: e.target.value })}>{Object.entries(NOME_ACESSO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <label className="cx-check"><input type="checkbox" checked={p.ativo} onChange={(e) => pessoa(p.nome, { ativo: e.target.checked })} />Atende</label></li>)}
        </ul>
        <form className="cx-linha" onSubmit={(e) => { e.preventDefault(); if (!podePessoa) return; muda({ equipe: [...cfg.equipe, { nome, email, setor: 'Orçamentos', acesso: 'atendente', ativo: true }] }); setNova({ nome: '', email: '' }); }}>
          <input className="cx-entrada" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} placeholder="Nome da pessoa" aria-label="Nome da pessoa" />
          <input className="cx-entrada" type="email" value={nova.email} onChange={(e) => setNova({ ...nova, email: e.target.value })} placeholder="E-mail do login no sistema" aria-label="E-mail do login no sistema" />
          <button className="btn btn-secundario" disabled={!podePessoa}>Adicionar pessoa</button>{nome && repetido && <span className="cx-falha">Já existe alguém com esse nome.</span>}</form>
        <label className="cx-check"><input type="checkbox" checked={cfg.assinar} onChange={(e) => muda({ assinar: e.target.checked })} />Colocar o nome de quem atende no começo de cada mensagem</label>
        <p className="cx-suave">Só entra quem já tem acesso da equipe FixIn no sistema. No WhatsApp aparecem a foto e o nome da empresa; a foto da pessoa aparece só aqui dentro.</p></section>}

      {secao === 'horario' && <div className="cx-duas">
        <section className="cx-quadro"><h3>Horário de atendimento</h3>
          <ul className="cx-lista">{[1, 2, 3, 4, 5, 6, 0].map((i) => { const h = cfg.semana[i]; return <li key={i}><label className="cx-check"><input type="checkbox" checked={!!h} onChange={(e) => dia(i, e.target.checked ? { abre: '08:00', fecha: '18:00' } : null)} />{DIAS[i]}</label>
            {h ? <span className="cx-linha"><input className="cx-entrada" type="time" aria-label={`${DIAS[i]}, abre`} value={h.abre} onChange={(e) => dia(i, { ...h, abre: e.target.value })} />às<input className="cx-entrada" type="time" aria-label={`${DIAS[i]}, fecha`} value={h.fecha} onChange={(e) => dia(i, { ...h, fecha: e.target.value })} /></span> : <span className="cx-suave">Fechado</span>}</li>; })}</ul>
          <h4>Feriados</h4>
          <div className="cx-linha">{cfg.feriados.map((f) => <button key={f} type="button" className="btn btn-secundario cx-p" aria-label={`Tirar o feriado ${fmtDate(f)}`} onClick={() => muda({ feriados: cfg.feriados.filter((x) => x !== f) })}>{fmtDate(f)} ×</button>)}
            <input className="cx-entrada" type="date" value={feriado} onChange={(e) => setFeriado(e.target.value)} aria-label="Data do feriado" />
            <button type="button" className="btn btn-secundario" disabled={!feriado || cfg.feriados.includes(feriado)} onClick={() => { muda({ feriados: [...cfg.feriados, feriado].sort() }); setFeriado(''); }}>Adicionar</button></div></section>
        <div className="cx-pilha">
          <section className="cx-quadro"><h3>Mensagem fora do horário</h3><textarea className="cx-entrada" rows={4} aria-label="Mensagem fora do horário" value={cfg.avisoFora} maxLength={1000} onChange={(e) => muda({ avisoFora: e.target.value })} />
            <p className="cx-suave">Sai sozinha quando o cliente escreve com o atendimento fechado, no máximo uma vez a cada 12 horas.</p></section>
          <section className="cx-quadro cx-pilha"><h3>Prazos</h3>
            <label className="cx-campo"><span>Avisar em vermelho após quantos minutos de espera</span><input type="number" min={1} value={cfg.alertaMin || ''} onChange={(e) => muda({ alertaMin: Number(e.target.value) })} /></label>
            <label className="cx-check"><input type="checkbox" checked={cfg.devolverHoras !== null} onChange={(e) => muda({ devolverHoras: e.target.checked ? 4 : null })} />Conversa parada volta para a fila do setor</label>
            {cfg.devolverHoras !== null && <label className="cx-campo"><span>Voltar depois de quantas horas sem resposta</span><input type="number" min={1} value={cfg.devolverHoras || ''} onChange={(e) => muda({ devolverHoras: Number(e.target.value) })} /></label>}</section></div></div>}

      {secao === 'modelos' && <section className="cx-quadro"><h3>Mensagens prontas</h3><p className="cx-suave">Só as aprovadas pela Meta aparecem para a equipe.</p>
        <ul className="cx-lista">{cfg.modelos.map((m) => <li key={m.id}><span><b>{m.nome}</b> <span className={`cx-selo ${APROVACAO[m.aprovacao][1]}`}>{APROVACAO[m.aprovacao][0]}</span><small>{m.texto}</small></span><button type="button" className="btn btn-secundario text-erro cx-p" aria-label={`Tirar ${m.nome}`} onClick={() => agir('tirarModelo', { modelo: m.id }, 'Mensagem retirada')}>Tirar</button></li>)}</ul>
        <form className="cx-pilha" onSubmit={async (e) => { e.preventDefault(); if (await agir('novoModelo', modelo, 'Enviada para a Meta aprovar')) setModelo({ nome: '', texto: '' }); }}>
          <label className="cx-campo"><span>Nome da mensagem</span><input value={modelo.nome} maxLength={60} onChange={(e) => setModelo({ ...modelo, nome: e.target.value })} /></label>
          <label className="cx-campo"><span>Texto da mensagem</span><textarea rows={3} value={modelo.texto} maxLength={1024} placeholder="Ex.: Olá, {nome}. O orçamento {codigo} do imóvel {endereco} já está no sistema." onChange={(e) => setModelo({ ...modelo, texto: e.target.value })} /></label>
          <p className={errado ? 'cx-falha' : 'cx-suave'}>{errado ? `${errado} não existe. ` : ''}Campos que se preenchem na hora: {'{nome}, {codigo}, {quando} e {endereco}'}.</p>
          <div><button className="btn btn-secundario" disabled={!modelo.nome.trim() || !modelo.texto.trim() || !!errado}>Pedir aprovação</button></div></form></section>}

      {mudou && <div className="cx-salvar" role="region" aria-label="Alterações não salvas"><span className={`cx-cresce ${problemas.length ? 'cx-falha' : ''}`}>{problemas.join(' ') || 'Há alterações não salvas.'}</span>
        <button type="button" className="btn btn-secundario" onClick={aoDescartar}>Descartar</button><button type="button" className="btn btn-primario" disabled={!!problemas.length} onClick={aoSalvar}>Salvar</button></div>}
    </div>
  );
}
