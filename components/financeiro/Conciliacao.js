'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtBRL, fmtDate, fmtDataHoraSP } from '@/lib/format';
import { candidatos, varredura } from '@/lib/conciliacao';
import { Check, Clock, Equal, CircleQuestionMark, X } from 'lucide-react';

const AVISO = { ligado: 'Ligado', parado: 'Parado pelo Asaas depois de falhas', desligado: 'Desligado' };
const falta = (c) => Math.max(0, Number(c.valor) - Number(c.valor_pago || 0));
const soma = (ls) => ls.reduce((a, m) => a + Number(m.valor), 0);

// Por onde o dinheiro entrou. O boleto do TikPag só nasce quando o cliente clica em parcelar, então boleto dele pago é TikPag com certeza.
const meioDe = (m) => (m.cobrancas?.tipo_cobranca === 'TIKPAG' ? 'TikPag' : m.pix_id || /pix/i.test(m.tipo) ? 'Pix' : 'Outros');

export default function Conciliacao({ estado, pendentes: todosPendentes, recentes: todosRecentes, contas, aCair, tikpag, comprovantes }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState('');
  const [msg, setMsg] = useState(null); // { texto, erro }
  const [aberto, setAberto] = useState(null);
  const [todos, setTodos] = useState(false);
  const [meio, setMeio] = useState(null);
  const doMeio = (m) => !meio || meioDe(m) === meio;
  const pendentes = todosPendentes.filter(doMeio), recentes = todosRecentes.filter(doMeio);
  const entradas = [...todosPendentes, ...todosRecentes.filter((m) => m.situacao === 'conciliado')].filter((m) => Number(m.valor) > 0);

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
  const entradasPend = todosPendentes.filter((m) => Number(m.valor) > 0);
  const semConta = (m) => Number(m.valor) > 0 && !m.lancamento_id;
  const sugestoes = new Map(conferir.filter(semConta).map((m) => [m.id, candidatos(m, contas, comprovantes)]));
  const daConta = new Map(contas.filter((c) => c.orcamento_id && c.status !== 'pago').map((c) => [c.orcamento_id, c]));
  const enviados = varredura(comprovantes.filter((c) => daConta.has(c.orcamento_id)), entradasPend);
  const avisoRuim = estado.ultima_em && estado.aviso !== 'ligado';

  const sincronizar = () => enviar('sinc', { acao: 'sincronizar' }, (j) => (j.novos ? `${j.novos} movimento(s) novo(s): ${j.baixas} com baixa automática, ${j.conferir} para você ver.` : 'Tudo já estava conferido. Nada novo no extrato.'));

  const partes = [['Já ligado a uma conta', soma(conciliados), 'var(--g-entra)'], ['Pronto para dar baixa', soma(confirmar), 'var(--g-entra2)'], ['Precisa de você', soma(conferir.filter((m) => Number(m.valor) > 0)), '#D99A1C']];
  const entrou = partes.reduce((a, x) => a + x[1], 0);
  const comPix = new Set(entradasPend.map((m) => m.lancamentos?.orcamento_id)); // já aparecem ligados ao Pix, nos quadros de cima
  const semDinheiro = enviados.filter((c) => !c.movimento && !comPix.has(c.orcamento_id));
  const compDe = (conta) => comprovantes.find((c) => conta?.orcamento_id && c.orcamento_id === conta.orcamento_id);
  const dias = [...new Set([...conciliados, ...outros].map((m) => m.data))].sort().reverse();

  return (
    <div className="space-y-5 text-sm text-marinho">
      <section className="painel p-5 sm:p-6" aria-label="Resumo da conciliação">
        <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
          <div><p className="text-marinho/75">Entrou no Asaas em 30 dias</p><p className="text-3xl font-semibold tabular-nums whitespace-nowrap">{fmtBRL(entrou)}</p></div>
          <div><p className="text-xs text-marinho/75">Saldo no Asaas</p><p className="text-lg font-semibold tabular-nums whitespace-nowrap">{estado.saldo != null ? fmtBRL(estado.saldo) : 'Falta buscar'}</p></div>
          <div className="text-xs text-marinho/75 leading-relaxed">{estado.ultima_em ? <>Conferido em {fmtDataHoraSP(estado.ultima_em)}<br />Repete sozinho a cada 3 horas</> : 'Nunca conferido'}<br />Aviso na hora do pagamento: <b className={`font-semibold ${avisoRuim ? 'text-erro' : 'text-marinho'}`}>{AVISO[estado.aviso] || 'ainda não verificado'}</b></div>
          <div className="flex flex-wrap gap-3 sm:ml-auto">
            {avisoRuim && <button type="button" className="btn btn-secundario" disabled={!!ocupado} onClick={() => enviar('aviso', {}, () => 'Aviso religado. Clique em Conferir agora para atualizar esta tela.', '/api/asaas/webhook')}>{ocupado === 'aviso' ? 'Ligando…' : 'Religar o aviso'}</button>}
            <button type="button" className="btn btn-primario" disabled={!!ocupado} onClick={sincronizar}>{ocupado === 'sinc' ? 'Conferindo…' : 'Conferir agora'}</button>
          </div>
        </div>
        <div role="group" aria-label="Por onde entrou" className="flex flex-wrap gap-2 mt-6">
          {[null, 'Pix', 'TikPag', 'Outros'].map((k) => { const ls = entradas.filter((m) => !k || meioDe(m) === k); return (k === 'Outros' && !ls.length) ? null : <button key={k || 'tudo'} type="button" aria-pressed={meio === k} onClick={() => setMeio(k)} className={`rounded-lg border px-3.5 py-2 text-left ${meio === k ? 'bg-marinho text-white border-marinho' : 'border-linha hover:border-marinho/50'}`}><span className="block text-xs">{k === 'Pix' ? 'Pix à vista' : k === 'TikPag' ? 'TikPag, cartão' : k || 'Tudo'}</span><b className="font-semibold tabular-nums">{fmtBRL(soma(ls))}</b></button>; })}
        </div>
        {entrou > 0 && <>
          <div aria-hidden="true" className="flex gap-[3px] h-4 mt-5">{partes.filter((x) => x[1] > 0).map(([n, v, c]) => <div key={n} className="rounded-[5px] min-w-[6px]" style={{ flex: `${v} 0 0`, background: c }} />)}</div>
          <ul className="flex flex-wrap gap-x-8 gap-y-2 mt-3 text-xs">{partes.map(([n, v, c]) => <li key={n} className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: c }} /><b className="font-semibold tabular-nums">{fmtBRL(v)}</b><span className="text-marinho/75">{n}</span></li>)}</ul>
        </>}
        {msg && <p role={msg.erro ? 'alert' : 'status'} className={`mt-4 font-semibold ${msg.erro ? 'text-erro' : 'text-verde'}`}>{msg.texto}</p>}
        {estado.erro && <p className="mt-4 font-semibold text-erro">A última busca falhou: {estado.erro}</p>}
      </section>

      {confirmar.length > 0 && <Quadro titulo="Pronto para dar baixa" qtd={confirmar.length}
        acao={<button type="button" className="btn btn-primario" disabled={!!ocupado} onClick={() => window.confirm(`Dar baixa em ${confirmar.length} recebimento(s), total de ${fmtBRL(soma(confirmar))}?`) && enviar('conf', { acao: 'confirmar' }, (j) => `${j.baixas} baixa(s) feita(s).${j.falhas ? ` ${j.falhas} foram para conferência.` : ''}`)}>{ocupado === 'conf' ? 'Dando baixa…' : confirmar.length === 1 ? `Dar baixa de ${fmtBRL(soma(confirmar))}` : `Dar baixa nos ${confirmar.length}, ${fmtBRL(soma(confirmar))}`}</button>}>
        {confirmar.map((m) => <Par key={m.id} m={m} conta={m.lancamentos} certo comp={compDe(m.lancamentos)} />)}
      </Quadro>}

      {conferir.length > 0 && <Quadro titulo="Precisa de você" qtd={conferir.length}>
        {conferir.map((m) => {
          const s = sugestoes.get(m.id)?.[0];
          return (
            <Par key={m.id} m={m} conta={m.lancamentos || s?.conta} comp={compDe(m.lancamentos || s?.conta)} motivo={s ? `Parece ser esta conta: ${s.motivos.join(', ')}.` : m.motivo}
              acoes={<button type="button" aria-expanded={aberto === m.id} className="btn btn-secundario" onClick={() => setAberto(aberto === m.id ? null : m.id)}>{aberto === m.id ? 'Fechar' : 'Resolver'}</button>}>
              {aberto === m.id && <Resolver m={m} contas={contas} sugestoes={sugestoes.get(m.id) || []} ocupado={ocupado === m.id} enviar={(corpo, texto) => enviar(m.id, { id: m.id, ...corpo }, () => texto)} />}
            </Par>
          );
        })}
      </Quadro>}

      {!estado.ultima_em && <p className="painel py-12 px-5 text-center text-marinho/75">Clique em Conferir agora para buscar o extrato pela primeira vez. Nenhuma baixa é feita nessa primeira busca sem você confirmar.</p>}
      {estado.ultima_em && !todosPendentes.length && <p className="painel py-10 px-5 text-center"><b className="block text-base font-semibold text-verde">Tudo ligado</b><span className="text-marinho/75">Todo o dinheiro que entrou no Asaas tem uma conta no sistema.</span></p>}

      {tikpag.length > 0 && (!meio || meio === 'TikPag') && <Quadro titulo="Cliente abriu o TikPag" qtd={tikpag.length} total={soma(tikpag)} nota="Se o cartão foi aprovado, o TikPag paga o boleto em até 48 horas úteis e a baixa é automática. Passou disso, o cliente deve ter desistido: cobre de novo.">
        {tikpag.map((c) => <Encaixe key={c.id} estado="caminho" esquerda={<Lado vazio>Boleto ainda não pago</Lado>} direita={<Lado href={c.lancamentos?.orcamento_id && `/master/orcamentos/${c.lancamentos.orcamento_id}`} titulo={nomeConta(c.lancamentos)} sub={[c.lancamentos?.clientes?.nome_empresa, `aberto em ${fmtDataHoraSP(c.atualizado_em)}`].filter(Boolean).join(', ')} valor={fmtBRL(c.valor)} />} />)}
      </Quadro>}

      {semDinheiro.length > 0 && !meio && <Quadro titulo="Comprovante enviado, dinheiro não encontrado no Asaas" qtd={semDinheiro.length} total={soma(semDinheiro)} nota="Pode ter entrado pela InfinitePay ou por outro banco. Abra o comprovante e confira lá.">
        {semDinheiro.slice(0, todos ? undefined : 5).map((c) => { const conta = daConta.get(c.orcamento_id); return (
          <Encaixe key={c.id} estado="nao" acoes={<a href={c.url} target="_blank" rel="noreferrer" className="btn btn-secundario">Ver comprovante</a>}
            esquerda={<Lado vazio>{estado.ultima_em ? 'Não apareceu no extrato' : 'Falta buscar o extrato'}</Lado>}
            direita={<Lado href={`/master/orcamentos/${c.orcamento_id}`} titulo={nomeConta(conta)} sub={[conta.clientes?.nome_empresa, `cliente diz que pagou em ${fmtDate(c.data_pagamento)}`].filter(Boolean).join(', ')} valor={fmtBRL(c.valor)} nota={`falta ${fmtBRL(falta(conta))}`} />} />
        ); })}
        {semDinheiro.length > 5 && <li className="border-t border-linha"><button type="button" aria-expanded={todos} onClick={() => setTodos(!todos)} className="w-full py-3.5 font-semibold hover:bg-marinho/5">{todos ? 'Mostrar menos' : `Ver os outros ${semDinheiro.length - 5}`}</button></li>}
      </Quadro>}

      {aCair.length > 0 && <Quadro titulo="Cartão aprovado, dinheiro a caminho" qtd={aCair.length}>
        {aCair.map((c) => <Encaixe key={c.id} estado="caminho" esquerda={<Lado vazio>Ainda não caiu no Asaas</Lado>} direita={<Lado titulo={nomeConta(c.lancamentos)} sub={[c.lancamentos?.clientes?.nome_empresa, c.pago_em && `aprovado em ${fmtDate(c.pago_em)}`].filter(Boolean).join(', ')} valor={fmtBRL(c.valor)} />} />)}
      </Quadro>}

      {dias.length > 0 && <section aria-label="Já resolvido">
        <h2 className="text-base font-semibold mt-8 mb-3">Já resolvido, por dia</h2>
        <div className="painel overflow-hidden">
          {dias.map((d) => (
            <div key={d} className="grid sm:grid-cols-[110px_minmax(0,1fr)] border-b border-linha last:border-0">
              <p className="px-5 pt-3.5 sm:pb-3.5 font-semibold tabular-nums">{fmtDate(d)}</p>
              <ul>{[...conciliados, ...outros].filter((m) => m.data === d).map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-5 py-3.5">
                  <span className="flex-1 min-w-[200px]"><b className="font-medium">{m.lancamentos ? nomeConta(m.lancamentos) : m.descricao || 'Movimento sem descrição'}</b><span className="block text-xs text-marinho/75">{m.situacao === 'neutro' ? 'Não é de obra' : [m.lancamentos?.clientes?.nome_empresa, { Pix: 'Pix', TikPag: 'TikPag' }[meioDe(m)], m.resolvido_por === 'Conciliação automática' ? 'baixa automática' : `${m.somou ? 'baixa' : 'conferido'} por ${m.resolvido_por}`].filter(Boolean).join(', ')}</span></span>
                  <b className={`font-semibold tabular-nums whitespace-nowrap ${m.situacao === 'neutro' ? 'text-marinho/75' : 'text-verde'}`}>{fmtBRL(m.valor)}</b>
                </li>))}</ul>
            </div>
          ))}
        </div>
      </section>}
      <p className="text-xs text-marinho/75">Só aparece aqui o que passou pela conta do Asaas. Pagamentos pela InfinitePay e depósitos em outro banco continuam com a conferência deles.</p>
    </div>
  );
}

