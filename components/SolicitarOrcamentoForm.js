'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Fora do componente do formulário: definido dentro dele, remontaria os campos a cada tecla (perdendo o foco).
function Passo({ n, titulo, dica, ok, children }) {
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

export default function SolicitarOrcamentoForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    tipo: 'rescisao',
    endereco: '',
    descricao: '',
    nome_cliente_final: '',
    cpf_cliente_final: '',
    cnpj_cliente_final: '',
    seguro_fianca: 'nao',
  });
  const [itens, setItens] = useState([]);
  const [vistoriaTexto, setVistoriaTexto] = useState('');
  const [avisoVistoria, setAvisoVistoria] = useState('');
  const [lendoVistoria, setLendoVistoria] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const enderecoRef = useRef(null);
  useEffect(() => { enderecoRef.current?.focus(); }, []);

  function set(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleVistoria(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLendoVistoria(true);
    setAvisoVistoria('Lendo PDF…');
    const fd = new FormData();
    fd.append('arquivo', file);
    try {
      const res = await fetch('/api/vistoria/parse', { method: 'POST', body: fd });
      const data = await res.json();
      setLendoVistoria(false);
      if (!res.ok) {
        setAvisoVistoria(data.error || 'Erro ao ler PDF');
        return;
      }
      setItens((atual) => [...atual, ...(data.itens || [])]);
      setVistoriaTexto(data.texto_bruto || '');
      if (data.endereco && !form.endereco.trim()) {
        setForm((f) => ({ ...f, endereco: data.endereco }));
      }
      setAvisoVistoria(
        (data.resumo || (data.itens?.length ? `${data.itens.length} item(ns) identificado(s) na vistoria.` : 'Não reconheci itens automaticamente neste PDF — sem problema, a FixIn completa manualmente.')) +
        (data.endereco && !form.endereco.trim() ? '\nEndereço preenchido automaticamente.' : '')
      );
    } catch (err) {
      setLendoVistoria(false);
      setAvisoVistoria('Erro ao ler PDF: ' + err.message);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    const res = await fetch('/api/orcamentos/solicitar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, seguro_fianca: form.seguro_fianca === 'sim', itens, vistoria_texto_bruto: vistoriaTexto || null }),
    });
    setSalvando(false);
    const data = await res.json();
    if (!res.ok) {
      setErro(data.error || 'Erro ao enviar');
      return;
    }
    router.push('/imobiliaria/dashboard');
    router.refresh();
  }

  const entrada = 'w-full border border-linha-forte rounded-lg px-3 py-2.5 bg-white text-sm focus:outline-none focus:border-marinho focus:ring-2 focus:ring-marinho/20';
  const rotulo = 'block text-sm font-medium text-marinho mb-1';
  const enderecoOk = form.endereco.trim().length > 3;
  const descricaoOk = form.descricao.trim().length > 0 || itens.length > 0;
  const faltam = [!enderecoOk && 'o endereço do imóvel', !descricaoOk && 'o que precisa (ou a vistoria)'].filter(Boolean);

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-4 max-w-3xl">
      {erro && <div role="alert" className="text-sm bg-erro/10 border border-erro text-erro px-3 py-2 rounded-lg">{erro}</div>}

      <Passo n={1} titulo="Qual é o imóvel?" dica="Tipo da solicitação e endereço." ok={enderecoOk}>
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={rotulo}>Tipo de solicitação</label>
              <select value={form.tipo} onChange={set('tipo')} className={entrada}>
                <option value="rescisao">Rescisão / desocupação</option>
                <option value="manutencao">Manutenção (contrato ativo)</option>
              </select>
            </div>
            <div>
              <label className={rotulo}>Seguro fiança?</label>
              <div className="flex gap-2">
                {[['nao', 'Não'], ['sim', 'Sim']].map(([v, l]) => (
                  <label key={v} className={`flex-1 text-center cursor-pointer rounded-lg border px-3 py-2.5 text-sm font-semibold ${form.seguro_fianca === v ? 'border-marinho bg-marinho text-white' : 'border-linha-forte bg-white text-marinho'}`}>
                    <input type="radio" name="seguro_fianca" value={v} checked={form.seguro_fianca === v} onChange={set('seguro_fianca')} className="sr-only" /> {l}
                  </label>
                ))}
              </div>
            </div>
          </div>
          {form.seguro_fianca === 'sim' && <p className="text-sm text-marinho/75">O orçamento será montado item a item, em Pintura geral, Reparos e Faxina e limpeza.</p>}
          <div>
            <label className={rotulo}>Endereço do imóvel</label>
            <input ref={enderecoRef} value={form.endereco} onChange={set('endereco')} required placeholder="Rua, número, complemento, bairro" className={entrada} />
          </div>
        </div>
      </Passo>

      <Passo n={2} titulo="O que precisa ser feito?" dica="Suba a vistoria para ganhar tempo, ou descreva com suas palavras." ok={descricaoOk}>
        <div className="space-y-4">
          <div>
            <label className={rotulo}>Vistoria de saída <span className="font-normal text-marinho/75">(opcional)</span></label>
            <p className="text-sm text-marinho/75 mb-2">Suba o PDF da vistoria: a gente já lista os ambientes e serviços para a FixIn. Ela só precisa preencher os valores.</p>
            <label className="inline-flex items-center gap-2 border border-dashed border-linha-forte rounded-lg px-4 py-2.5 text-sm font-medium cursor-pointer text-marinho hover:bg-papel">
              {lendoVistoria ? 'Lendo…' : 'Selecionar PDF da vistoria'}
              <input type="file" accept="application/pdf" onChange={handleVistoria} disabled={lendoVistoria} className="hidden" />
            </label>
            {avisoVistoria && <div className="text-sm text-marinho/75 mt-2 whitespace-pre-line">{avisoVistoria}</div>}
            {itens.length > 0 && (
              <div className="text-sm text-marinho/75 mt-2">
                <b className="text-marinho">{itens.length} item(ns)</b> já identificado(s): {itens.map((it) => `${it.ambiente} — ${it.servico}`).join(', ')}
              </div>
            )}
          </div>
          <div>
            <label className={rotulo}>Descreva o que precisa</label>
            <textarea value={form.descricao} onChange={set('descricao')} rows={4} placeholder="Conte o que está acontecendo ou o que precisa ser orçado" className={entrada} />
          </div>
        </div>
      </Passo>

      <Passo n={3} titulo="Dados do cliente final" dica="Para NF/boleto, quando necessário. Pode deixar em branco.">
        <div className="space-y-4">
          <div>
            <label className={rotulo}>Nome completo</label>
            <input value={form.nome_cliente_final} onChange={set('nome_cliente_final')} className={entrada} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={rotulo}>CPF</label>
              <input value={form.cpf_cliente_final} onChange={set('cpf_cliente_final')} inputMode="numeric" className={entrada} />
            </div>
            <div>
              <label className={rotulo}>CNPJ <span className="font-normal text-marinho/75">(se aplicável)</span></label>
              <input value={form.cnpj_cliente_final} onChange={set('cnpj_cliente_final')} inputMode="numeric" className={entrada} />
            </div>
          </div>
        </div>
      </Passo>

      <p className="text-sm text-marinho/75">Os valores do orçamento são definidos pela FixIn depois da análise. Você não precisa preencher preços.</p>

      <div className="sticky bottom-0 z-10 -mx-1 bg-white/95 backdrop-blur border border-linha rounded-xl shadow-lg">
        <div className="px-4 py-3 flex items-center gap-3">
          <div className="min-w-0 flex-1 text-sm text-marinho/75">
            {faltam.length ? <>Falta: <b className="text-marinho">{faltam.join(' e ')}</b></> : <span className="text-sucesso font-semibold">Tudo pronto para enviar</span>}
          </div>
          <button disabled={salvando} className="btn btn-primario shrink-0">{salvando ? 'Enviando…' : 'Enviar solicitação'}</button>
        </div>
      </div>
    </form>
  );
}
