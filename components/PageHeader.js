import {
  LayoutDashboard, ClipboardList, Columns3, Table2, CalendarDays, HardHat, Wallet, ShieldCheck,
  Undo2, Send, Hammer, Wrench, UserRound, Building2, Users, BookOpen, Bell, FilePlus2, UserCog, ClipboardCheck, MessageSquareWarning,
} from 'lucide-react';

// Ícone por seção. Recebe o NOME (texto) e não o componente, para funcionar tanto em páginas de servidor quanto de navegador.
const ICONES = {
  painel: LayoutDashboard, orcamentos: ClipboardList, kanban: Columns3, controle: Table2, visitas: CalendarDays,
  prestadores: HardHat, financeiro: Wallet, auditoria: ShieldCheck, clientes: Building2, acessos: Users,
  catalogo: BookOpen, avisos: Bell, solicitar: FilePlus2, conta: UserCog, equipe: Users, laudos: ClipboardCheck, chamados: MessageSquareWarning, ordens: Wrench, dados: UserRound, estornos: Undo2, enviados: Send, acompanhamento: Hammer,
};

// Cabeçalho padrão de todas as telas: ícone da seção, título forte, etiqueta (ex.: nome da imobiliária)
// e um espaço à direita para indicadores/botões. Leve: sem faixa nem cartão em volta, para o conteúdo vir primeiro.
export default function PageHeader({ icone = 'painel', titulo, subtitulo, etiqueta, direita, escuro = false }) {
  const Icone = ICONES[icone] || LayoutDashboard;
  return (
    <header className="page-header mb-6 flex items-center gap-3 flex-wrap">
      <span className={`flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${escuro ? 'bg-emerald-400/15 text-emerald-300' : 'bg-marinho/10 text-marinho'}`}>
        <Icone size={22} strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <h1 className={`font-slab text-2xl font-semibold leading-tight ${escuro ? 'text-white' : 'text-marinho'}`}>{titulo}</h1>
        {(subtitulo || etiqueta) && (
          <div className="flex items-center gap-2 flex-wrap mt-0.5">
            {etiqueta && (
              <span className="inline-block bg-verde-claro text-verde-escuro text-xs font-semibold rounded-full px-2.5 py-0.5">
                {etiqueta}
              </span>
            )}
            {subtitulo && <span className={`text-sm ${escuro ? 'text-slate-300' : 'text-marinho/75'}`}>{subtitulo}</span>}
          </div>
        )}
      </div>
      {direita && <div className="flex items-center gap-2 flex-wrap">{direita}</div>}
    </header>
  );
}
