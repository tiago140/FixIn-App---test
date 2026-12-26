'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtBRL, fmtDate, fmtDataHoraSP } from '@/lib/format';
import { candidatos, varredura } from '@/lib/conciliacao';
import { Conta } from '@/components/financeiro/Financeiro';
import { Grupo, Linha, Vazio } from '@/components/Lista';

const AVISO = { ligado: 'Ligado', parado: 'Parado pelo Asaas depois de falhas', desligado: 'Desligado' };
const falta = (c) => Math.max(0, Number(c.valor) - Number(c.valor_pago || 0));
const soma = (ls) => ls.reduce((a, m) => a + Number(m.valor), 0);

export default function Conciliacao({ estado, pendentes, recentes, contas, aCair, comprovantes }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState('');
  const [msg, setMsg] = useState(null); // { texto, erro }
  const [aberto, setAberto] = useState(null);

  async function enviar(chave, corpo, texto, url = '/api/asaas/conciliacao') {
    setOcupado(chave); setMsg(null);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok ? { texto: texto(j) } : { texto: j.error || 'Não foi possível concluir.', erro: true });
      if (r.ok) { setAberto(null); router.refresh(); }
    } catch (e) { setMsg({ texto: 'Falha de conexão.', erro: true }); }
    setOcupado('');
  }

  const confirmar = pendentes.filter((m) => m.situacao === 'confirmar');
  const conferir = pendentes.filter((m) => m.situacao === 'conferir');
  const conciliados = recentes.filter((m) => m.situacao === 'conciliado');
  const outros = recentes.filter((m) => m.situacao === 'neutro');
  const entradasPend = pendentes.filter((m) => Number(m.valor) > 0);
  const semConta = (m) => Number(m.valor) > 0 && !m.lancamento_id;
  const sugestoes = new Map(conferir.filter(semConta).map((m) => [m.id, candidatos(m, contas, comprovantes)]));
  const daConta = new Map(contas.filter((c) => c.orcamento_id && c.status !== 'pago').map((c) => [c.orcamento_id, c]));
  const enviados = varredura(comprovantes.filter((c) => daConta.has(c.orcamento_id)), entradasPend);
  const avisoRuim = estado.ultima_em && estado.aviso !== 'ligado';

  const sincronizar = () => enviar('sinc', { acao: 'sincronizar' }, (j) => (j.novos ? `${j.novos} movimento(s) novo(s): ${j.baixas} com baixa automática, ${j.conferir} para você ver.` : 'Tudo já estava conferido. Nada novo no extrato.'));

  return (
    <div>
      <div className="grid lg:grid-cols-[300px_minmax(0,1fr)] gap-x-14 gap-y-8 items-start mb-10">
        <Conta linhas={[{ nome: 'Já ligado a uma conta', nota: 'últimos 30 dias', valor: soma(conciliados) }, { nome: 'Esperando você', nota: `${entradasPend.length} recebimento(s)`, valor: soma(entradasPend) }]} total={{ nome: 'Entrou no Asaas', valor: soma(conciliados) + soma(entradasPend) }} />
        <div>
          <dl className="grid sm:grid-cols-3 gap-x-8 gap-y-5 text-sm text-marinho">
            <div><dt className="text-marinho/75">Saldo no Asaas</dt><dd className="text-base font-semibold tabular-nums">{estado.saldo != null ? fmtBRL(estado.saldo) : 'Ainda não buscado'}</dd></div>
            <div><dt className="text-marinho/75">Última conferência</dt><dd className="text-base font-semibold">{estado.ultima_em ? fmtDataHoraSP(estado.ultima_em) : 'Nunca'}</dd><dd className="text-xs text-marinho/75">repete sozinha a cada 3 horas</dd></div>
            <div><dt className="text-marinho/75">Aviso na hora do pagamento</dt><dd className={`text-base font-semibold ${avisoRuim ? 'text-erro' : ''}`}>{AVISO[estado.aviso] || 'Ainda não verificado'}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button type="button" className="btn btn-primario" disabled={!!ocupado} onClick={sincronizar}>{ocupado === 'sinc' ? 'Conferindo…' : 'Conferir agora'}</button>
            {avisoRuim && <button type="button" className="btn btn-secundario" disabled={!!ocupado} onClick={() => enviar('aviso', {}, () => 'Aviso religado. Clique em Conferir agora para atualizar esta tela.', '/api/asaas/webhook')}>{ocupado === 'aviso' ? 'Ligando…' : 'Religar o aviso'}</button>}
          </div>
          {msg && <p role={msg.erro ? 'alert' : 'status'} className={`mt-4 text-sm font-semibold ${msg.erro ? 'text-erro' : 'text-marinho'}`}>{msg.texto}</p>}
          {estado.erro && <p className="mt-4 text-sm font-semibold text-erro">A última busca falhou: {estado.erro}</p>}
          <p className="mt-5 text-xs text-marinho/75 max-w-xl">Só aparece aqui o que passou pela conta do Asaas. Pagamentos pela InfinitePay e depósitos em outro banco continuam com a conferência deles.</p>
        </div>
      </div>

      <Grupo titulo="Cobrança encontrada, falta você confirmar" qtd={confirmar.length} total={soma(confirmar)}
        acao={<button type="button" className="btn btn-primario !px-3 !py-1.5" disabled={!!ocupado} onClick={() => window.confirm(`Dar baixa em ${confirmar.length} recebimento(s), total de ${fmtBRL(soma(confirmar))}?`) && enviar('conf', { acao: 'confirmar' }, (j) => `${j.baixas} baixa(s) feita(s).${j.falhas ? ` ${j.falhas} foram para conferência.` : ''}`)}>{ocupado === 'conf' ? 'Dando baixa…' : 'Dar baixa em todos'}</button>}>
        {confirmar.map((m) => <Movimento key={m.id} m={m} />)}
      </Grupo>

      <Grupo titulo="Precisa da sua decisão" qtd={conferir.length} total={soma(conferir.filter((m) => Number(m.valor) > 0))}>
        {conferir.map((m) => (
          <Movimento key={m.id} m={m} motivo sugestao={sugestoes.get(m.id)?.[0]} acoes={<button type="button" aria-expanded={aberto === m.id} className="btn btn-secundario !px-3 !py-1.5" onClick={() => setAberto(aberto === m.id ? null : m.id)}>{aberto === m.id ? 'Fechar' : 'Resolver'}</button>}>
            {aberto === m.id && <Resolver m={m} contas={contas} sugestoes={sugestoes.get(m.id) || []} ocupado={ocupado === m.id} enviar={(corpo, texto) => enviar(m.id, { id: m.id, ...corpo }, () => texto)} />}
          </Movimento>
        ))}
      </Grupo>

      <Grupo titulo="Orçamentos aprovados com comprovante, sem baixa" qtd={enviados.length}>
        {enviados.map((c) => (
          <Linha key={c.id} href={`/master/orcamentos/${c.orcamento_id}`} titulo={nomeConta(daConta.get(c.orcamento_id))} sub={daConta.get(c.orcamento_id).clientes?.nome_empresa}
            quem={c.movimento ? <span className="font-semibold text-verde">Achei no Asaas, entrou em {fmtDate(c.movimento.data)}</span> : estado.ultima_em ? 'Não apareceu no Asaas' : 'Falta buscar o extrato'}
            info={`Pago em ${fmtDate(c.data_pagamento)}`} valor={fmtBRL(c.valor)}
            acoes={<a href={c.url} target="_blank" rel="noreferrer" className="btn btn-secundario !px-3 !py-1.5">Ver</a>} />
        ))}
      </Grupo>

      {estado.ultima_em && !pendentes.length && <Vazio>Tudo conciliado. Nada esperando por você.</Vazio>}
      {!estado.ultima_em && <Vazio>Clique em Conferir agora para buscar o extrato pela primeira vez. Nenhuma baixa é feita nessa primeira busca sem você confirmar.</Vazio>}

      <Grupo titulo="Cartão aprovado, dinheiro ainda a cair" qtd={aCair.length} total={soma(aCair)}>
        {aCair.map((c) => <Linha key={c.id} titulo={nomeConta(c.lancamentos)} quem={c.lancamentos?.clientes?.nome_empresa || ''} info={c.pago_em ? `Aprovado em ${fmtDate(c.pago_em)}` : ''} valor={fmtBRL(c.valor)} acoes={null} />)}
      </Grupo>
      <Grupo titulo="Conciliados nos últimos 30 dias" qtd={conciliados.length} total={soma(conciliados)}>
        {conciliados.map((m) => <Movimento key={m.id} m={m} />)}
      </Grupo>
      {outros.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-marinho/75 mb-3">Tarifas, transferências e outros, {outros.length}</summary>
          <Grupo titulo="Fora das obras" qtd={outros.length} total={soma(outros)}>{outros.map((m) => <Movimento key={m.id} m={m} />)}</Grupo>
        </details>
      )}
    </div>
  );
}