// "Orçamento ORC-0195 — Rua X, 336" vira "Rua X, 336, ORC-0195": o endereço é o que o dono reconhece primeiro.
const nomeConta = (c) => String(c?.descricao || 'Conta não encontrada').replace(/^Orçamento\s+(\S+)\s+[—–]\s+(.+)$/, '$2, $1');

function Quadro({ titulo, qtd, total, nota, acao, children }) {
  return (
    <section className="painel overflow-hidden" aria-label={titulo}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 sm:px-6 py-4">
        <div className="flex-1 min-w-[220px]"><h2 className="text-base font-semibold">{titulo} <span className="font-normal text-marinho/75">{qtd}</span></h2>{nota && <p className="text-xs text-marinho/75">{nota}</p>}</div>{total > 0 && <b className="text-base font-semibold tabular-nums">{fmtBRL(total)}</b>}{acao}
      </div>
      <div aria-hidden="true" className="hidden lg:grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1.25fr)_170px] px-6 pb-2 text-xs text-marinho/75"><span>No Asaas</span><span /><span>No sistema</span><span /></div>
      <ul>{children}</ul>
    </section>
  );
}

// Uma ponta do par: o dinheiro ou a conta. vazio = o espaço de quem está faltando.
function Lado({ href, titulo, sub, valor, nota, vazio, children }) {
  if (vazio) return <div className="h-full min-h-[64px] grid place-items-center rounded-xl border border-dashed border-linha-forte px-4 py-3 text-marinho/75">{children}</div>;
  return (
    <div className="h-full flex items-start justify-between gap-4 rounded-xl border border-linha px-4 py-3">
      <span className="min-w-0">{href ? <a href={href} className="font-semibold break-words hover:underline">{titulo}</a> : <b className="font-semibold break-words">{titulo}</b>}{sub && <span className="block text-xs text-marinho/75 break-words">{sub}</span>}</span>
      <span className="text-right whitespace-nowrap"><b className="text-base font-semibold tabular-nums">{valor}</b>{nota && <span className="block text-xs text-marinho/75 tabular-nums">{nota}</span>}</span>
    </div>
  );
}

