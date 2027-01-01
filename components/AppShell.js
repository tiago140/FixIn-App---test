'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { BarChart3, ExternalLink, FolderPlus, Hammer, Send, Undo2, Wrench, UserRound, Bell, BookOpen, Building2, CalendarDays, ChevronDown, ChevronsLeft, ChevronsRight, ClipboardCheck, FileSpreadsheet, HardHat, KeyRound, LayoutDashboard, LogOut, Menu, MessageCircle, MessageSquare, ShieldCheck, Table2, Users, Volume2, VolumeX, Wallet } from 'lucide-react';
import { rotuloPerfil } from '@/lib/permissoes';
import BuscaRapida from '@/components/BuscaRapida';
import AlternarTema from '@/components/AlternarTema';
import { destravarSom, somLigado, definirSom, tocarSomAviso } from '@/lib/somAviso';

// Cor do ponto ao lado do perfil (a etiqueta em si é neutra: marinho suave)
const COR_PERFIL = { Dono: '#8A5A00', 'Equipe FixIn': '#1D5FA8', Administrador: '#17704A', Operacional: '#475569', Prestador: '#8A5A00' };

// Ícone de cada item do menu (pelo rótulo)
const ICONE_MENU = {
  Painel: LayoutDashboard, Início: LayoutDashboard, Serviços: Wrench, Dinheiro: Wallet, Cadastro: UserRound, Garantias: ShieldCheck, Avisos: Bell, Orçamentos: FileSpreadsheet, Chamados: MessageSquare, Laudos: ClipboardCheck,
  Controle: Table2, Visitas: CalendarDays, Prestadores: HardHat, Financeiro: Wallet, Resultados: BarChart3, 'Ordens de serviço': Wrench,
  Enviados: Send, Estornos: Undo2, Obras: Hammer, Auditoria: ShieldCheck, Atendimento: MessageCircle, Clientes: Building2, Acessos: KeyRound, Catálogo: BookOpen, Equipe: Users, Renova: ExternalLink, Cadastros: FolderPlus,
};

// Menu do time FixIn: o que não está em grupo nenhum fica solto no topo. Rotas e permissões ficam como estão.
const GRUPOS_MASTER = [
  ['Orçamentos', ['Orçamentos', 'Enviados', 'Controle', 'Renova'], true],
  ['Serviços', ['Chamados', 'Visitas', 'Ordens de serviço', 'Obras', 'Laudos'], true],
  ['Dinheiro', ['Financeiro', 'Resultados', 'Estornos'], true],
  ['Cadastros', ['Prestadores', 'Clientes', 'Cadastros', 'Catálogo'], false],
  ['Administração', ['Acessos', 'Auditoria'], false],
];

