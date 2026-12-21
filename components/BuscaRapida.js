'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, CornerDownLeft, FilePlus2, Wrench, ClipboardList, HardHat, LayoutDashboard, Table2, X } from 'lucide-react';

const ACOES = {
  master: [
    { id: 'a-orc', titulo: 'Novo orçamento', sub: 'Criar um orçamento', href: '/master/orcamentos/novo', icone: FilePlus2, palavras: 'novo criar orcamento' },
    { id: 'a-os', titulo: 'Nova ordem de serviço', sub: 'Criar e distribuir uma OS', href: '/master/ordens/nova', icone: Wrench, palavras: 'nova ordem servico os distribuir' },
    { id: 'a-ctrl', titulo: 'Controle de orçamentos', sub: 'Tabela de controle', href: '/master/controle', icone: Table2, palavras: 'controle tabela acompanhar' },
    { id: 'a-cad', titulo: 'Cadastros', sub: 'Pedidos de prestadores e imobiliárias', href: '/master/cadastros', icone: ClipboardList, palavras: 'cadastros aprovar prestador imobiliaria' },
    { id: 'a-prest', titulo: 'Prestadores', sub: 'Quem faz o quê', href: '/master/prestadores', icone: HardHat, palavras: 'prestadores areas' },
    { id: 'a-painel', titulo: 'Painel', sub: 'Pede ação hoje', href: '/master/dashboard', icone: LayoutDashboard, palavras: 'painel inicio dashboard hoje' },
  ],
  imobiliaria: [
    { id: 'a-sol', titulo: 'Solicitar orçamento', sub: 'Pedir um novo orçamento', href: '/imobiliaria/solicitar', icone: FilePlus2, palavras: 'solicitar pedir novo orcamento' },
    { id: 'a-painel', titulo: 'Painel', sub: 'Seus orçamentos e obras', href: '/imobiliaria/dashboard', icone: LayoutDashboard, palavras: 'painel inicio orcamentos' },
  ],
};

