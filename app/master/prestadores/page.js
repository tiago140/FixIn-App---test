import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { MASTER_TABS } from '@/lib/navTabs';
import BotaoCopiar from '@/components/BotaoCopiar';

export const dynamic = 'force-dynamic';

const Selo = ({ ok, children }) => (
  <span className={`text-[10px] font-bold uppercase tracking-wide rounded-full px-2 py-0.5 ${ok ? 'bg-sucesso/15 text-sucesso' : 'bg-marinho/10 text-marinho/50'}`}>{children}</span>
);

export default async function PrestadoresPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const [{ data: prestadores }, { data: acessos }, { data: ordens }] = await Promise.all([
    supabase.from('prestadores').select('*').order('nome'),
    supabase.from('profiles').select('prestador_id').eq('role', 'prestador'),
    supabase.from('ordens_servico').select('prestador_id, status'),
  ]);
  const { count: pendentes } = await supabase.from('prestadores_cadastros').select('id', { count: 'exact', head: true }).eq('status', 'pendente');
  const linkCadastro = 'https://app.fixinreformas.com/cadastro-prestador';
  const comAcesso = new Set((acessos || []).map((a) => a.prestador_id));
  const abertas = {};
  (ordens || []).forEach((o) => { if (!['paga', 'cancelada', 'recusada'].includes(o.status)) abertas[o.prestador_id] = (abertas[o.prestador_id] || 0) + 1; });
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const todasAreas = [...new Set((prestadores || []).flatMap((p) => p.areas || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const areaSel = todasAreas.includes(searchParams?.area) ? searchParams.area : '';
  const busca = String(searchParams?.q || '').trim().slice(0, 60);
  const lista = (prestadores || []).filter((p) => (!areaSel || (p.areas || []).includes(areaSel)) && (!busca || norm([p.nome, p.telefone, p.email, ...(p.areas || [])].join(' ')).includes(norm(busca))))
    .sort((a, b) => (a.ativo === false) - (b.ativo === false) || a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader
        icone="prestadores"
        titulo="Prestadores"
        subtitulo="Quem faz o quê, quem está com serviço em aberto e dados de pagamento"
        direita={<Link href="/master/prestadores/novo" className="bg-verde text-white text-sm font-semibold px-4 py-2.5 rounded-lg shadow-sm">+ Novo prestador</Link>}
      />

      <div className="card rounded-xl p-4 mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="font-semibold">Link de cadastro para prestadores</div>
          <div className="text-xs text-marinho/60 truncate">{linkCadastro}</div>
        </div>
        <div className="w-40"><BotaoCopiar texto={linkCadastro} rotulo="Copiar link" /></div>
        <Link href="/master/cadastros" className="bg-marinho text-white text-sm font-semibold px-4 py-2 rounded-lg">Cadastros recebidos{pendentes > 0 ? ` (${pendentes})` : ''}</Link>
      </div>

      <form className="flex flex-wrap items-center gap-2 mb-3" action="/master/prestadores">
        <input name="q" defaultValue={busca} placeholder="Buscar por nome, telefone ou serviço" className="flex-1 min-w-[220px] border border-linha rounded-lg px-3 py-2 text-sm bg-white" />
        {areaSel && <input type="hidden" name="area" value={areaSel} />}
        <button className="bg-marinho text-white text-sm font-semibold px-4 py-2 rounded-lg">Buscar</button>
      </form>
      {todasAreas.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {[['', 'Todos os serviços'], ...todasAreas.map((a) => [a, a])].map(([v, r]) => (
            <Link key={v} href={`/master/prestadores?${new URLSearchParams({ ...(v ? { area: v } : {}), ...(busca ? { q: busca } : {}) })}`}
              className={`px-3 py-1.5 rounded-full text-sm border ${areaSel === v ? 'bg-marinho text-white border-marinho' : 'border-linha bg-white hover:bg-papel'}`}>{r}</Link>
          ))}
        </div>
      )}
      {!prestadores || prestadores.length === 0 ? (
        <div className="border border-dashed border-linha p-8 text-center text-marinho/50 rounded-xl">Nenhum prestador cadastrado ainda.</div>
      ) : lista.length === 0 ? (
        <div className="border border-dashed border-linha p-8 text-center text-marinho/50 rounded-xl">Nenhum prestador encontrado com esse filtro.</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {lista.map((p) => (
            <Link key={p.id} href={`/master/prestadores/${p.id}`} className="card rounded-xl p-4 hover:shadow-md transition-shadow block">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{p.nome}</div>
                  <div className="text-xs text-marinho/55 mt-0.5 truncate">
                    {[p.telefone, p.email, p.tipo_pessoa === 'pj' ? (p.cnpj && `CNPJ ${p.cnpj}`) : (p.cpf && `CPF ${p.cpf}`)].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}
                  </div>
                </div>
                {abertas[p.id] > 0 && <span className="shrink-0 bg-marinho text-white text-xs font-bold rounded-full px-2.5 py-1">{abertas[p.id]} em aberto</span>}
              </div>
              {(p.areas || []).length > 0 && <div className="flex flex-wrap gap-1.5 mt-2">{p.areas.map((a) => <span key={a} className="text-xs bg-papel border border-linha rounded-full px-2 py-0.5">{a}</span>)}</div>}
              <div className="flex flex-wrap gap-1.5 mt-3">
                <Selo ok={comAcesso.has(p.id)}>{comAcesso.has(p.id) ? 'Acesso criado' : 'Sem acesso'}</Selo>
                <Selo ok={!!p.pix_chave}>{p.pix_chave ? 'Pix cadastrado' : 'Sem Pix'}</Selo>
                <Selo ok={!!p.asaas_wallet_id}>{p.asaas_wallet_id ? 'Asaas vinculado' : 'Asaas não vinculado'}</Selo>
                {p.ativo === false && <Selo ok={false}>Inativo</Selo>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
