'use client';
// Central de atendimento (WhatsApp). O servidor (função "conecta") decide tudo; aqui só se pede e se mostra.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Calculator, Check, CheckCheck, Clock, FileText, Image as Foto, Info, Lock, Mic, Paperclip, Plus, Send, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { NOME_APP, abrirAnexo, chamar, deConfig, lerArquivo, ligarAvisos, paraConfig, useConecta, useInstalar, useSinal } from '@/lib/conecta/central';
import { ABAS, EU, LIMITE_TEXTO, SETORES, abaDe, assuntoDe, comAssinatura, daAba, digitos, ehPrestador, emOrdem, esperaMin, impedimento, janelaRestante, retornoAtrasado, semAcento, semResponsavel, textoEspera } from '@/lib/conecta/regras';
import { guardarSom, liberarSom, novidade, somLigado, tocar } from '@/lib/conecta/som';
import { partesSP } from '@/lib/fuso';
import { Avatar, Modal, useMidia } from './Pecas';
import { Calculadora, CanalPrestador, FichaContato, FichaRetorno, Modelos, NoSistema, NovaConversa } from './Ficha';
import Geral from './Geral';
import Config from './Config';
import './conecta.css';

const ESTADO = { fila: 'Na fila', enviada: 'Enviada', entregue: 'Entregue', lida: 'Lida', falhou: 'Não enviada' };
const ANEXO = { foto: ['Foto', Foto], audio: ['Áudio', Mic], pdf: ['PDF', FileText] };
const dois = (n) => String(n).padStart(2, '0');
const hora = (em) => { const p = partesSP(new Date(em)); return `${dois(p.hora)}:${dois(p.min)}`; };
const diaDe = (em) => { const p = partesSP(new Date(em)); return `${dois(p.dia)}/${dois(p.mes)}`; };
const quando = (em, agora) => (diaDe(em) === diaDe(agora) ? hora(em) : diaDe(em));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export default function Conecta({ dono }) {
  const { estado: vivo, erro: semRede, ler } = useConecta();
  const estreita = useMidia('(max-width: 900px)'), larga = useMidia('(min-width: 1280px)');
  const [agora, setAgora] = useState(() => Date.now());
  const [conversas, setConversas] = useState([]);
  const [antigas, setAntigas] = useState([]);
  const [aba, setAba] = useState('minhas');
  const [setor, setSetor] = useState('');
  const [q, setQ] = useState('');
  const [abertaId, setAbertaId] = useState(null);
  const [rascunhos, setRascunhos] = useState({});
  const [janela, setJanela] = useState(null);
  const [parte, setParte] = useState('conversas');
  const [recorte, setRecorte] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [rascunhoCfg, setRascunhoCfg] = useState(null);
  const [som, setSom] = useState(true);
  const [recado, setRecado] = useState(null);
  const cfgSalva = useRef(null), ouvidas = useRef(null), assumiuEm = useRef(0), fim = useRef(null), arquivo = useRef(null), apaga = useRef(0);

  const avisar = useCallback((texto, erro) => { clearTimeout(apaga.current); setRecado({ texto, erro }); apaga.current = setTimeout(() => setRecado(null), erro ? 7000 : 3500); }, []);
  const agir = useCallback(async (acao, dados, ok) => {
    try { await chamar(acao, dados); if (ok) avisar(ok); ler(); return true; } catch (e) { avisar(e.message, true); ler(true); return false; } // relê tudo: apaga o que a tela mostrou antes da hora
  }, [avisar, ler]);

  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 15_000); return () => { clearInterval(t); clearTimeout(apaga.current); }; }, []);
  useEffect(() => {
    setSom(somLigado());
    const jeitos = ['pointerdown', 'keydown'];
    jeitos.forEach((j) => window.addEventListener(j, liberarSom));
    return () => jeitos.forEach((j) => window.removeEventListener(j, liberarSom));
  }, []);
  useEffect(() => {
    if (!vivo) return;
    const nova = paraConfig(vivo), antes = cfgSalva.current;
    cfgSalva.current = nova;
    setConversas(vivo.conversas);
    setAgora(Date.now());
    setCfg(nova);
    // quem está no meio de uma alteração não perde o que digitou; as mensagens prontas são sempre as do servidor
    setRascunhoCfg((r) => (r === antes ? nova : { ...r, modelos: nova.modelos }));
    const n = novidade(ouvidas.current, vivo.conversas);
    ouvidas.current = n.marcas;
    if (n.som) tocar(n.som);
  }, [vivo]);

  // resolvidas não vêm na leitura de sempre: o servidor manda quando a aba abre ou quando alguém procura
  const procura = q.trim(), querAntigas = aba === 'resolvidas' || procura.length > 2;
  useEffect(() => {
    if (!querAntigas) return undefined;
    let vale = true;
    const t = setTimeout(() => chamar('resolvidas', { q: procura }).then((r) => { if (vale) setAntigas(r.conversas); }, (e) => { if (vale) avisar(e.message, true); }), 300);
    return () => { vale = false; clearTimeout(t); };
  }, [querAntigas, procura, avisar]);

  const todas = useMemo(() => [...conversas, ...antigas.filter((a) => !conversas.some((c) => c.id === a.id))], [conversas, antigas]);
  const aberta = todas.find((c) => c.id === abertaId) ?? null;
  const qtd = aberta?.msgs.length ?? 0;
  useEffect(() => { const el = fim.current; if (el) el.scrollTop = el.scrollHeight; }, [abertaId, qtd, parte]);

  // lida é a que está na tela: vale ao abrir e também para o que chega com a conversa já aberta
  const lendo = parte === 'conversas' && aberta?.dono === EU && !aberta.resolvida && aberta.naoLidas > 0 ? aberta.id : null;
  useEffect(() => {
    if (!lendo || document.hidden) return;
    setConversas((l) => l.map((x) => (x.id === lendo ? { ...x, naoLidas: 0 } : x)));
    chamar('lida', { id: lendo }).catch(() => { /* a próxima leitura traz o número de volta e tenta de novo */ });
  }, [lendo, agora]);

  const lista = useMemo(() => {
    const t = semAcento(procura), n = digitos(procura);
    const casa = (c) => (!setor || c.setor === setor) && (!t || (/^[\d\s()+-]+$/.test(t) && n.length > 3 && digitos(c.telefone).includes(n)) || semAcento(`${c.cliente} ${c.telefone} ${c.imob ?? ''}`).includes(t));
    const l = todas.filter(casa);
    return recorte ? emOrdem(l.filter(recorte.casa), agora) : t ? emOrdem(l, agora) : aba === 'resolvidas' ? daAba(l, aba) : emOrdem(daAba(l, aba), agora);
  }, [todas, aba, setor, procura, agora, recorte]);
  useSinal(conversas.reduce((n, c) => n + (!c.dono || c.dono === EU ? c.naoLidas : 0), 0));

  if (!vivo || !cfg) return (
    <div className="cx"><div className="cx-quadro"><h1>{NOME_APP}</h1>{semRede ? <><p className="cx-falha">{semRede}</p><button type="button" className="btn btn-secundario" onClick={() => ler()}>Tentar de novo</button></> : <p className="cx-suave">Abrindo as conversas…</p>}</div></div>
  );

  const { acesso } = vivo.eu, pausada = vivo.pausada;
  const semDono = conversas.filter(semResponsavel).length, esperando = conversas.filter((c) => esperaMin(c, agora) !== null).length, atrasados = conversas.filter((c) => retornoAtrasado(c, agora)).length;
  const assinatura = cfg.assinar ? cfg.meuNome.trim() : undefined;
  const meu = aberta?.dono === EU && !aberta.resolvida;
  const porNaResposta = (t) => { setJanela(null); setRascunhos((r) => ({ ...r, [aberta.id]: [r[aberta.id], t].filter(Boolean).join('\n') })); };

  const enviar = (c, texto) => {
    const em = Date.now(), motivo = impedimento(c, em);
    if (motivo) { avisar(motivo, true); return; }
    // clique duplo: a mesma mensagem não sai duas vezes
    const ultima = c.msgs[c.msgs.length - 1], chave = crypto.randomUUID();
    if (ultima?.de === 'equipe' && em - ultima.em < 3000 && ultima.texto === texto) return;
    tocar('enviada');
    setRascunhos((r) => ({ ...r, [c.id]: '' }));
    // aparece na hora como "Na fila"; se o servidor recusar, o texto volta para a caixa
    setConversas((l) => l.map((x) => (x.id === c.id ? { ...x, naoLidas: 0, msgs: [...x.msgs, { id: chave, de: 'equipe', autor: EU, em, estado: 'fila', assinatura, texto }] } : x)));
    agir('enviar', { id: c.id, chave, texto }).then((ok) => { if (!ok) setRascunhos((r) => ({ ...r, [c.id]: r[c.id] || texto })); });
  };
  const anexar = async (c, f) => {
    if (f.size > (f.type === 'application/pdf' ? 10 : 5) * 1_048_576) { avisar('Arquivo grande demais: foto até 5 MB, PDF até 10 MB.', true); return; }
    try { const base64 = await lerArquivo(f); await agir('enviar', { id: c.id, chave: crypto.randomUUID(), arquivo: { nome: f.name, tipo: f.type, base64 } }); } catch (e) { avisar(e.message, true); }
  };
  const assumir = async (c) => { assumiuEm.current = Date.now(); if (await agir('assumir', { id: c.id, tomar: !!c.dono })) setAba(abaDe({ ...c, dono: EU })); };
  const resolver = async (c) => { setJanela(null); if (await agir('resolver', { id: c.id }, 'Conversa resolvida')) { tocar('resolvida'); setAbertaId(null); } };
  // o segundo clique de um clique duplo em "Assumir" cai no botão que acabou de aparecer no mesmo lugar
  const calmo = (f) => () => { if (Date.now() - assumiuEm.current > 600) f(); };

  const ficha = aberta && <>
    {ehPrestador(aberta) && !aberta.resolvida && <CanalPrestador key={`p${aberta.id}`} c={aberta} assunto={assuntoDe(aberta)} meu={meu} aoResponder={porNaResposta} />}
    <FichaContato key={`c${aberta.id}`} c={aberta} meu={meu} agir={agir} />
    {!aberta.resolvida && !aberta.fora && <FichaRetorno key={`r${aberta.id}`} c={aberta} agora={agora} agir={agir} />}
    {!aberta.resolvida && !ehPrestador(aberta) && <>
      <section className="cx-bloco"><label className="cx-campo"><span>Assunto</span>
        <select value={aberta.fora ? 'fora' : aberta.setor === 'Comercial' ? 'comercial' : 'atendimento'} onChange={(e) => agir('separar', { id: aberta.id, para: e.target.value })}>
          <option value="atendimento">Atendimento</option><option value="comercial">Comercial</option><option value="fora">Fora do assunto</option></select></label></section>
      {!aberta.fora && <NoSistema key={`s${aberta.id}`} c={aberta} meu={meu} dono={dono} agir={agir} aoResponder={porNaResposta} />}
    </>}
  </>;
  const temNaAba = (k) => daAba(conversas, k);

  return (
    <div className={`cx${aberta && parte === 'conversas' ? ' cx-com' : ''}`}>
      <header className="cx-topo">
        <div className="cx-entre">
          <div><h1>{NOME_APP}</h1><p>{plural(esperando, 'cliente esperando', 'clientes esperando')} resposta · {semDono} sem dono{atrasados > 0 && ` · ${plural(atrasados, 'retorno atrasado', 'retornos atrasados')}`}</p></div>
          <div className="cx-linha">
            <button type="button" className="btn cx-vidro cx-ic" aria-pressed={som} aria-label="Sons" title={som ? 'Sons ligados' : 'Sons desligados'} onClick={() => { guardarSom(!som); setSom(!som); tocar('mensagem'); }}>{som ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
            <Aplicativo avisos={vivo.avisos} avisar={avisar} />
            <button type="button" className="btn btn-primario" onClick={() => setJanela('iniciar')}><Plus size={18} />Nova conversa</button>
          </div>
        </div>
        <nav aria-label="Partes do atendimento">{[['conversas', 'Conversas'], ['geral', acesso === 'atendente' ? 'Meus números' : 'Visão geral'], ...(acesso === 'admin' ? [['config', 'Configurações']] : [])].map(([k, n]) => <button key={k} type="button" aria-pressed={parte === k} onClick={() => setParte(k)}>{n}</button>)}</nav>
      </header>

      {semRede && <Faixa titulo="Desatualizado.">{semRede}</Faixa>}
      {vivo.numero.prontasParadas && <Faixa titulo="Mensagens prontas paradas." botao={acesso === 'admin' && <button type="button" className="btn btn-secundario cx-p" onClick={() => agir('liberarProntas', {}, 'Mensagens prontas liberadas')}>Voltar a enviar</button>}>{vivo.numero.prontasParadas} As respostas da equipe continuam saindo.</Faixa>}
      {!!vivo.numero.presas && <Faixa titulo={plural(vivo.numero.presas, 'aviso da Meta não foi lido.', 'avisos da Meta não foram lidos.')}>Pode haver mensagem de cliente faltando. Chame o suporte.</Faixa>}
      {pausada && <Faixa titulo="Envios pausados.">{vivo.motivoPausa} As mensagens continuam chegando. O que a equipe escrever fica na fila e sai quando os envios forem retomados.</Faixa>}

      {parte === 'geral' && <Geral conversas={conversas} vivo={vivo} cfg={cfg} agora={agora} aoAbrir={(r) => { setRecorte(r); setQ(''); setSetor(''); setAbertaId(null); setParte('conversas'); }} />}
      {parte === 'config' && acesso === 'admin' && <Config cfg={rascunhoCfg} mudou={rascunhoCfg !== cfg} aoMudar={setRascunhoCfg} aoDescartar={() => setRascunhoCfg(cfg)} pausada={pausada} aoPausar={() => setJanela('pausar')} agir={agir} avisar={avisar}
        aoSalvar={async () => { const r = rascunhoCfg; if (await agir('salvar', deConfig(r, vivo.eu.nome), 'Configurações salvas')) setRascunhoCfg((x) => (x === r ? cfgSalva.current : x)); }} />}

      {parte === 'conversas' && <div className="cx-caixa">
        {(!estreita || !aberta) && <section className="cx-lado" aria-label="Conversas">
          <div className="cx-filtros">
            {recorte ? <div className="cx-entre"><b>{recorte.nome}</b><button type="button" className="btn btn-secundario cx-p" onClick={() => setRecorte(null)}>Ver todas</button></div>
              : <div className="cx-fichas" role="group" aria-label="Quais conversas">{ABAS.filter(([k]) => ['minhas', 'semdono', 'resolvidas', aba].includes(k) || (acesso !== 'atendente' && k !== 'fora') || temNaAba(k).length > 0).map(([k, nome]) => {
                const l = k === 'resolvidas' ? [] : temNaAba(k);
                return <button key={k} type="button" aria-pressed={aba === k} onClick={() => setAba(k)}>{nome}{l.length > 0 && <span className={`cx-n${l.some(semResponsavel) ? ' cx-n-ruim' : ''}`}>{l.length}</span>}</button>;
              })}</div>}
            <div className="cx-busca"><input className="cx-entrada" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar conversa" aria-label="Buscar conversa" />
              <select className="cx-entrada" value={setor} onChange={(e) => setSetor(e.target.value)} aria-label="Setor"><option value="">Setores</option>{SETORES.map((s) => <option key={s}>{s}</option>)}</select></div>
          </div>
          <div className="cx-itens">
            {!lista.length && <p className="cx-vazio">{procura || setor ? 'Nenhuma conversa com esse filtro.' : 'Nenhuma conversa aqui.'}</p>}
            {lista.map((c) => <Item key={c.id} c={c} fotos={cfg.fotos} agora={agora} alerta={cfg.alertaMin} atual={c.id === abertaId} aoAbrir={() => setAbertaId(c.id)} />)}
          </div>
        </section>}

        {aberta ? <section className="cx-chat" data-setor={aberta.setor} aria-label={`Conversa com ${aberta.cliente}`}>
          <header>
            {estreita && <button type="button" className="btn btn-secundario cx-ic" aria-label="Voltar para as conversas" onClick={() => setAbertaId(null)}><ArrowLeft size={18} /></button>}
            <Avatar nome={aberta.cliente} />
            <div className="cx-cresce"><h2 className="cx-corta">{aberta.cliente}</h2><p className="cx-corta cx-suave"><b className="cx-cor">{aberta.setor}</b> · {!aberta.dono ? 'sem dono' : aberta.dono === EU ? 'com você' : `com ${aberta.dono}`}</p></div>
            {!larga && <button type="button" className="btn btn-secundario cx-ic" aria-label="Dados do cliente" onClick={() => setJanela('ficha')}><Info size={18} /></button>}
            {meu && <><button type="button" className="btn btn-secundario" onClick={calmo(() => setJanela('transferir'))}>Transferir</button>
              <button type="button" className="btn btn-primario" onClick={calmo(() => (esperaMin(aberta, Date.now()) === null && !aberta.retorno ? resolver(aberta) : setJanela('resolver')))}><Check size={18} />Resolver</button></>}
            {!aberta.resolvida && aberta.dono !== EU && <button type="button" className="btn btn-primario" onClick={() => assumir(aberta)}>{aberta.dono ? 'Assumir no lugar' : 'Assumir'}</button>}
          </header>
          <div className="cx-msgs" ref={fim} tabIndex={0} aria-label="Mensagens" role="log">
            {aberta.msgs.map((m, i) => <div key={m.id} className="cx-msg">
              {(i === 0 || diaDe(m.em) !== diaDe(aberta.msgs[i - 1].em)) && <div className="cx-dia">{new Date(m.em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' })}</div>}
              <Balao m={m} fotos={cfg.fotos} aoAbrir={() => abrirAnexo(m.id).catch((e) => avisar(e.message, true))} />
            </div>)}
          </div>
          <Escrever key={aberta.id} c={aberta} agora={agora} assinatura={assinatura} texto={rascunhos[aberta.id] ?? ''} aoMudar={(t) => setRascunhos((r) => ({ ...r, [aberta.id]: t }))} aoEnviar={(t) => enviar(aberta, t)}
            aoAnotar={(t) => agir('nota', { id: aberta.id, texto: t }, 'Nota salva')} aoAnexar={() => arquivo.current?.click()} abrir={setJanela} />
          <input ref={arquivo} type="file" hidden accept="image/jpeg,image/png,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) anexar(aberta, f); }} />
        </section> : !estreita && <section className="cx-chat cx-nada"><img src="/logo-fixin-icone-branco.png" alt="" />
          <h2>{esperando ? `${plural(esperando, 'cliente espera', 'clientes esperam')} uma resposta` : 'Tudo respondido'}</h2><p>{esperando ? 'Escolha uma conversa na lista.' : 'Quando um cliente escrever, a conversa aparece na lista e o som avisa.'}</p></section>}
        {aberta && larga && <aside className="cx-ficha" data-setor={aberta.setor} aria-label="Dados do cliente">{ficha}</aside>}
      </div>}

      {janela === 'ficha' && aberta && <Modal titulo={aberta.cliente} aoFechar={() => setJanela(null)}>{ficha}</Modal>}
      {janela === 'resolver' && aberta && <Modal titulo="Resolver sem responder?" aoFechar={() => setJanela(null)} rodape={<><button type="button" className="btn btn-secundario" onClick={() => setJanela(null)}>Voltar</button><button type="button" className="btn btn-perigo" onClick={() => resolver(aberta)}>Resolver mesmo assim</button></>}>
        <p>{aberta.retorno ? `Há um retorno prometido para ${aberta.cliente}: ${aberta.retorno.texto}.` : `${aberta.cliente} ainda espera uma resposta.`}</p></Modal>}
      {janela === 'transferir' && aberta && <Transferir c={aberta} equipe={cfg.equipe} aoFechar={() => setJanela(null)} aoOk={async (s, pessoa) => { setJanela(null); if (await agir('transferir', { id: aberta.id, setor: s, pessoa }, `Conversa transferida para ${pessoa || `a fila de ${s}`}`)) setAbertaId(null); }} />}
      {janela === 'iniciar' && <NovaConversa modelos={cfg.modelos} aoFechar={() => setJanela(null)} aoOk={async (d) => { if (await agir('iniciar', d, 'Conversa iniciada')) { setJanela(null); setParte('conversas'); setRecorte(null); setQ(''); setAba('minhas'); } }} />}
      {janela === 'modelos' && aberta && <Modelos cliente={aberta.cliente} modelos={cfg.modelos} aoFechar={() => setJanela(null)} aoOk={(m, campos) => { setJanela(null); agir('enviar', { id: aberta.id, chave: crypto.randomUUID(), modelo: m.id, campos }); }} />}
      {janela === 'calculadora' && aberta && <Calculadora pode={meu} aoFechar={() => setJanela(null)} aoResponder={porNaResposta} />}
      {janela === 'pausar' && <Modal titulo="Pausar todos os envios?" aoFechar={() => setJanela(null)} rodape={<><button type="button" className="btn btn-secundario" onClick={() => setJanela(null)}>Cancelar</button><button type="button" className="btn btn-perigo" onClick={() => { setJanela(null); agir('pausar', { sim: true }); }}>Pausar envios</button></>}>
        <p>Nenhuma mensagem sai do número da FixIn, de ninguém da equipe, até alguém retomar. As mensagens dos clientes continuam chegando.</p></Modal>}
      <div className={`cx-recado${recado?.erro ? ' cx-recado-erro' : ''}`} role="status">{recado?.texto}</div>
    </div>
  );
}

function Faixa({ titulo, children, botao }) {
  return <div className="cx-faixa" role="status"><AlertTriangle size={18} /><span className="cx-cresce"><b>{titulo}</b> {children}</span>{botao}</div>;
}

/** Instalar no computador e ligar os avisos do navegador. */
function Aplicativo({ avisos, avisar }) {
  const instalar = useInstalar();
  const [perm, setPerm] = useState('denied');
  const [ligado, setLigado] = useState(false);
  useEffect(() => { if ('Notification' in window) setPerm(Notification.permission); }, []);
  // já autorizado: refaz o cadastro ao abrir, para o aviso ficar no nome de quem está usando este computador agora
  useEffect(() => { if (avisos && perm === 'granted') ligarAvisos(avisos).then(() => setLigado(true), () => { /* o botão continua na tela */ }); }, [avisos, perm]);
  return <>
    {instalar && <button type="button" className="btn cx-vidro" onClick={instalar}>Instalar no computador</button>}
    {(perm === 'default' || (perm === 'granted' && !!avisos && !ligado)) && <button type="button" className="btn cx-vidro" onClick={async () => { try { await ligarAvisos(avisos); setLigado(true); avisar('Avisos ligados neste computador'); } catch (e) { avisar(e.message, true); } setPerm(Notification.permission); }}>Ligar avisos</button>}
  </>;
}

function Item({ c, fotos, agora, alerta, atual, aoAbrir }) {
  // a prévia é do que foi dito, não do registro interno
  const ultima = c.msgs.filter((m) => m.de !== 'sistema' && m.de !== 'nota').pop() ?? c.msgs[c.msgs.length - 1];
  const espera = esperaMin(c, agora), urgente = c.urgente && !c.resolvida;
  return (
    <button type="button" className={`cx-item${c.naoLidas ? ' cx-nova' : ''}${urgente ? ' cx-urgente' : ''}`} data-setor={c.setor} aria-current={atual || undefined} onClick={aoAbrir}>
      <Avatar nome={c.cliente} />
      <span className="cx-cresce">
        <span className="cx-entre"><b className="cx-corta">{c.cliente}</b>{ultima && <small>{quando(ultima.em, agora)}</small>}</span>
        <span className="cx-entre"><span className="cx-corta cx-previa">{ultima?.autor && `${ultima.autor.split(' ')[0]}: `}{ultima?.texto || (ultima?.anexo && ANEXO[ultima.anexo.tipo]?.[0])}</span>{c.naoLidas > 0 && <span className="cx-n cx-n-ruim" aria-label={`${c.naoLidas} não lidas`}>{c.naoLidas}</span>}</span>
        <span className="cx-selos">
          <span className="cx-selo cx-setor">{assuntoDe(c) ?? c.setor}</span>
          {c.dono && c.dono !== EU && <span className="cx-selo"><Avatar nome={c.dono} foto={fotos[c.dono]} pequeno />{c.dono}</span>}
          {urgente && <span className="cx-selo cx-grave"><AlertTriangle size={12} />Urgente</span>}
          {(c.setor === 'Comercial' || ehPrestador(c)) && semResponsavel(c) && <span className="cx-selo cx-ruim">Sem dono</span>}
          {retornoAtrasado(c, agora) && <span className="cx-selo cx-ruim">Retorno atrasado</span>}
          {espera !== null && <span className={`cx-selo ${espera >= alerta ? 'cx-ruim' : 'cx-atento'}`}><Clock size={12} />Espera {textoEspera(espera)}</span>}
        </span>
      </span>
    </button>
  );
}

function Balao({ m, fotos, aoAbrir }) {
  if (m.de === 'sistema') return <div className="cx-sis">{m.texto} · {hora(m.em)}</div>;
  const [, Icone] = ANEXO[m.anexo?.tipo] ?? ANEXO.pdf;
  const balao = (
    <div className={`cx-balao cx-${m.de}`}>
      {m.de === 'nota' && <small><Lock size={12} /> <b>Nota interna de {m.autor}: o cliente não vê</b></small>}
      {m.modelo && <small><b>Mensagem pronta: {m.modelo}</b></small>}
      {m.anexo && <div className="cx-anexo"><Icone size={22} /><span><b>{m.anexo.nome}</b><small>{m.anexo.info}</small>{m.anexo.pronto && <button type="button" className="cx-link" onClick={aoAbrir}>Abrir</button>}</span></div>}
      {m.texto && <div>{m.assinatura && <b>{m.assinatura}:{'\n'}</b>}{m.texto}</div>}
      <small className={`cx-pe${m.estado === 'falhou' ? ' cx-nao-foi' : ''}`}>{m.de === 'equipe' && m.autor && `${m.autor} · `}{hora(m.em)}{m.estado && ` · ${ESTADO[m.estado]}`}{(m.estado === 'entregue' || m.estado === 'lida') && <CheckCheck size={14} />}{m.erro && `: ${m.erro}`}</small>
    </div>
  );
  return m.de === 'equipe' && !m.auto && m.autor ? <div className="cx-com-foto">{balao}<Avatar nome={m.autor} foto={fotos[m.autor]} pequeno /></div> : balao;
}

function Escrever({ c, agora, assinatura, texto, aoMudar, aoEnviar, aoAnotar, aoAnexar, abrir }) {
  // texto da nota separado do rascunho: um recado interno nunca vira mensagem para o cliente
  const [nota, setNota] = useState(null);
  const motivo = impedimento(c, agora), podeModelo = !impedimento(c, agora, true);
  const resta = Math.ceil(janelaRestante(c, agora) / 60_000), letras = comAssinatura(texto, assinatura).length;
  const pode = !!texto.trim() && letras <= LIMITE_TEXTO;
  if (nota !== null) return (
    <footer className="cx-anotando"><textarea className="cx-entrada" rows={2} autoFocus maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Recado para a equipe" aria-label="Nota interna" />
      <div className="cx-linha"><b className="cx-cresce">O cliente não vê esta nota.</b><button type="button" className="btn btn-secundario" onClick={() => setNota(null)}>Cancelar</button>
        <button type="button" className="btn btn-primario" disabled={!nota.trim()} onClick={async () => { if (await aoAnotar(nota.trim())) setNota(null); }}>Salvar nota</button></div></footer>
  );
  if (motivo) return (
    <footer className="cx-anotando cx-linha"><b className="cx-cresce">{motivo}</b><button type="button" className="btn btn-secundario" onClick={() => setNota('')}>Nota interna</button>
      {podeModelo && <button type="button" className="btn btn-primario" onClick={() => abrir('modelos')}>Enviar mensagem pronta</button>}</footer>
  );
  return (
    <footer>
      <textarea className="cx-entrada" rows={2} value={texto} onChange={(e) => aoMudar(e.target.value)} placeholder="Escreva a resposta" aria-label="Resposta"
        onKeyDown={(e) => { if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return; e.preventDefault(); if (pode) aoEnviar(texto.trim()); }} />
      <div className="cx-linha">
        <small className={resta < 120 || letras > LIMITE_TEXTO ? 'cx-falha' : undefined}>{letras > LIMITE_TEXTO ? `Passou ${letras - LIMITE_TEXTO} letras do limite do WhatsApp` : `Resposta livre por mais ${textoEspera(resta)}`}</small>
        <button type="button" className="btn btn-secundario" onClick={aoAnexar}><Paperclip size={16} />Anexar</button>
        <button type="button" className="btn btn-secundario" onClick={() => setNota('')}><Lock size={16} />Nota interna</button>
        {podeModelo && <button type="button" className="btn btn-secundario" onClick={() => abrir('modelos')}><Sparkles size={16} />Prontas</button>}
        <button type="button" className="btn btn-secundario" onClick={() => abrir('calculadora')}><Calculator size={16} />Calculadora</button>
        <button type="button" className="btn btn-primario" disabled={!pode} onClick={() => aoEnviar(texto.trim())}>Enviar<Send size={16} /></button>
      </div>
    </footer>
  );
}

function Transferir({ c, equipe, aoFechar, aoOk }) {
  const [s, setS] = useState(c.setor);
  const [pessoa, setPessoa] = useState('');
  return (
    <Modal titulo="Transferir conversa" aoFechar={aoFechar} rodape={<><button type="button" className="btn btn-secundario" onClick={aoFechar}>Cancelar</button><button type="button" className="btn btn-primario" onClick={() => aoOk(s, pessoa)}>Transferir</button></>}>
      <label className="cx-campo"><span>Setor</span><select value={s} onChange={(e) => { setS(e.target.value); setPessoa(''); }}>{SETORES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="cx-campo"><span>Pessoa</span><select value={pessoa} onChange={(e) => setPessoa(e.target.value)}><option value="">Deixar na fila do setor</option>{equipe.filter((p) => p.ativo && (p.setor === s || p.acesso === 'admin')).map((p) => <option key={p.nome}>{p.nome}</option>)}</select></label>
    </Modal>
  );
}