const SINAL = { certo: [Equal, 'var(--g-entra)', 'solid', 'Combina'], duvida: [CircleQuestionMark, '#B7791F', 'dashed', 'Em dúvida'], nao: [X, 'var(--c-cinza)', 'dashed', 'Sem par'], caminho: [Clock, 'var(--c-azul)', 'dashed', 'A caminho'] };
function Encaixe({ estado, esquerda, direita, acoes, children }) {
  const [Icone, cor, traco, rotulo] = SINAL[estado];
  return (
    <li className="border-t border-linha px-5 sm:px-6 py-4">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_64px_minmax(0,1.25fr)_170px] items-center">
        {esquerda}
        <span role="img" aria-label={rotulo} className="flex flex-col lg:flex-row items-center h-12 lg:h-auto lg:w-full">
          <span className="flex-1 border-l-2 lg:border-l-0 lg:border-t-2" style={{ borderColor: cor, borderStyle: traco }} />
          <span className="w-7 h-7 rounded-full grid place-items-center text-white shrink-0" style={{ background: cor }}><Icone size={16} strokeWidth={2.6} aria-hidden="true" /></span>
          <span className="flex-1 border-l-2 lg:border-l-0 lg:border-t-2" style={{ borderColor: cor, borderStyle: traco }} />
        </span>
        {direita}
        <span className="flex lg:justify-end mt-3 lg:mt-0">{acoes}</span>
      </div>
      {children}
    </li>
  );
}

