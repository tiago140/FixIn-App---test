'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtBRL, fmtDataHora, calcularTotalItens, calcularTotalComMargem, STATUS_LABEL } from '@/lib/format';
import { soMudancas, mesmosItens } from '@/lib/mudancas';
import EditorItensOrcamento from '@/components/EditorItensOrcamento';
import AlertaItensEspeciais from '@/components/AlertaItensEspeciais';
import BotoesPdfOrcamento from '@/components/BotoesPdfOrcamento';
import ConfirmarNumero, { numeroConfere } from '@/components/ConfirmarNumero';
import { Upload, Save, FileDown, Mail, FileText, Lock, Loader2 } from 'lucide-react';

// Os campos desta tela, no mesmo formato para comparar o que estava salvo com o que está na tela.
const daTela = (o) => ({
  status: o.status, seguro_fianca: !!o.seguro_fianca, margem_percentual: Number(o.margem_percentual) || 0, garantia: o.garantia || null, observacoes: (o.observacoes || '').trim() || null, prestador_id: o.prestador_id || null,
  valor_combinado_prestador: Number(o.valor_combinado_prestador) || 0, valor_entrada_prestador: Number(o.valor_entrada_prestador) || 0, pagamento_prestador_status: o.pagamento_prestador_status || 'aguardando', atrasado: !!o.atrasado,
});

