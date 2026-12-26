'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fmtBRL, calcularTotalItens, calcularTotalComMargem, ACRESCIMO_PADRAO } from '@/lib/format';
import EditorItensOrcamento from '@/components/EditorItensOrcamento';

let uidCounter = 0;
function novoId() {
  uidCounter += 1;
  return 'novo-' + uidCounter + '-' + Date.now();
}

// Fora do componente do formulário: definido dentro dele, remontaria os campos a cada tecla (perdendo o foco).
function Secao({ n, titulo, dica, ok, children }) {
  return (
  <section className="card p-5">
    <div className="flex items-start gap-3 mb-4">
      <span className={`shrink-0 w-7 h-7 rounded-full text-sm font-bold flex items-center justify-center ${ok ? 'bg-sucesso text-white' : 'bg-marinho/10 text-marinho'}`} aria-hidden="true">{ok ? '✓' : n}</span>
      <div>
        <h2 className="font-semibold text-base text-marinho leading-tight">{titulo}</h2>
        {dica && <p className="text-sm text-marinho/75 mt-0.5">{dica}</p>}
      </div>
    </div>
    {children}
  </section>
  );
}

export default function NovoOrcamentoForm({ clientes, catalogo, tipoInicial, enderecoInicial, clienteIdInicial }) {
  const veMargem = true; // a margem é sempre visível para a equipe e o dono
  const router = useRouter();

  const [tipo, setTipo] = useState(tipoInicial || 'rescisao');
  const [clienteId, setClienteId] = useState(clienteIdInicial || clientes?.[0]?.id || '');
  const [endereco, setEndereco] = useState(enderecoInicial || '');
  const [validadeDias, setValidadeDias] = useState(30);
  const [prazoExecucao, setPrazoExecucao] = useState('');
  const [garantia, setGarantia] = useState('');
  const [formaPagamento, setFormaPagamento] = useState('Pix ou Transferência: à vista');
  const [nomeClienteFinal, setNomeClienteFinal] = useState('');
  const [cpfClienteFinal, setCpfClienteFinal] = useState('');
  const [cnpjClienteFinal, setCnpjClienteFinal] = useState('');
  const [margem, setMargem] = useState(20);
  const [margemCustom, setMargemCustom] = useState('');
  const [seguroFianca, setSeguroFianca] = useState(false);
  const [itens, setItens] = useState([]);
  const [vistoriaTexto, setVistoriaTexto] = useState('');
  const [enviandoVistoria, setEnviandoVistoria] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [avisoVistoria, setAvisoVistoria] = useState('');
  const enderecoRef = useRef(null);
  useEffect(() => { if (!enderecoInicial) enderecoRef.current?.focus(); }, [enderecoInicial]);

  const margemEfetiva = margem === 'custom' ? Number(margemCustom) || 0 : Number(margem);
  const totalBase = useMemo(() => calcularTotalItens(itens), [itens]);
  const totalFinal = useMemo(() => calcularTotalComMargem(itens, margemEfetiva, ACRESCIMO_PADRAO), [itens, margemEfetiva]);

  async function handleUploadVistoria(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEnviandoVistoria(true);
    setAvisoVistoria('');
    setErro('');

    const fd = new FormData();
    fd.append('arquivo', file);

    try {
      const res = await fetch('/api/vistoria/parse', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setErro(data.error || 'Erro ao ler o PDF da vistoria');
        return;
      }
      setVistoriaTexto(data.texto_bruto || '');
      const enderecoPreenchido = !!(data.endereco && !endereco.trim());
      if (enderecoPreenchido) setEndereco(data.endereco);
      const novosItens = (data.itens || []).map((it) => ({ ...it, id: novoId() }));
      setItens((lista) => [...lista, ...novosItens]);
      setAvisoVistoria(
        (data.resumo || `${novosItens.length} item(ns) extraído(s) da vistoria.`) +
          (enderecoPreenchido ? '\nEndereço do imóvel preenchido automaticamente pela vistoria.' : '') +
          (novosItens.length > 0 ? '\nOs itens vieram sem preço: use "Gerar valores com IA" logo abaixo da lista de itens, ou preencha à mão.' : '')
      );
    } finally {
      setEnviandoVistoria(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');

    if (itens.length === 0 && tipo !== 'manutencao') {
      setErro('Adicione pelo menos um item ao orçamento.');
      return;
    }

    setSalvando(true);
    const res = await fetch('/api/orcamentos/criar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente_id: clienteId,
        endereco,
        tipo,
        validade_dias: Number(validadeDias) || 30,
        prazo_execucao_dias: prazoExecucao ? Number(prazoExecucao) : null,
        garantia,
        forma_pagamento: formaPagamento,
        nome_cliente_final: nomeClienteFinal,
        cpf_cliente_final: cpfClienteFinal,
        cnpj_cliente_final: cnpjClienteFinal,
        margem_percentual: margemEfetiva,
        vistoria_texto_bruto: vistoriaTexto || null,
        seguro_fianca: seguroFianca,
        itens,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setSalvando(false);
      setErro(data.error || 'Erro ao salvar orçamento');
      return;
    }
    // Já gera o PDF no padrão FixIn (só gera e guarda: NÃO manda e-mail e NÃO muda a etapa — o envio ao cliente
    // continua sendo um passo consciente, no botão "Gerar PDF e enviar por e-mail" do orçamento).
    // Manutenção sem itens ainda não tem o que mostrar num PDF.
    if (itens.length > 0) {
      try { await fetch(`/api/orcamentos/${data.orcamento.id}/pdf?enviar=0&manter=1`, { method: 'POST' }); } catch (e) {}
    }
    setSalvando(false);
    router.push(`/master/orcamentos/${data.orcamento.id}`);
    router.refresh();
  }

  if (!clientes || clientes.length === 0) {
    return (
      <div className="py-14 text-center text-sm text-marinho/75">
        Cadastre uma imobiliária antes de criar um orçamento.
      </div>
    );
  }

  const entrada = 'w-full border border-linha-forte rounded-lg px-3 py-2.5 bg-white text-sm focus:outline-none focus:border-marinho focus:ring-2 focus:ring-marinho/20';
  const rotulo = 'block text-sm font-medium text-marinho mb-1';
  const enderecoOk = endereco.trim().length > 3;
  const itensOk = itens.length > 0 || tipo === 'manutencao';
  const faltam = [!enderecoOk && 'o endereço', !itensOk && 'pelo menos 1 item'].filter(Boolean);
  const rotuloBotao = salvando ? 'Salvando e gerando o PDF…' : tipo === 'manutencao' ? 'Criar solicitação' + (itens.length > 0 ? ' e gerar PDF' : '') : 'Criar orçamento e gerar PDF';

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-4">
      {erro && <div role="alert" className="text-sm bg-erro/10 border border-erro text-erro px-3 py-2 rounded-lg">{erro}</div>}

      <Secao n={1} titulo="Imóvel e imobiliária" dica="Quem pediu, qual é o tipo e onde fica o imóvel." ok={enderecoOk}>
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={rotulo}>Imobiliária</label>
              <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} className={entrada}>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome_empresa}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={rotulo}>Tipo de solicitação</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={entrada}>
                <option value="rescisao">Rescisão / desocupação</option>
                <option value="manutencao">Manutenção (contrato ativo)</option>
              </select>
            </div>
          </div>
          <div>
            <label className={rotulo}>Endereço do imóvel</label>
            <input ref={enderecoRef} value={endereco} onChange={(e) => setEndereco(e.target.value)} required placeholder="Rua, número, complemento, bairro" className={entrada} />
          </div>
          <label className="flex items-start gap-2 text-sm font-medium text-marinho cursor-pointer">
            <input type="checkbox" checked={seguroFianca} onChange={(e) => setSeguroFianca(e.target.checked)} className="w-4 h-4 mt-0.5" />
            <span>Seguro fiança <span className="font-normal text-marinho/75">(orçamento item a item: Pintura geral, Reparos, Faxina e limpeza)</span></span>
          </label>
        </div>
      </Secao>

      <Secao n={2} titulo="Itens e valores" dica="Suba a vistoria para o sistema listar os itens, ou adicione à mão." ok={itens.length > 0}>
        <div className="mb-4">
          <label className="inline-flex items-center gap-2 border border-dashed border-linha-forte rounded-lg px-4 py-2.5 text-sm font-medium cursor-pointer text-marinho hover:bg-papel">
            {enviandoVistoria ? 'Lendo PDF…' : 'Selecionar PDF da vistoria (opcional)'}
            <input type="file" accept="application/pdf" onChange={handleUploadVistoria} disabled={enviandoVistoria} className="hidden" />
          </label>
          {avisoVistoria && <div className="text-sm text-marinho/75 mt-2 whitespace-pre-line">{avisoVistoria}</div>}
        </div>
        <EditorItensOrcamento veCusto={veMargem} itens={itens} setItens={setItens} endereco={endereco} catalogo={catalogo} seguroFianca={seguroFianca} margem={margemEfetiva} acrescimo={ACRESCIMO_PADRAO} />
      </Secao>

      <Secao n={3} titulo="Condições e margem" dica="Validade, prazo, pagamento, garantia e a margem da FixIn.">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className={rotulo}>Validade (dias)</label>
              <input type="number" value={validadeDias} onChange={(e) => setValidadeDias(e.target.value)} className={entrada} />
            </div>
            <div>
              <label className={rotulo}>Prazo de execução (dias)</label>
              <input type="number" value={prazoExecucao} onChange={(e) => setPrazoExecucao(e.target.value)} className={entrada} />
            </div>
            <div>
              <label className={rotulo}>Forma de pagamento</label>
              <input value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} className={entrada} />
            </div>
          </div>
          <div>
            <label className={rotulo}>Garantia <span className="font-normal text-marinho/75">(texto livre, avalie caso a caso)</span></label>
            <textarea value={garantia} onChange={(e) => setGarantia(e.target.value)} rows={2} className={entrada} placeholder="Ex: 90 dias para serviços de pintura, 30 dias para reparos hidráulicos." />
          </div>
          {veMargem && (
            <div>
              <label className={rotulo}>Margem da FixIn <span className="font-normal text-marinho/75">(embutida, invisível para a imobiliária)</span></label>
              <div className="flex gap-2 flex-wrap items-center">
                {[20, 30, 40].map((m) => (
                  <button type="button" key={m} onClick={() => setMargem(m)} aria-pressed={margem === m}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border ${margem === m ? 'bg-marinho text-white border-marinho' : 'border-linha-forte bg-white text-marinho hover:bg-papel'}`}>
                    {m}%
                  </button>
                ))}
                <button type="button" onClick={() => setMargem('custom')} aria-pressed={margem === 'custom'}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold border ${margem === 'custom' ? 'bg-marinho text-white border-marinho' : 'border-linha-forte bg-white text-marinho hover:bg-papel'}`}>
                  Outro
                </button>
                {margem === 'custom' && (
                  <input type="number" value={margemCustom} onChange={(e) => setMargemCustom(e.target.value)} placeholder="%" aria-label="Margem em porcentagem"
                    className="w-24 border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm focus:outline-none focus:border-marinho focus:ring-2 focus:ring-marinho/20" />
                )}
              </div>
            </div>
          )}
          <details className="rounded-lg border border-linha p-3">
            <summary className="cursor-pointer text-sm font-semibold text-marinho">Dados do cliente final <span className="font-normal text-marinho/75">(para NF/boleto, quando necessário)</span></summary>
            <div className="mt-3 space-y-4">
              <div>
                <label className={rotulo}>Nome completo</label>
                <input value={nomeClienteFinal} onChange={(e) => setNomeClienteFinal(e.target.value)} className={entrada} />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={rotulo}>CPF</label>
                  <input value={cpfClienteFinal} onChange={(e) => setCpfClienteFinal(e.target.value)} inputMode="numeric" className={entrada} />
                </div>
                <div>
                  <label className={rotulo}>CNPJ <span className="font-normal text-marinho/75">(se aplicável)</span></label>
                  <input value={cnpjClienteFinal} onChange={(e) => setCnpjClienteFinal(e.target.value)} inputMode="numeric" className={entrada} />
                </div>
              </div>
            </div>
          </details>
        </div>
      </Secao>

      <div className="sticky bottom-0 z-10 -mx-1 bg-white/95 backdrop-blur border border-linha rounded-xl shadow-lg">
        <div className="px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-baseline gap-4 min-w-0 flex-1">
            <div>
              <div className="text-xs text-marinho/75">Total do orçamento</div>
              <div className="text-xl font-bold tabular-nums text-marinho leading-tight">{fmtBRL(totalFinal)}</div>
            </div>
            {veMargem && (
              <div className="hidden sm:block">
                <div className="text-xs text-marinho/75">Custo base, margem {margemEfetiva}% + {fmtBRL(ACRESCIMO_PADRAO)} de emissão</div>
                <div className="text-sm font-semibold tabular-nums text-marinho/75">{fmtBRL(totalBase)}</div>
              </div>
            )}
            <div className="hidden md:block text-sm text-marinho/75">
              {itens.length} {itens.length === 1 ? 'item' : 'itens'}{faltam.length > 0 && <>, falta <b className="text-marinho">{faltam.join(' e ')}</b></>}
            </div>
          </div>
          <button disabled={salvando} className="btn btn-primario shrink-0">{rotuloBotao}</button>
        </div>
      </div>
    </form>
  );
}