// O pagamento do extrato encaixado na conta, com o que bateu e o que não bateu.
function Par({ m, conta, certo, comp, motivo, acoes, children }) {
  const v = Number(m.valor), f = conta && falta(conta), igual = (a, b) => Math.abs(a - b) < 0.01;
  const provas = !conta || v < 0 ? [] : [
    (m.cobranca_id || m.pix_id) && [true, 'É a cobrança deste orçamento'],
    igual(v, f) ? [true, 'Valor igual ao que falta'] : v < f ? [igual(v, Number(conta.valor) / 2), igual(v, Number(conta.valor) / 2) ? 'É a metade combinada' : `Ainda ficam faltando ${fmtBRL(f - v)}`] : [false, f > 0 ? `Passa ${fmtBRL(v - f)} do que falta` : 'A conta já está quitada'],
    comp && (igual(Number(comp.valor), v) ? [true, 'Comprovante do cliente confere'] : [false, `O comprovante do cliente diz ${fmtBRL(comp.valor)}`]),
  ].filter(Boolean);
  return (
    <Encaixe estado={certo ? 'certo' : conta ? 'duvida' : 'nao'} acoes={acoes}
      esquerda={<Lado titulo={v < 0 ? 'Dinheiro devolvido' : String(m.descricao || '').match(/fatura nr\. \d+/)?.[0].replace('fatura nr.', 'Fatura') || m.descricao || 'Movimento sem descrição'} sub={`${{ Pix: 'Pix, ', TikPag: 'TikPag, ' }[meioDe(m)] || ''}${fmtDate(m.data)}`} valor={fmtBRL(v)} />}
      direita={conta ? <Lado href={conta.orcamento_id && `/master/orcamentos/${conta.orcamento_id}`} titulo={nomeConta(conta)} sub={conta.clientes?.nome_empresa} valor={fmtBRL(conta.valor)} nota={f > 0 ? `falta ${fmtBRL(f)}` : 'quitada'} /> : <Lado vazio>Nenhuma conta combina</Lado>}>
      {(provas.length > 0 || motivo) && <ul className="flex flex-wrap gap-x-5 gap-y-1.5 mt-3 text-xs">
        {motivo && !provas.some(([ok]) => !ok) && <li className="text-marinho">{motivo}</li>}
        {provas.map(([ok, txt]) => <li key={txt} className={`flex items-center gap-1.5 ${ok ? 'text-verde' : 'text-amber-700'}`}>{ok ? <Check size={14} strokeWidth={2.6} aria-hidden="true" /> : <CircleQuestionMark size={14} aria-hidden="true" />}{txt}</li>)}
      </ul>}
      {children && <div className="mt-4">{children}</div>}
    </Encaixe>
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