const sem = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Busca rápida: Ctrl/Cmd+K ou o botão de lupa. Equipe FixIn busca orçamentos, ordens, prestadores e imobiliárias;
// a imobiliária busca só os próprios orçamentos. A rota /api/busca aplica as permissões; aqui é só a tela.
export default function BuscaRapida({ role }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState('');
  const [grupos, setGrupos] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [ativo, setAtivo] = useState(0);
  const inputRef = useRef(null);
  const botaoRef = useRef(null);
  const listaRef = useRef(null);
  const reqRef = useRef(0);

  const acoesDoPerfil = ACOES[role] || [];
  const termo = q.trim();

  const acoes = useMemo(() => {
    const t = sem(termo);
    return acoesDoPerfil.filter((a) => !t || sem(`${a.titulo} ${a.palavras}`).includes(t));
  }, [acoesDoPerfil, termo]);

  // lista plana na ordem em que aparece na tela (resultados primeiro, depois ações)
  const itens = useMemo(() => {
    const lista = [];
    grupos.forEach((g) => g.itens.forEach((i) => lista.push({ ...i, grupo: g.titulo })));
    acoes.forEach((a) => lista.push({ id: a.id, titulo: a.titulo, sub: a.sub, href: a.href, grupo: 'Ações rápidas', icone: a.icone }));
    return lista;
  }, [grupos, acoes]);

  const fechar = useCallback(() => { setAberto(false); setQ(''); setGrupos([]); setErro(''); setAtivo(0); botaoRef.current?.focus(); }, []);

  useEffect(() => {
    const tecla = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAberto((v) => !v); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  useEffect(() => { if (aberto) setTimeout(() => inputRef.current?.focus(), 0); }, [aberto]);

  // busca com atraso de 200 ms; respostas antigas são descartadas
  useEffect(() => {
    if (!aberto) return undefined;
    if (termo.length < 2) { setGrupos([]); setCarregando(false); setErro(''); return undefined; }
    setCarregando(true);
    const meu = ++reqRef.current;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/busca?q=${encodeURIComponent(termo)}`, { cache: 'no-store' });
        if (meu !== reqRef.current) return;
        if (!r.ok) { setErro('Não foi possível buscar agora.'); setGrupos([]); } else { const j = await r.json(); setGrupos(j.grupos || []); setErro(''); }
      } catch (e) {
        if (meu === reqRef.current) { setErro('Não foi possível buscar agora.'); setGrupos([]); }
      } finally {
        if (meu === reqRef.current) setCarregando(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [termo, aberto]);

  useEffect(() => { setAtivo(0); }, [grupos, termo]);
  useEffect(() => { listaRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [ativo]);

  function ir(item) { if (!item) return; fechar(); router.push(item.href); }

  function aoTeclar(e) {
    if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((i) => (itens.length ? (i + 1) % itens.length : 0)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => (itens.length ? (i - 1 + itens.length) % itens.length : 0)); return; }
    if (e.key === 'Enter') { e.preventDefault(); ir(itens[ativo]); return; }
    if (e.key === 'Tab') { e.preventDefault(); inputRef.current?.focus(); } // foco preso no diálogo
  }

  if (role !== 'master' && role !== 'imobiliaria') return null;

  let indice = -1;
  const secoes = [...grupos.map((g) => ({ titulo: g.titulo, itens: g.itens })), ...(acoes.length ? [{ titulo: 'Ações rápidas', itens: acoes.map((a) => ({ id: a.id, titulo: a.titulo, sub: a.sub, href: a.href, icone: a.icone })) }] : [])];
  const semResultado = termo.length >= 2 && !carregando && !erro && grupos.length === 0;

  return (
    <>
      <button ref={botaoRef} type="button" onClick={() => setAberto(true)} className="btn btn-secundario !px-2.5 sm:!px-3 !py-2" aria-label="Buscar (Ctrl+K)" title="Buscar (Ctrl+K)">
        <Search size={18} />
        <span className="hidden md:inline text-marinho/75 font-medium">Buscar</span>
        <kbd className="hidden lg:inline text-[11px] font-semibold border border-linha rounded px-1.5 py-0.5 text-marinho/75 bg-papel">Ctrl K</kbd>
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[10vh] bg-marinho-escuro/50" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
          <div role="dialog" aria-modal="true" aria-label="Busca rápida" onKeyDown={aoTeclar} className="w-full max-w-xl bg-white rounded-xl shadow-lg border border-linha overflow-hidden">
            <div className="flex items-center gap-2 px-4 border-b border-linha">
              <Search size={18} className="text-marinho/75 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                role="combobox"
                aria-expanded="true"
                aria-controls="busca-lista"
                aria-activedescendant={itens[ativo] ? `busca-${itens[ativo].id}` : undefined}
                aria-autocomplete="list"
                placeholder={role === 'master' ? 'Buscar orçamento, ordem, prestador, imobiliária…' : 'Buscar seus orçamentos por número ou endereço…'}
                className="flex-1 py-3.5 text-sm bg-transparent outline-none border-0 focus:ring-0 text-marinho placeholder:text-marinho/60"
                autoComplete="off"
              />
              <button type="button" onClick={fechar} aria-label="Fechar busca" className="p-1.5 rounded-md text-marinho/75 hover:bg-papel"><X size={16} /></button>
            </div>

            <div ref={listaRef} id="busca-lista" role="listbox" aria-label="Resultados" className="max-h-[55vh] overflow-y-auto py-1">
              {carregando && <div className="px-4 py-3 text-sm text-marinho/75" role="status">Buscando…</div>}
              {erro && <div className="px-4 py-3 text-sm text-erro" role="alert">{erro}</div>}
              {semResultado && <div className="px-4 py-3 text-sm text-marinho/75">Nada encontrado para “{termo}”. Tente o número (ex.: ORC-0123) ou parte do endereço.</div>}
              {termo.length < 2 && !acoes.length && <div className="px-4 py-3 text-sm text-marinho/75">Digite pelo menos 2 letras.</div>}
              {secoes.map((s) => (
                <div key={s.titulo} role="group" aria-label={s.titulo}>
                  <div className="px-4 pt-2.5 pb-1 text-xs font-semibold uppercase tracking-wide text-marinho/75">{s.titulo}</div>
                  {s.itens.map((i) => {
                    indice += 1;
                    const meu = indice;
                    const Icone = i.icone;
                    const sel = meu === ativo;
                    return (
                      <div key={i.id} id={`busca-${i.id}`} role="option" aria-selected={sel} onMouseEnter={() => setAtivo(meu)} onMouseDown={(e) => { e.preventDefault(); ir(i); }}
                        className={`mx-1.5 px-3 py-2 rounded-md cursor-pointer flex items-center gap-3 ${sel ? 'bg-marinho text-white' : 'text-marinho hover:bg-papel'}`}>
                        {Icone && <Icone size={16} className="shrink-0" aria-hidden="true" />}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium truncate">{i.titulo}</span>
                          {i.sub && <span className={`block text-xs truncate ${sel ? 'text-white/80' : 'text-marinho/75'}`}>{i.sub}</span>}
                        </span>
                        {sel && <CornerDownLeft size={14} className="shrink-0 text-white/80" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="hidden sm:flex items-center gap-4 px-4 py-2 border-t border-linha bg-papel text-xs text-marinho/75">
              <span><kbd className="font-semibold">↑↓</kbd> navegar</span>
              <span><kbd className="font-semibold">Enter</kbd> abrir</span>
              <span><kbd className="font-semibold">Esc</kbd> fechar</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