function iniciais(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

export default function AppShell({ profile, tabs, children, homeHref, fullWidth = false }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [chavesAvisos, setChavesAvisos] = useState([]);
  const [vistos, setVistos] = useState({});
  const [menuUsuario, setMenuUsuario] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuUsuario) return undefined;
    const fora = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuUsuario(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menuUsuario]);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('fixin_sidebar_collapsed') === '1');
    } catch (e) {}
  }, []);

  // bolinha vermelha do menu "Avisos": avisos atuais que ainda não foram dispensados.
  // Consulta de novo a cada 30 s (e ao voltar para a aba); aviso NOVO toca o sinal sonoro.
  const [som, setSom] = useState(true);
  const chavesConhecidas = useRef(null);
  useEffect(() => {
    setSom(somLigado());
    destravarSom();
  }, []);
  useEffect(() => {
    let vivo = true;
    function buscar() {
      fetch('/api/avisos/chaves')
        .then((r) => (r.ok ? r.json() : { chaves: [] }))
        .then((d) => {
          if (!vivo) return;
          const chaves = d.chaves || [];
          if (chavesConhecidas.current) {
            let dispensados = {};
            try { dispensados = JSON.parse(localStorage.getItem('fixin_avisos_vistos') || '{}'); } catch (e) {}
            const novos = chaves.filter((k) => !chavesConhecidas.current.has(k) && !dispensados[k]);
            if (novos.length > 0) tocarSomAviso();
          }
          chavesConhecidas.current = new Set(chaves);
          setChavesAvisos(chaves);
        })
        .catch(() => {});
    }
    buscar();
    const timer = setInterval(buscar, 30000);
    const aoVoltar = () => { if (document.visibilityState === 'visible') buscar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      vivo = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [pathname]);

  function alternarSom() {
    const novo = !som;
    setSom(novo);
    definirSom(novo);
    if (novo) tocarSomAviso();
  }

  useEffect(() => {
    const ler = () => {
      try {
        setVistos(JSON.parse(localStorage.getItem('fixin_avisos_vistos') || '{}'));
      } catch (e) {
        setVistos({});
      }
    };
    ler();
    window.addEventListener('fixin-avisos', ler);
    window.addEventListener('storage', ler);
    return () => {
      window.removeEventListener('fixin-avisos', ler);
      window.removeEventListener('storage', ler);
    };
  }, [pathname]);

  const contagemAvisos = chavesAvisos.filter((k) => !vistos[k]).length;

  function alternarColapso() {
    setCollapsed((v) => {
      const novo = !v;
      try {
        localStorage.setItem('fixin_sidebar_collapsed', novo ? '1' : '0');
      } catch (e) {}
      return novo;
    });
  }

  async function sair() {
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const perfilRotulo = rotuloPerfil(profile);

  const itens = tabs.filter((t) => !t.dono || profile?.dono);
  const grupos = profile?.role === 'master' ? GRUPOS_MASTER.map(([nome, rotulos, aberto]) => ({ nome, aberto, itens: rotulos.map((r) => itens.find((t) => t.label === r)).filter(Boolean) })).filter((g) => g.itens.length) : [];
  const soltos = itens.filter((t) => !grupos.some((g) => g.itens.includes(t)));
  const noPe = profile?.role === 'prestador'; // no celular, o menu do prestador fica no pé da tela
  const ativo = (t) => pathname === t.href || pathname.startsWith(t.href + '/');
  const linkMenu = (t) => {
    const active = ativo(t);
    const Icone = ICONE_MENU[t.label];
    return (
      <Link
        key={t.href}
        href={t.href}
        onClick={() => setOpen(false)}
        title={t.label}
        aria-current={active ? 'page' : undefined}
        className={`relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 [@media(min-width:1024px)_and_(max-height:800px)]:py-1 text-[14px] whitespace-nowrap transition-colors ${
          collapsed ? 'md:justify-center md:px-0' : ''
        } ${active ? 'bg-white/10 text-white font-semibold' : 'text-white/90 hover:bg-white/5 hover:text-white font-medium'}`}
      >
        {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#3DBA7E]" aria-hidden="true" />}
        {Icone && <Icone size={18} strokeWidth={active ? 2.4 : 2} className="shrink-0" />}
        <span className={collapsed ? 'md:hidden' : ''}>{t.label}</span>
        {t.href.endsWith('/avisos') && contagemAvisos > 0 && (
          <span className={`inline-flex items-center justify-center bg-erro text-white text-xs font-bold rounded-full min-w-[18px] h-[18px] px-1 ${collapsed ? 'md:absolute md:top-0.5 md:right-1' : 'ml-auto'}`}>
            {contagemAvisos}
          </span>
        )}
      </Link>
    );
  };
  const botaoTopo = 'inline-flex items-center gap-2 rounded-lg border border-linha-forte bg-white text-marinho hover:bg-papel px-2.5 sm:px-3 py-2 font-semibold whitespace-nowrap';

  return (
    <div className="min-h-screen flex flex-col">
      <div className="app-topbar h-14 flex items-center justify-between px-3 sm:px-6 bg-white border-b border-linha sticky top-0 z-30 gap-3">
        <div className="flex items-center gap-3">
          {!noPe && <button className={`md:hidden ${botaoTopo}`} onClick={() => setOpen((v) => !v)} aria-label="Abrir menu">
            <Menu size={18} />
          </button>}
          <Link href={homeHref} className="flex items-center cursor-pointer" aria-label="FixIn Reformas, ir para o painel">
            <img src="/logo-fixin-horizontal.png" alt="FixIn Reformas" className="logo-claro h-8 w-auto" />
            <img src="/logo-fixin-horizontal-branco.png" alt="" aria-hidden="true" className="logo-escuro h-8 w-auto" />
          </Link>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-3 text-sm">
          <BuscaRapida role={profile.role} />
          <AlternarTema />
          <a
            href="https://wa.me/5515996540710?text=Ol%C3%A1%2C%20preciso%20de%20ajuda%20com%20o%20sistema%20de%20or%C3%A7amentos%20FixIn."
            target="_blank"
            rel="noreferrer"
            className="btn btn-secundario !px-2.5 sm:!px-4 !py-2"
            title="Falar com o suporte pelo WhatsApp"
          >
            <MessageCircle size={18} /> <span className="hidden sm:inline">Suporte</span>
          </a>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuUsuario((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuUsuario}
              className="flex items-center gap-2.5 rounded-lg hover:bg-papel pl-1 pr-1 sm:pr-2.5 py-1"
              title="Minha conta"
            >
              <span className="w-9 h-9 rounded-full bg-marinho text-white flex items-center justify-center font-bold text-sm">
                {iniciais(profile.nome_completo)}
              </span>
              <span className="hidden sm:block leading-tight text-left">
                <span className="block font-semibold text-marinho">{profile.nome_completo}</span>
                <span className="flex items-center gap-1.5 mt-0.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-marinho">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: COR_PERFIL[perfilRotulo] || '#475569' }} />
                    {perfilRotulo}
                  </span>
                  {profile.empresa && <span className="hidden lg:inline text-xs text-marinho/75 truncate max-w-[220px]">{profile.empresa}</span>}
                </span>
              </span>
              <ChevronDown size={16} className="hidden sm:block text-marinho/75" />
            </button>
            {menuUsuario && (
              <div role="menu" className="absolute right-0 mt-2 w-56 bg-white border border-linha rounded-lg shadow-lg py-1 z-40 text-sm">
                <Link href="/conta" role="menuitem" onClick={() => setMenuUsuario(false)} className="flex items-center gap-2.5 px-3 py-2.5 text-marinho hover:bg-papel">
                  <UserRound size={16} /> Minha conta (trocar senha)
                </Link>
                {(profile.role === 'master' || profile.renova_ok) && (
                  <a href="/api/sso/voltar" role="menuitem" className="flex items-center gap-2.5 px-3 py-2.5 text-marinho hover:bg-papel" title="Abrir o portal Renova (sem pedir login de novo)">
                    <Undo2 size={16} /> Abrir o Renova
                  </a>
                )}
                <button type="button" role="menuitem" onClick={alternarSom} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-marinho hover:bg-papel text-left" title={som ? 'Som dos avisos ligado (clique para desligar)' : 'Som dos avisos desligado (clique para ligar)'}>
                  {som ? <Volume2 size={16} /> : <VolumeX size={16} />} {som ? 'Som dos avisos: ligado' : 'Som dos avisos: desligado'}
                </button>
                <div className="border-t border-linha my-1" />
                <button type="button" role="menuitem" onClick={sair} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-erro hover:bg-papel text-left font-medium">
                  <LogOut size={16} /> Sair
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 items-stretch">
        <aside
          className={`app-aside fixed md:sticky top-14 md:self-start md:h-[calc(100vh-3.5rem)] bottom-0 left-0 ${collapsed ? 'md:w-14' : 'w-56'} flex-shrink-0 bg-marinho-escuro text-white py-3 px-2 z-20 overflow-y-auto transition-all md:transition-[width] flex flex-col ${
            open ? 'translate-x-0 w-56' : '-translate-x-full md:translate-x-0'
          }`}
        >
          <div className="flex-1 flex flex-col gap-0.5">
            {soltos.map(linkMenu)}
            {/* menu minimizado mostra só ícones: os grupos ficam abertos e o título some */}
            {grupos.map((g) => (
              <details key={g.nome} open={collapsed || g.aberto || g.itens.some(ativo)} className="group">
                <summary className={`${collapsed ? 'md:hidden' : ''} flex items-center justify-between rounded-lg px-2.5 mt-3 [@media(min-width:1024px)_and_(max-height:800px)]:mt-1.5 py-1 text-xs font-semibold text-white/85 hover:text-white cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden`}>
                  {g.nome} <ChevronDown size={14} className="-rotate-90 group-open:rotate-0 transition-transform" aria-hidden="true" />
                </summary>
                {collapsed && <div className="hidden md:block border-t border-white/15 my-2" />}
                {g.itens.map(linkMenu)}
              </details>
            ))}
          </div>
          <button
            onClick={alternarColapso}
            className="hidden md:flex items-center justify-center gap-1 text-xs text-white/85 hover:text-white border-t border-white/15 pt-3 mt-2 px-3"
          >
            {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> Minimizar</>}
          </button>
        </aside>

        {open && <div className="fixed inset-0 top-14 bg-black/30 z-10 md:hidden" onClick={() => setOpen(false)} />}

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 pb-16">{children}</main>
      </div>
      {noPe && (
        <nav aria-label="Menu" className="md:hidden sticky bottom-0 z-30 flex bg-white border-t border-linha pb-[env(safe-area-inset-bottom)]">
          {itens.map((t) => {
            const Icone = ICONE_MENU[t.label];
            return <Link key={t.href} href={t.href} aria-current={ativo(t) ? 'page' : undefined} className={`flex-1 h-14 flex flex-col items-center justify-center gap-0.5 text-xs ${ativo(t) ? 'font-semibold text-verde' : 'text-marinho/75'}`}><Icone size={20} aria-hidden="true" />{t.label}</Link>;
          })}
        </nav>
      )}
    </div>
  );
}
