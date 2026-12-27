'use client';
// Lado direito da conversa: contato, retorno, o que o sistema sabe da imobiliária ou do prestador, e a calculadora.
// Tudo do sistema é lido com o login de quem atende. Nada é gravado daqui nos cadastros: os botões abrem a tela do sistema.
import { useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { fmtBRL, fmtDataHora, fmtDataHoraSP, fmtDate } from '@/lib/format';
import { ASSUNTOS_PREST } from '@/lib/conecta/regras';
import { cobrancaTexto, faixaDePreco, faixaTexto, itensParecidos, lerPrestador, linkFotos, ordemTexto, orcamentoTexto, pagamentoTexto, procurarNoSistema, situacaoOS, situacaoOrc, situacaoPag, visitasTexto } from '@/lib/conecta/sistema';
import { Modal, useLeitura } from './Pecas';

const Abrir = ({ href, nome, children = 'Abrir' }) => <Link className="btn btn-secundario cx-p" href={href} target="_blank" rel="noopener" aria-label={`Abrir ${nome}`}>{children}</Link>;
const Falhou = ({ r }) => <p className="cx-falha">{r.erro} <button type="button" className="btn btn-secundario cx-p" onClick={r.reler}>Tentar de novo</button></p>;

export function FichaContato({ c, meu, agir }) {
  const [parte, setParte] = useState(null);
  const [d, setD] = useState({});
  const [como, setComo] = useState('');
  return (
    <section className="cx-bloco cx-contato">
      <dl>
        <div><dt>Quem é</dt><dd>{c.papel}</dd></div>
        <div><dt>Telefone</dt><dd>{c.telefone}</dd></div>
        {c.imob && <div><dt>Imobiliária</dt><dd>{c.imob}</dd></div>}
        <div><dt>Mensagens da FixIn</dt><dd>{c.consentimento ?? (c.parou ? 'Pediu para parar' : 'Ainda não autorizou')}</dd></div>
      </dl>
      {meu && !parte && <div className="cx-linha">
        <button type="button" className="btn btn-secundario cx-p" onClick={() => { setD({ nome: c.cliente, papel: c.papel, imob: c.imob ?? '' }); setParte('edita'); }}>Editar contato</button>
        {!c.consentimento && <button type="button" className="btn btn-secundario cx-p" onClick={() => setParte('autoriza')}>Registrar autorização</button>}
      </div>}
      {meu && parte === 'edita' && <form className="cx-pilha" onSubmit={async (e) => { e.preventDefault(); if (await agir('contato', { id: c.id, ...d }, 'Contato salvo')) setParte(null); }}>
        <label className="cx-campo"><span>Nome</span><input value={d.nome} maxLength={80} onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
        <label className="cx-campo"><span>Quem é</span><input value={d.papel} maxLength={40} placeholder="Ex.: imobiliária, morador" onChange={(e) => setD({ ...d, papel: e.target.value })} /></label>
        <label className="cx-campo"><span>Imobiliária</span><input value={d.imob} maxLength={80} onChange={(e) => setD({ ...d, imob: e.target.value })} /></label>
        <div className="cx-linha"><button className="btn btn-primario cx-p" disabled={!d.nome.trim() || !d.papel.trim()}>Salvar</button><button type="button" className="btn btn-secundario cx-p" onClick={() => setParte(null)}>Cancelar</button></div>
      </form>}
      {meu && parte === 'autoriza' && <form className="cx-pilha" onSubmit={async (e) => { e.preventDefault(); if (await agir('autorizou', { id: c.id, como: como.trim() }, 'Autorização registrada')) setParte(null); }}>
        <label className="cx-campo"><span>Como o cliente autorizou</span><input value={como} maxLength={120} placeholder="Ex.: disse sim nesta conversa" onChange={(e) => setComo(e.target.value)} /></label>
        <p className="cx-suave">Só registre se o cliente autorizou mesmo. Fica com o seu nome e a hora.</p>
        <div className="cx-linha"><button className="btn btn-primario cx-p" disabled={!como.trim()}>Registrar</button><button type="button" className="btn btn-secundario cx-p" onClick={() => setParte(null)}>Cancelar</button></div>
      </form>}
    </section>
  );
}

const paraCampo = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
export function FichaRetorno({ c, agora, agir }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const [em, setEm] = useState('');
  const quando = new Date(em).getTime();
  if (c.retorno) return (
    <section className="cx-bloco"><h3>Retorno prometido</h3>
      <p><span className={`cx-selo ${c.retorno.em <= agora ? 'cx-ruim' : 'cx-atento'}`}>{c.retorno.em <= agora ? 'Atrasado' : 'Marcado'}</span> {fmtDataHora(c.retorno.em)}<br />{c.retorno.texto}</p>
      <button type="button" className="btn btn-secundario cx-p" onClick={() => agir('retorno', { id: c.id })}>Já retornei</button></section>
  );
  return (
    <section className="cx-bloco"><h3>Retorno prometido</h3>
      {!aberto ? <button type="button" className="btn btn-secundario cx-p" onClick={() => { setEm(paraCampo(Date.now() + 3_600_000)); setAberto(true); }}>Marcar retorno</button>
        : <form className="cx-pilha" onSubmit={async (e) => { e.preventDefault(); if (await agir('retorno', { id: c.id, em: quando, texto: texto.trim() })) setAberto(false); }}>
          <label className="cx-campo"><span>O que ficou combinado</span><input value={texto} maxLength={140} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: avisar quando o orçamento sair" /></label>
          <label className="cx-campo"><span>Quando</span><input type="datetime-local" value={em} onChange={(e) => setEm(e.target.value)} /></label>
          <div className="cx-linha"><button className="btn btn-primario cx-p" disabled={!texto.trim() || !(quando > agora)}>Salvar</button><button type="button" className="btn btn-secundario cx-p" onClick={() => setAberto(false)}>Cancelar</button></div>
        </form>}
    </section>
  );
}

/** Chamados do telefone, orçamentos, obras e cobranças da imobiliária. */
export function NoSistema({ c, meu, dono, agir, aoResponder }) {
  const r = useLeitura(() => procurarNoSistema(createClient(), c.telefone, c.imob), `${c.telefone}|${c.imob ?? ''}`);
  const [imob, setImob] = useState('');
  const d = r.dados;
  const por = (t, nome) => meu && <button type="button" className="btn btn-secundario cx-p" aria-label={`Pôr na resposta: ${nome}`} onClick={() => aoResponder(t)}>Responder</button>;
  return (
    <section className="cx-bloco"><h3>No sistema</h3>
      {r.erro ? <Falhou r={r} /> : !d ? <p className="cx-suave">Procurando…</p> : <>
        {d.lead && <p>Pediu contato pelo site: <b>{d.lead.imobiliaria || d.lead.nome}</b></p>}
        {d.chamados.length > 0 && <><h4>Chamados deste telefone</h4><ul className="cx-lista">{d.chamados.map((x) => <li key={x.id}><span><b>{x.numero}</b><small>{x.titulo}</small></span><Abrir href={`/master/chamados/${x.id}`} nome={`chamado ${x.numero}`} /></li>)}</ul></>}
        {!d.cliente && <>
          <p className="cx-suave">{c.imob ? `"${c.imob}" não está no cadastro de imobiliárias.` : 'Contato ainda sem imobiliária.'}</p>
          {meu && <form className="cx-linha" onSubmit={(e) => { e.preventDefault(); if (imob) agir('contato', { id: c.id, nome: c.cliente, papel: c.papel === 'Número novo' ? 'Imobiliária' : c.papel, imob }, 'Imobiliária ligada ao contato'); }}>
            <select className="cx-entrada cx-cresce" value={imob} aria-label="Imobiliária do contato" onChange={(e) => setImob(e.target.value)}><option value="">Escolha a imobiliária</option>{d.imobiliarias.map((n) => <option key={n}>{n}</option>)}</select>
            <button className="btn btn-secundario cx-p" disabled={!imob}>Ligar</button></form>}
        </>}
        {d.cliente && <>
          <h4>Orçamentos e obras</h4>
          {!d.orcamentos.length ? <p className="cx-suave">Nada em andamento.</p> : <ul className="cx-lista">{d.orcamentos.map((o) => <li key={o.id}><span><b>{o.numero}</b> <i>{situacaoOrc(o)}</i><small>{o.endereco}</small></span><span className="cx-linha">{por(orcamentoTexto(o), o.numero)}<Abrir href={`/master/orcamentos/${o.id}`} nome={`orçamento ${o.numero}`} /></span></li>)}</ul>}
          {dono && <><h4>Cobranças em aberto</h4>
            {!d.cobrancas.length ? <p className="cx-suave">Nenhuma.</p> : <ul className="cx-lista">{d.cobrancas.map((x) => <li key={x.id}><span><b>{fmtBRL(x.valor)}</b> <i className={x.status === 'vencida' ? 'cx-falha' : ''}>{x.status === 'vencida' ? 'venceu' : 'vence'} {fmtDate(x.vencimento)}</i><small>{x.lancamentos.descricao}</small></span>{por(cobrancaTexto(x), fmtBRL(x.valor))}</li>)}</ul>}</>}
        </>}
      </>}
    </section>
  );
}

export function CanalPrestador({ c, assunto, meu, aoResponder }) {
  const [escolhido, setEscolhido] = useState(null);
  const r = useLeitura(() => lerPrestador(createClient(), c.telefone), c.telefone);
  const a = escolhido ?? assunto, p = r.dados;
  const por = (t, rotulo = 'Responder') => meu && <button type="button" className="btn btn-primario cx-p" onClick={() => aoResponder(t)}>{rotulo}</button>;
  return (
    <section className="cx-bloco"><h3>Canal do prestador</h3>
      <div className="cx-fichas" role="group" aria-label="Assunto do prestador">{ASSUNTOS_PREST.map((x) => <button key={x} type="button" aria-pressed={a === x} onClick={() => setEscolhido(x)}>{x}</button>)}</div>
      {r.erro ? <Falhou r={r} /> : r.lendo ? <p className="cx-suave">Lendo o cadastro…</p>
        : !p ? <p>Este telefone não está no cadastro de prestadores ativos. Confira quem é antes de passar qualquer dado.</p>
          : a === 'Visitas' ? <>
            {!p.visitas.length ? <p className="cx-suave">Nenhuma visita marcada.</p> : <ul className="cx-lista">{p.visitas.map((v) => <li key={v.id}><span><b>{fmtDataHoraSP(v.data_hora)}</b>{v.status === 'pendente' && <i> a confirmar</i>}<small>{v.endereco}</small></span></li>)}</ul>}
            <div className="cx-linha">{por(visitasTexto(p.visitas), 'Mandar a agenda')}<Abrir href="/master/visitas" nome="a agenda de visitas">Abrir agenda</Abrir></div></>
            : a === 'Pagamento' ? <>
              {!p.pagamentos.length ? <p className="cx-suave">Nenhum pagamento registrado.</p> : <ul className="cx-lista">{p.pagamentos.map((x) => <li key={x.id}><span><b>{x.ordens_servico?.numero}</b> <i>{situacaoPag(x)}</i><small>{fmtBRL(x.valor)}</small></span>{por(pagamentoTexto(x))}</li>)}</ul>}
              <p className="cx-suave">O valor não vai na mensagem: o prestador vê no acesso dele.</p></>
              : !p.ordens.length ? <p className="cx-suave">Nenhuma ordem em aberto.</p>
                : <ul className="cx-lista">{p.ordens.map((o) => <li key={o.id}><span><b>{o.numero}</b> <i>{situacaoOS(o)}{o.prazo_em ? `, prazo ${fmtDate(o.prazo_em)}` : ''}</i><small>{o.endereco}</small></span>
                  <span className="cx-linha">{a === 'Fotos' ? (linkFotos(o) ? por(`Envie as fotos da ordem ${o.numero} por este link: ${linkFotos(o)}`, 'Mandar o link') : <Abrir href={`/master/ordens/${o.id}`} nome={`ordem ${o.numero}`}>Criar o link</Abrir>)
                    : <>{por(ordemTexto(o))}<Abrir href={`/master/ordens/${o.id}`} nome={`ordem ${o.numero}`} /></>}</span></li>)}</ul>}
    </section>
  );
}

const MARGENS = [10, 15, 20, 25, 30, 40, 50];
/** Estimativa pelo que a FixIn já cobrou em serviços parecidos. O preço certo sai no orçamento. */
export function Calculadora({ pode, aoFechar, aoResponder }) {
  const [termo, setTermo] = useState('');
  const [margem, setMargem] = useState(20);
  const [r, setR] = useState(null); // { termo, itens } | { erro }
  const [lendo, setLendo] = useState(false);
  const faixa = r?.itens && faixaDePreco(r.itens, margem);
  const buscar = async (e) => {
    e.preventDefault();
    setLendo(true);
    try { setR({ termo, itens: await itensParecidos(createClient(), termo) }); } catch (x) { setR({ erro: x.message }); }
    setLendo(false);
  };
  return (
    <Modal titulo="Calculadora de serviço" aoFechar={aoFechar} rodape={<>
      <button type="button" className="btn btn-secundario" onClick={aoFechar}>Fechar</button>
      <button type="button" className="btn btn-primario" disabled={!pode || !faixa} onClick={() => aoResponder(faixaTexto(r.termo, faixa))}>Pôr na resposta</button></>}>
      <form className="cx-linha" onSubmit={buscar}>
        <label className="cx-campo cx-cresce"><span>Serviço</span><input autoFocus value={termo} maxLength={80} placeholder="Ex.: pintura parede quarto" onChange={(e) => setTermo(e.target.value)} /></label>
        <button className="btn btn-primario cx-baixo" disabled={termo.trim().length < 3 || lendo}>Calcular</button>
      </form>
      <label className="cx-campo"><span>Margem da FixIn</span><select value={margem} onChange={(e) => setMargem(Number(e.target.value))}>{MARGENS.map((m) => <option key={m} value={m}>{m}%</option>)}</select></label>
      <div className="cx-valor" role="status">{lendo ? 'Procurando serviços parecidos…' : !r ? 'Escreva o serviço para ver a faixa de preço.' : r.erro ? r.erro
        : !faixa ? `Só ${r.itens.length} serviço(s) parecido(s) aprovado(s). É pouco para estimar: faça um orçamento.`
          : <><b>{fmtBRL(faixa.de)} a {fmtBRL(faixa.ate)}</b><span>Mais comum: {fmtBRL(faixa.meio)} · {faixa.n} serviços aprovados parecidos</span></>}</div>
      <p className="cx-suave">Preço ao cliente, por serviço, já com a margem. A margem não aparece na mensagem. O valor certo depende do imóvel e sai no orçamento.</p>
    </Modal>
  );
}

/** A FixIn escreve primeiro: precisa de autorização do cliente e de mensagem aprovada pela Meta. */
export function NovaConversa({ modelos, aoFechar, aoOk }) {
  const [d, setD] = useState({ nome: '', telefone: '', como: '' });
  const [escolhe, setEscolhe] = useState(false);
  const chave = useRef(crypto.randomUUID()), indo = useRef(false); // a mesma chave na segunda tentativa: não sai duas vezes
  const n = d.telefone.replace(/\D/g, '').length;
  if (escolhe) return <Modelos cliente={d.nome.trim()} modelos={modelos} aoFechar={() => setEscolhe(false)} aoOk={(m, campos) => {
    if (indo.current) return;
    indo.current = true;
    aoOk({ ...d, chave: chave.current, modelo: m.id, campos }).finally(() => { indo.current = false; });
  }} />;
  return (
    <Modal titulo="Nova conversa" aoFechar={aoFechar} rodape={<>
      <button type="button" className="btn btn-secundario" onClick={aoFechar}>Cancelar</button>
      <button type="button" className="btn btn-primario" disabled={!d.nome.trim() || !d.como.trim() || n < 10 || n > 13} onClick={() => setEscolhe(true)}>Escolher a mensagem</button></>}>
      <label className="cx-campo"><span>Nome do cliente</span><input value={d.nome} maxLength={80} onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
      <label className="cx-campo"><span>WhatsApp com DDD</span><input type="tel" value={d.telefone} maxLength={20} onChange={(e) => setD({ ...d, telefone: e.target.value })} /></label>
      <label className="cx-campo"><span>Como o cliente autorizou</span><input value={d.como} maxLength={120} placeholder="Ex.: pediu pelo e-mail" onChange={(e) => setD({ ...d, como: e.target.value })} /></label>
      <p className="cx-suave">Sem autorização, não envie: reclamações derrubam o número. Fica registrado com o seu nome e a hora.</p>
    </Modal>
  );
}

const ROTULO = { nome: 'Nome', codigo: 'Número do orçamento ou da ordem', quando: 'Data e hora', endereco: 'Endereço' };
export function Modelos({ cliente, modelos, aoFechar, aoOk }) {
  const [m, setM] = useState(null);
  const [v, setV] = useState({ nome: cliente.split(' ')[0] });
  const prontos = modelos.filter((x) => x.aprovacao === 'aprovada');
  const campos = m ? [...new Set([...m.texto.matchAll(/\{([a-z]+)\}/g)].map((x) => x[1]))] : [];
  return (
    <Modal titulo={m ? m.nome : 'Mensagens prontas'} aoFechar={aoFechar} rodape={m && <>
      <button type="button" className="btn btn-secundario" onClick={() => setM(null)}>Voltar</button>
      <button type="button" className="btn btn-primario" disabled={campos.some((k) => !v[k]?.trim())} onClick={() => aoOk(m, v)}>Enviar</button></>}>
      {m ? <>
        {campos.map((k) => <label key={k} className="cx-campo"><span>{ROTULO[k] ?? k}</span><input value={v[k] ?? ''} maxLength={200} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}
        <div className="cx-balao cx-equipe cx-inteiro">{m.texto.replace(/\{([a-z]+)\}/g, (x, k) => v[k]?.trim() || x)}</div>
      </> : <>
        {!prontos.length && <p className="cx-suave">Nenhuma mensagem aprovada pela Meta ainda.</p>}
        <ul className="cx-lista">{prontos.map((x) => <li key={x.id}><span><b>{x.nome}</b><small>{x.texto}</small></span><button type="button" className="btn btn-primario cx-p" aria-label={`Usar ${x.nome}`} onClick={() => setM(x)}>Usar</button></li>)}</ul>
      </>}
    </Modal>
  );
}