const nomeConta = (c) => c?.descricao || 'Conta não encontrada';

function Movimento({ m, motivo, sugestao, acoes = null, children }) {
  return (
    <Linha titulo={m.lancamentos ? nomeConta(m.lancamentos) : m.descricao || 'Movimento sem descrição'} sub={m.lancamentos ? m.descricao : null}
      quem={motivo ? <span className="text-marinho">{sugestao ? <><b className="font-semibold">Parece ser {nomeConta(sugestao.conta)}</b><span className="block text-xs">{sugestao.motivos.join(', ')}</span></> : m.motivo}</span> : <><span className="block">{m.lancamentos?.clientes?.nome_empresa || ''}</span>{m.situacao === 'conciliado' && <span className="block text-xs">{m.resolvido_por === 'Conciliação automática' ? 'Automático' : `Por ${m.resolvido_por}`}{m.somou ? ', baixa feita aqui' : ', já estava baixado'}</span>}</>}
      info={fmtDate(m.data)} valor={<span className={Number(m.valor) < 0 ? 'text-marinho/75' : ''}>{fmtBRL(m.valor)}</span>} acoes={acoes}>
      {children}
    </Linha>
  );
}

// A escolha do dono quando o sistema tem dúvida. O valor vem sempre do extrato, nunca da tela.
function Resolver({ m, contas, sugestoes, ocupado, enviar }) {
  const v = Number(m.valor);
  const [conta, setConta] = useState(m.lancamento_id || sugestoes[0]?.conta.id || '');
  const c = contas.find((x) => x.id === conta);
  const cabe = c && falta(c) >= v - 0.009;
  const jaPago = c && Number(c.valor_pago || 0) >= v - 0.009;
  if (v < 0) {
    return (
      <div className="pb-5 text-sm text-marinho max-w-2xl space-y-3">
        <p>O dinheiro saiu do Asaas de volta para o cliente. Se a conta continua marcada como paga, reabra ela em Receber e pagar. Depois marque aqui como resolvido.</p>
        <button type="button" className="btn btn-secundario" disabled={ocupado} onClick={() => enviar({ acao: 'ignorar' }, 'Marcado como resolvido.')}>Já resolvi</button>
      </div>
    );
  }
  return (
    <div className="pb-5 text-sm text-marinho max-w-2xl space-y-3">
      {sugestoes.length > 1 && (
        <fieldset className="space-y-1.5"><legend className="mb-1">Mais de um orçamento aprovado combina com este valor:</legend>
          {sugestoes.map((s) => <label key={s.conta.id} className="flex items-start gap-2"><input type="radio" name={`s${m.id}`} className="mt-1" checked={conta === s.conta.id} onChange={() => setConta(s.conta.id)} /><span>{nomeConta(s.conta)}<span className="block text-xs text-marinho/75">{s.motivos.join(', ')}</span></span></label>)}
        </fieldset>
      )}
      <label className="block">De qual conta é este pagamento?
        <select className="mt-1 w-full border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho" value={conta} onChange={(e) => setConta(e.target.value)}>
          <option value="">Escolha</option>
          {contas.map((x) => <option key={x.id} value={x.id}>{x.descricao}{x.clientes?.nome_empresa ? `, ${x.clientes.nome_empresa}` : ''} ({falta(x) > 0 ? `falta ${fmtBRL(falta(x))}` : 'quitada'})</option>)}
        </select>
      </label>
      {c && !cabe && !jaPago && <p className="text-erro">O pagamento é maior do que falta nesta conta ({fmtBRL(falta(c))}). Se foi pago a mais, devolva a diferença pelo Asaas e registre o valor certo em Receber e pagar.</p>}
      <div className="flex flex-wrap gap-2">
        {cabe && <button type="button" className="btn btn-primario" disabled={ocupado} onClick={() => enviar({ acao: 'ligar', lancamento_id: conta, somar: true }, 'Baixa feita.')}>Dar baixa de {fmtBRL(v)}</button>}
        {jaPago && <button type="button" className="btn btn-secundario" disabled={ocupado} onClick={() => enviar({ acao: 'ligar', lancamento_id: conta, somar: false }, 'Ligado à conta, sem somar de novo.')}>É o pagamento que já registrei</button>}
        <button type="button" className="btn btn-secundario" disabled={ocupado} onClick={() => enviar({ acao: 'ignorar' }, 'Marcado como fora das obras.')}>Não é de obra</button>
      </div>
    </div>
  );
}