export default function GestaoOrcamentoForm({ orcamento, itensIniciais, prestadores, clientes, emailsDestino = [], dono = false }) {
  const veMargem = true; // a margem é sempre visível para a equipe e o dono
  const router = useRouter();
  const [status, setStatus] = useState(orcamento.status);
  // O que está salvo, para mandar só o que a pessoa mudou nesta tela.
  const [salvo, setSalvo] = useState(() => daTela(orcamento));
  const [itensSalvos, setItensSalvos] = useState(itensIniciais);
  // o cliente aprovou ou a etapa andou sozinha: a tela acompanha
  useEffect(() => { setStatus(orcamento.status); setSalvo((s) => ({ ...s, status: orcamento.status })); }, [orcamento.status]);
  const [enviandoVistoria, setEnviandoVistoria] = useState(false);
  const [avisoVistoria, setAvisoVistoria] = useState('');
  const [pdfUrlAtual, setPdfUrlAtual] = useState(orcamento.pdf_url || null);
  const [seguroFianca, setSeguroFianca] = useState(!!orcamento.seguro_fianca);
  const [pdf2Url, setPdf2Url] = useState(orcamento.pdf2_url || null);
  const [gerando2, setGerando2] = useState(false);
  const [msg2, setMsg2] = useState('');
  async function gerarOrcamento2() {
    setGerando2(true); setMsg2('');
    try {
      const r = await fetch(`/api/orcamentos/${orcamento.id}/pdf2`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.pdf_url) throw new Error(d.error || 'não foi possível gerar o Orçamento 2');
      setPdf2Url(d.pdf_url);
      setMsg2(d.ia ? 'Orçamento 2 gerado, com os textos reescritos.' : 'Orçamento 2 gerado (a IA não respondeu, então os textos ficaram como no original).');
    } catch (e) { setMsg2('Erro: ' + e.message); }
    setGerando2(false);
  }
  const [clienteId, setClienteId] = useState(orcamento.cliente_id);
  const [confirmandoCliente, setConfirmandoCliente] = useState(null);
  const [margem, setMargem] = useState(orcamento.margem_percentual);
  const [margemOutro, setMargemOutro] = useState(false);
  const [pagoEditado, setPagoEditado] = useState(null); // { valor, antes } só quando alguém mexe no campo: salvar outra coisa não reescreve pagamento
  const [garantia, setGarantia] = useState(orcamento.garantia || '');
  const [observacoes, setObservacoes] = useState(orcamento.observacoes || '');
  const [prestadorId, setPrestadorId] = useState(orcamento.prestador_id || '');
  const [valorCombinado, setValorCombinado] = useState(orcamento.valor_combinado_prestador || 0);
  const [valorEntrada, setValorEntrada] = useState(orcamento.valor_entrada_prestador || 0);
  const [statusPagamentoPrestador, setStatusPagamentoPrestador] = useState(orcamento.pagamento_prestador_status || 'aguardando');
  const [atrasado, setAtrasado] = useState(!!orcamento.atrasado);
  const [itens, setItens] = useState(itensIniciais.map((it) => ({ ...it })));
  const [salvando, setSalvando] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [gerandoPdfPrestador, setGerandoPdfPrestador] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [mudanca, setMudanca] = useState(null); // { totalAntes, numero, motivo } quando o servidor pede confirmação da mudança de total

  const totalBase = calcularTotalItens(itens);
  const totalFinal = calcularTotalComMargem(itens, margem, orcamento.acrescimo);
  const mostrarPagamentoPrestador = prestadorId && ['aprovado', 'em_execucao', 'finalizado'].includes(status);

  async function salvar(opcoes = {}) {
    setErro('');
    setAviso('');
    setSalvando(true);
    const tela = daTela({
      status, seguro_fianca: seguroFianca, margem_percentual: margem, garantia, observacoes, prestador_id: prestadorId,
      valor_combinado_prestador: valorCombinado, valor_entrada_prestador: valorEntrada, pagamento_prestador_status: statusPagamentoPrestador, atrasado,
    });
    const itensTela = itens.map(({ id, ...resto }, ordem) => ({ ...resto, ordem }));
    const res = await fetch(`/api/orcamentos/${orcamento.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status_antes: orcamento.status,
        ...soMudancas(salvo, tela),
        ...(pagoEditado ? { valor_pago: Number(pagoEditado.valor) || 0, valor_pago_antes: pagoEditado.antes } : {}),
        ...(mesmosItens(itensSalvos, itensTela) ? {} : { itens: itensTela }),
        ...(opcoes.confirmado ? { confirmacao: mudanca.numero, motivo: mudanca.motivo } : {}),
      }),
    });
    setSalvando(false);
    const data = await res.json().catch(() => ({}));
    if (data.exige_confirmacao) {
      setMudanca({ numero: '', motivo: '', ...mudanca, totalAntes: data.total_antes });
      return false;
    }
    if (!res.ok) {
      setErro(data.error || 'Erro ao salvar');
      return false;
    }
    setPagoEditado(null);
    setMudanca(null);
    setSalvo(tela);
    setItensSalvos(itensTela);
    if (data.aviso) window.alert(data.aviso);
    if (!opcoes.silencioso) setAviso('Salvo.');
    router.refresh();
    return true;
  }

  // GERAR PDF: só salva o que está na tela e gera o arquivo. Não manda e-mail e não muda a etapa.
  async function gerarSoPdf() {
    setErro('');
    setAviso('');
    const salvou = await salvar({ silencioso: true });
    if (!salvou) return;
    setGerandoPdf(true);
    const res = await fetch(`/api/orcamentos/${orcamento.id}/pdf?enviar=0`, { method: 'POST' });
    setGerandoPdf(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErro(data.error || 'Erro ao gerar PDF');
      return;
    }
    if (data.status_novo) setStatus(data.status_novo);
    if (data.pdf_url) setPdfUrlAtual(data.pdf_url);
    // baixa o arquivo já com o nome padrão: "Imobiliária - Endereço completo - ORC-0000.pdf"
    const nome = data.nome_arquivo || `${orcamento.numero}.pdf`;
    const a = document.createElement('a');
    a.href = `/api/orcamentos/${orcamento.id}/pdf/${encodeURIComponent(nome)}`;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setAviso(`PDF gerado${veMargem ? ` com margem de ${Number(margem) || 0}%` : ''} e baixado como "${nome}". Nenhum e-mail foi enviado.${data.status_novo ? ' O orçamento passou para "Enviado" e já aparece para a imobiliária aprovar.' : ''}`);
    router.refresh();
  }

  // ENVIAR POR E-MAIL: passo separado, só quando a pessoa clica. Salva o que está na tela, refaz o PDF com os dados
  // atuais (para nunca ir desatualizado), envia o e-mail com o PDF anexo e passa o orçamento para "Enviado".
  async function gerarPdf() {
    setErro('');
    setAviso('');
    if (emailsDestino.length > 0 && !window.confirm(`Enviar o orçamento ${orcamento.numero} por e-mail para:\n\n${emailsDestino.join('\n')}\n\nO orçamento passará para "Enviado".`)) return;
    const salvou = await salvar({ silencioso: true });
    if (!salvou) return;
    setEnviandoEmail(true);
    const res = await fetch(`/api/orcamentos/${orcamento.id}/pdf`, { method: 'POST' });
    setEnviandoEmail(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErro(data.error || 'Erro ao gerar PDF');
      return;
    }
    if (data.status_novo) setStatus(data.status_novo);
    if (data.pdf_url) setPdfUrlAtual(data.pdf_url);
    const quem = (data.email?.para || []).join(', ');
    if (data.email?.enviado) {
      setAviso(`PDF gerado e e-mail enviado para ${quem}.${data.status_novo ? ' O orçamento passou para "Enviado" (Kanban e Controle já refletem).' : ''}`);
    } else {
      setErro(`PDF gerado${data.status_novo ? ' e orçamento marcado como "Enviado" (já aparece, com valor e PDF, no painel da imobiliária)' : ''}, mas o e-mail NÃO foi enviado: ${data.email?.motivo || 'motivo desconhecido'}`);
    }
    router.refresh();
  }

  // Ordem de serviço interna — só o custo base, sem a margem. Abre numa aba nova, sem salvar link público.
  async function gerarPdfPrestador() {
    setGerandoPdfPrestador(true);
    setErro('');
    const res = await fetch(`/api/orcamentos/${orcamento.id}/pdf-prestador`, { method: 'POST' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setErro(data.error || 'Erro ao gerar a ordem de serviço');
      setGerandoPdfPrestador(false);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setGerandoPdfPrestador(false);
  }

  async function subirVistoria(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEnviandoVistoria(true); setAvisoVistoria(''); setErro('');
    try {
      const fd = new FormData();
      fd.append('arquivo', file);
      const res = await fetch('/api/vistoria/parse', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.error || 'Erro ao ler o PDF da vistoria'); return; }
      const novos = (data.itens || []).map((it, i) => ({ ...it, id: `novo-vist-${Date.now()}-${i}` }));
      setItens((lista) => [...lista, ...novos]);
      setAvisoVistoria((data.resumo || `${novos.length} item(ns) extraído(s) da vistoria.`) + (novos.length > 0 ? ' Os itens foram adicionados à lista abaixo, sem preço: use "Gerar valores com IA" ou preencha à mão e clique em Salvar alterações.' : ''));
    } catch (err) {
      setErro('Não foi possível ler a vistoria. Tente de novo.');
    } finally {
      setEnviandoVistoria(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      {erro && <div className="text-sm bg-erro/10 border border-erro text-erro px-3 py-2 rounded">{erro}</div>}
      {aviso && <div className="text-sm bg-sucesso/10 border border-sucesso text-sucesso px-3 py-2 rounded">{aviso}</div>}

      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <div className="font-semibold text-sm">Vistoria de saída</div>
          <div className="text-xs text-marinho/75">Suba o PDF da vistoria: o sistema extrai os ambientes e serviços e adiciona aos itens deste orçamento.</div>
          {avisoVistoria && <div className="text-xs text-sucesso mt-1">{avisoVistoria}</div>}
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer border border-marinho text-marinho rounded-lg px-4 py-2 text-sm font-semibold hover:bg-marinho/5">
          {enviandoVistoria ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {enviandoVistoria ? 'Lendo PDF…' : 'Subir vistoria de saída'}
          <input type="file" accept="application/pdf" onChange={subirVistoria} disabled={enviandoVistoria} className="hidden" />
        </label>
      </div>

      <label className="card p-4 flex items-center gap-2 text-sm font-semibold text-marinho cursor-pointer">
        <input type="checkbox" checked={seguroFianca} onChange={(e) => setSeguroFianca(e.target.checked)} className="w-4 h-4" /> Seguro fiança {orcamento.solicitado_por ? '(marcado pela imobiliária quando "Sim")' : ''}
      </label>
      <EditorItensOrcamento veCusto={veMargem} itens={itens} setItens={setItens} endereco={orcamento.endereco} seguroFianca={seguroFianca} margem={Number(margem) || 0} acrescimo={Number(orcamento.acrescimo) || 0} />

      <div className="card p-5 grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-marinho/75 mb-1">Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho">
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-marinho/75 mb-1">Valor já pago (R$)</label>
          <input disabled={!dono} title={dono ? undefined : 'Só o dono registra pagamento aqui'} type="number" step="0.01" value={pagoEditado ? pagoEditado.valor : orcamento.valor_pago || 0} onChange={(e) => setPagoEditado({ valor: e.target.value, antes: pagoEditado ? pagoEditado.antes : orcamento.valor_pago || 0 })} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
        </div>
        <details className="sm:col-span-2 rounded-lg border border-linha bg-papel/60 px-4 py-3 group">
          <summary className="cursor-pointer text-sm font-semibold text-marinho/75 select-none">Mais opções <span className="font-normal text-marinho/75">(imobiliária, aprovação, garantia, atraso)</span></summary>
          <div className="grid sm:grid-cols-2 gap-4 mt-4">
        {clientes && (
          <div className="sm:col-span-2">
            <label className="block text-xs text-marinho/75 mb-1">Imobiliária</label>
            <select
              value={clienteId}
              onChange={(e) => setConfirmandoCliente(e.target.value)}
              className="w-full border border-linha rounded px-3 py-2 bg-papel"
            >
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>{c.nome_empresa}</option>
              ))}
            </select>
            {confirmandoCliente && confirmandoCliente !== clienteId && (
              <div className="mt-2 border border-alerta bg-alerta/10 rounded p-3 text-sm">
                Confirma mudar este orçamento para <b>{clientes.find((c) => c.id === confirmandoCliente)?.nome_empresa}</b>? A imobiliária antiga deixa de ver esse orçamento.
                <div className="flex gap-2 mt-2">
                  <button type="button" onClick={() => setConfirmandoCliente(null)} className="border border-linha rounded px-3 py-1 text-xs">Cancelar</button>
                  <button
                    type="button"
                    onClick={async () => {
                      const novoId = confirmandoCliente;
                      setConfirmandoCliente(null);
                      setClienteId(novoId);
                      await fetch(`/api/orcamentos/${orcamento.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ cliente_id: novoId }),
                      });
                      router.refresh();
                    }}
                    className="btn btn-primario !text-xs !px-3 !py-1.5"
                  >
                    Sim, trocar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        <div className="sm:col-span-2 rounded-lg border border-linha bg-papel px-4 py-3 text-sm">
          <div className="text-xs text-marinho/75 mb-0.5">Aprovação do orçamento</div>
          {['aprovado', 'em_execucao', 'finalizado'].includes(orcamento.status) ? (
            <div><b className="text-sucesso">Aprovado</b>{orcamento.aprovado_em ? ` em ${fmtDataHora(orcamento.aprovado_em)}` : ''} por <b className="text-marinho">{orcamento.aprovado_por_nome || 'nome não registrado (aprovado antes deste campo existir)'}</b></div>
          ) : orcamento.status === 'rejeitado' ? (
            <div><b className="text-erro">Recusado</b> pela imobiliária</div>
          ) : (
            <div className="text-marinho/75">Ainda não aprovado.</div>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-marinho/75 mb-1">Garantia</label>
          <textarea value={garantia} onChange={(e) => setGarantia(e.target.value)} rows={2} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-marinho/75 mb-1">Observações no fim do orçamento <span className="text-marinho/75">(uma linha por item; comece com • para tópico; linha terminada em : vira título)</span></label>
          <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={6} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
        </div>

        <div className="sm:col-span-2">
          <button
            type="button"
            onClick={() => setAtrasado((v) => !v)}
            className={`w-full text-sm px-3 py-2 rounded border ${atrasado ? 'bg-erro text-white border-erro' : 'border-erro text-erro'}`}
          >
            {atrasado ? 'Em atraso — clique para desmarcar' : 'Marcar como em atraso'}
          </button>
        </div>

          </div>
        </details>

        <div className="sm:col-span-2 rounded-xl border border-linha bg-white p-4">
          <h3 className="font-semibold text-sm mb-3">Margem da FixIn (embutida, invisível para a imobiliária)</h3>
          <div className="flex gap-2 flex-wrap items-center">
            {[20, 30, 40].map((m) => (
              <button type="button" key={m} onClick={() => { setMargem(m); setMargemOutro(false); }}
                className={`px-4 py-1.5 rounded-lg text-sm border ${!margemOutro && Number(margem) === m ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho/75'}`}>{m}%</button>
            ))}
            <button type="button" onClick={() => setMargemOutro(true)}
              className={`px-4 py-1.5 rounded-lg text-sm border ${margemOutro || ![20, 30, 40].includes(Number(margem)) ? 'bg-marinho text-white border-marinho' : 'border-linha text-marinho/75'}`}>Outro</button>
            {(margemOutro || ![20, 30, 40].includes(Number(margem))) && (
              <input type="number" value={margem} onChange={(e) => setMargem(e.target.value)} placeholder="%" className="w-20 border border-linha-forte rounded px-2 py-1.5 bg-white text-sm" />
            )}
          </div>
          <div className="mt-4 flex justify-between text-sm text-marinho/75">
            <span>Custo base (MO + MA)</span>
            <span className="font-mono">{fmtBRL(totalBase)}</span>
          </div>
          {Number(orcamento.acrescimo) > 0 && (
            <div className="mt-1 flex justify-between text-sm text-marinho/75">
              <span>Emissão (IA, boleto e nota), já diluída no preço</span>
              <span className="font-mono">{fmtBRL(orcamento.acrescimo)}</span>
            </div>
          )}
        </div>
        <div className="sm:col-span-2 flex justify-between text-lg font-semibold">
          <span>Total do orçamento</span>
          <span className="font-mono">{fmtBRL(totalFinal)}</span>
        </div>

        {mudanca && (
          <div className="sm:col-span-2 space-y-3">
            <ConfirmarNumero numero={orcamento.numero} valor={mudanca.numero} onChange={(numero) => setMudanca({ ...mudanca, numero })}>
              Este orçamento já foi aprovado e a alteração muda o total ao cliente de <b>{fmtBRL(mudanca.totalAntes)}</b> para <b>{fmtBRL(totalFinal)}</b>. Nada foi salvo ainda. Ao confirmar, a imobiliária será avisada por e-mail e a versão anterior ficará guardada. A conta a receber em aberto será ajustada e a cobrança com o valor antigo, cancelada.
            </ConfirmarNumero>
            <label className="block text-xs text-marinho/75">Motivo da alteração (registro interno)
              <textarea autoFocus value={mudanca.motivo} onChange={(e) => setMudanca({ ...mudanca, motivo: e.target.value })} rows={2} maxLength={1000} className="mt-1 w-full border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
            </label>
            <div className="flex gap-2 justify-end">
              <button type="button" disabled={salvando} onClick={() => setMudanca(null)} className="border border-linha text-sm px-3 py-1.5 rounded">Cancelar</button>
              <button type="button" disabled={salvando || !mudanca.motivo.trim() || !numeroConfere(mudanca.numero, orcamento.numero)} onClick={() => salvar({ confirmado: true })} className="bg-erro text-white text-sm font-semibold px-3 py-1.5 rounded disabled:opacity-40">
                {salvando ? 'Salvando…' : 'Confirmar alteração do valor'}
              </button>
            </div>
          </div>
        )}
        <div className="sm:col-span-2"><AlertaItensEspeciais itens={itens} /></div>
        <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button type="button" onClick={salvar} disabled={salvando} className="btn btn-secundario justify-center disabled:opacity-50">
            {salvando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {salvando ? 'Salvando…' : 'Salvar alterações'}
          </button>
          <button type="button" onClick={gerarSoPdf} disabled={gerandoPdf || enviandoEmail || salvando} className="btn btn-primario justify-center disabled:opacity-50">
            {gerandoPdf ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />} {gerandoPdf ? 'Gerando…' : 'Gerar PDF'}
          </button>
          <button type="button" onClick={gerarPdf} disabled={gerandoPdf || enviandoEmail || salvando} className="btn btn-secundario justify-center disabled:opacity-50">
            {enviandoEmail ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} {enviandoEmail ? 'Enviando…' : 'Enviar por e-mail'}
          </button>
        </div>
        {pdfUrlAtual && (
          <div className="sm:col-span-2 -mt-2">
            <BotoesPdfOrcamento pdfUrl={pdfUrlAtual} nomeArquivo={`${orcamento.numero}.pdf`} />
          </div>
        )}
        <details open={seguroFianca || undefined} className="sm:col-span-2 rounded-lg border border-marinho/15 bg-marinho/[0.03] p-4">
          <summary className="cursor-pointer text-sm font-semibold select-none">Orçamento 2 <span className="font-normal text-marinho/75">(segunda empresa)</span></summary>
          <p className="text-xs text-marinho/75 mt-1">Segunda versão do PDF, emitida pela sua outra empresa (Davi Moreira Construtor), com textos reescritos e valores 30% acima do valor final (MO e material, arredondados para cima). Só é gerada quando você clica e não muda a etapa. {seguroFianca ? 'Como é seguro fiança, depois de gerado o segundo orçamento também aparece para a imobiliária baixar e imprimir.' : 'Não vai para a imobiliária.'}</p>
          <button type="button" onClick={gerarOrcamento2} disabled={gerando2 || salvando} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-verde bg-white px-4 py-2.5 text-sm font-semibold text-verde hover:bg-verde/5 disabled:opacity-50">
            {gerando2 ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />} {gerando2 ? 'Gerando…' : pdf2Url ? 'Gerar o Orçamento 2 de novo' : 'Gerar segundo orçamento'}
          </button>
          {msg2 && <div className={`text-sm mt-2 ${msg2.startsWith('Erro') ? 'text-erro' : 'text-marinho/75'}`}>{msg2}</div>}
          {pdf2Url && <BotoesPdfOrcamento key={pdf2Url} pdfUrl={pdf2Url} nomeArquivo={`${orcamento.numero} - Orcamento 2.pdf`} />}
        </details>
        <div className="sm:col-span-2 text-xs text-marinho/75 -mt-2 space-y-0.5">
          <p><b className="text-marinho">Gerar PDF</b> baixa o arquivo e libera para a imobiliária aprovar. <b className="text-marinho">Enviar por e-mail</b> só avisa a imobiliária, com o PDF anexo.</p>
          {emailsDestino.length > 0 ? (
            <p>E-mail vai para: <b className="text-marinho">{emailsDestino.join(', ')}</b></p>
          ) : (
            <p className="text-erro font-semibold">Esta imobiliária não tem nenhum e-mail de usuário ativo cadastrado: não há para quem enviar o aviso.</p>
          )}
        </div>
      </div>

      {/* Uso interno: a imobiliária não vê nada daqui */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-sm">Prestador</h3>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-alerta bg-alerta/10 rounded px-2 py-0.5"><Lock size={11} /> uso interno</span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="block text-xs text-marinho/75 mb-1">Prestador responsável</label>
            <select value={prestadorId} onChange={(e) => setPrestadorId(e.target.value)} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho">
              <option value="">— nenhum —</option>
              {(prestadores || []).map((p) => (
                <option key={p.id} value={p.id}>{p.nome}</option>
              ))}
            </select>
          </div>
          <button type="button" onClick={gerarPdfPrestador} disabled={gerandoPdfPrestador} className="btn btn-secundario justify-center disabled:opacity-50">
            {gerandoPdfPrestador ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />} {gerandoPdfPrestador ? 'Gerando…' : 'Ordem de serviço (sem margem)'}
          </button>
        </div>

        {mostrarPagamentoPrestador && (
          <div className="pt-3 border-t border-linha space-y-3">
            <h4 className="font-semibold text-sm">Pagamento ao prestador — {prestadores?.find((p) => p.id === prestadorId)?.nome}</h4>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-marinho/75 mb-1">Valor combinado (R$)</label>
                <input type="number" value={valorCombinado} onChange={(e) => setValorCombinado(e.target.value)} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
              </div>
              <div>
                <label className="block text-xs text-marinho/75 mb-1">Valor de entrada (R$)</label>
                <input disabled={!dono} type="number" value={valorEntrada} onChange={(e) => setValorEntrada(e.target.value)} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho" />
              </div>
              <div>
                <label className="block text-xs text-marinho/75 mb-1">Status do pagamento</label>
                <select disabled={!dono} value={statusPagamentoPrestador} onChange={(e) => setStatusPagamentoPrestador(e.target.value)} className="w-full border border-linha-forte rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-marinho/30 focus:border-marinho">
                  <option value="aguardando">Aguardando pagamento</option>
                  <option value="entrada_paga">Entrada paga — falta parcela final</option>
                  <option value="pago_total">Pago integralmente (realizado)</option>
                </select>
              </div>
            </div>
            {statusPagamentoPrestador === 'entrada_paga' && (
              <div className="text-xs text-marinho/75">
                Falta pagar: {fmtBRL(Math.max(0, (Number(valorCombinado) || 0) - (Number(valorEntrada) || 0)))}
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end">
          <button type="button" onClick={salvar} disabled={salvando} className="btn btn-secundario disabled:opacity-50">
            Salvar dados do prestador
          </button>
        </div>
      </div>
    </div>
  );
}
