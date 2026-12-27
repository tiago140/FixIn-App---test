'use client';
// Visão geral: o agora, a equipe, o período e a saúde do número. Recebe só o que o servidor deixou a pessoa ver.
import { useState } from 'react';
import { fmtBRL } from '@/lib/format';
import { EU, GRATIS, custoMes, esperaMin, numeroLigado, retornoAtrasado, semResponsavel, somarPor, textoEspera } from '@/lib/conecta/regras';
import { Avatar } from './Pecas';

export default function Geral({ conversas, vivo, cfg, agora, aoAbrir }) {
  const [dias, setDias] = useState(7);
  const { eu, numero } = vivo, alerta = cfg.alertaMin;
  const espera = (c) => esperaMin(c, Date.now());
  const esperas = conversas.map((c) => esperaMin(c, agora)).filter((x) => x !== null);
  const falhou = (c) => c.msgs.some((m) => m.estado === 'falhou');
  const cartoes = [
    ['Esperando resposta', esperas.length, false, (c) => espera(c) !== null],
    [`Esperando há ${textoEspera(alerta)} ou mais`, esperas.filter((e) => e >= alerta).length, true, (c) => (espera(c) ?? -1) >= alerta],
    ['Sem dono', conversas.filter(semResponsavel).length, true, semResponsavel],
    ['Retorno atrasado', conversas.filter((c) => retornoAtrasado(c, agora)).length, true, (c) => retornoAtrasado(c, Date.now())],
    ['Envio que falhou', conversas.filter(falhou).length, true, falhou],
  ];
  const hist = vivo.historico.filter((h) => h.dias === dias), porPessoa = somarPor(hist, 'pessoa');
  const pessoas = [{ nome: EU, setor: eu.setor }, ...(eu.acesso === 'atendente' ? [] : cfg.equipe.filter((p) => p.ativo && (eu.acesso === 'admin' || p.setor === eu.setor)))];
  return (
    <div className="cx-pilha">
      <div className="cx-entre"><h2>Agora</h2><span className="cx-suave">{esperas.length ? `Maior espera: ${textoEspera(Math.max(...esperas))}` : 'Ninguém esperando'}</span></div>
      <div className="cx-cartoes">{cartoes.map(([nome, valor, ruim, casa]) => (
        <button key={nome} type="button" className={`cx-quadro cx-cartao${ruim && valor ? ' cx-alerta' : ''}`} disabled={!valor} onClick={() => aoAbrir({ nome, casa })}><span>{nome}</span><b>{valor}</b><small>{valor ? 'Ver conversas' : 'Nenhuma'}</small></button>))}</div>
      <div className="cx-entre"><h2>Período</h2><div className="cx-fichas" role="group" aria-label="Período">{[7, 30].map((d) => <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}>{d} dias</button>)}</div></div>
      <section className="cx-quadro cx-rolar"><h3>{eu.acesso === 'atendente' ? 'Meu atendimento' : 'Equipe'}</h3>
        <table><thead><tr><th>Pessoa</th><th>Setor</th><th>Abertas agora</th><th>Esperando</th><th>Conversas</th><th>Tempo de resposta</th></tr></thead>
          <tbody>{pessoas.map((p) => {
            const dela = conversas.filter((c) => c.dono === p.nome), h = porPessoa.find((x) => x.nome === p.nome);
            return <tr key={p.nome} data-setor={p.setor}><td><span className="cx-linha"><Avatar nome={p.nome} foto={cfg.fotos[p.nome]} pequeno /><b>{p.nome}</b></span></td><td><span className="cx-selo cx-setor">{p.setor}</span></td>
              <td>{dela.length ? <button type="button" className="cx-link" aria-label={`Ver as ${dela.length} conversas de ${p.nome}`} onClick={() => aoAbrir({ nome: `Com ${p.nome}`, casa: (c) => !c.resolvida && c.dono === p.nome })}>{dela.length}</button> : 0}</td>
              <td>{dela.filter((c) => esperaMin(c, agora) !== null).length}</td><td>{h?.conversas ?? 0}</td><td>{h ? textoEspera(h.respostaMin) : 'sem dados'}</td></tr>;
          })}</tbody></table></section>
      <div className="cx-duas">
        {eu.acesso !== 'gestor' && <Barras titulo="Conversas por setor" dados={somarPor(hist, 'setor')} setores />}
        <Barras titulo="Conversas por imobiliária" dados={somarPor(hist, 'imob')} />
      </div>
      {eu.acesso === 'admin' && <section className="cx-quadro"><h3>Saúde do número</h3>
        <dl className="cx-saude">
          <div><dt>Conexão</dt><dd>{numeroLigado(cfg) ? 'Ligado' : 'Falta ligar'}</dd></div>
          <div><dt>Envios</dt><dd className={vivo.pausada ? 'cx-falha' : ''}>{vivo.pausada ? 'Pausados' : 'Funcionando'}</dd></div>
          <div><dt>Qualidade na Meta</dt><dd>{numero.prontasParadas ? 'Caiu' : 'Sem aviso de queda'}</dd></div>
          <div><dt>Limite de avisos</dt><dd>{numero.limite ?? 'Ver na Meta'}</dd></div>
          <div><dt>Respostas grátis no mês</dt><dd>{Math.min(numero.comuns, GRATIS)} de {GRATIS.toLocaleString('pt-BR')}</dd></div>
          <div><dt>Gasto estimado do mês</dt><dd>{fmtBRL(custoMes(numero.comuns, numero.prontas))}</dd></div>
        </dl></section>}
    </div>
  );
}

function Barras({ titulo, dados, setores }) {
  const max = Math.max(1, ...dados.map((d) => d.conversas));
  return (
    <section className="cx-quadro"><h3>{titulo}</h3>
      {!dados.length ? <p className="cx-suave">Sem conversas no período.</p> : <ul className="cx-barras">{dados.map((d) => <li key={d.nome} data-setor={setores ? d.nome : undefined} title={`Resposta em ${textoEspera(d.respostaMin)}`}><span>{d.nome}</span><b>{d.conversas}</b><i style={{ width: `${(d.conversas / max) * 100}%` }} /></li>)}</ul>}
    </section>
  );
}
