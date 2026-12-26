import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { MASTER_TABS } from '@/lib/navTabs';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import BotaoCopiar from '@/components/BotaoCopiar';

export const dynamic = 'force-dynamic';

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
        titulo="Prestadores"
        subtitulo="Quem faz o quê, quem está com serviço em aberto e dados de pagamento"
        direita={<Link href="/master/prestadores/novo" className="btn btn-primario">Novo prestador</Link>}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-7 text-sm text-marinho">
        <span className="flex-1 min-w-[240px]">O prestador pode se cadastrar sozinho: <span className="text-marinho/75 break-all">{linkCadastro}</span></span>
        <div className="w-40"><BotaoCopiar texto={linkCadastro} rotulo="Copiar link" /></div>
        <Link href="/master/cadastros" className="btn btn-secundario">Cadastros recebidos{pendentes > 0 ? ` (${pendentes})` : ''}</Link>
      </div>

      <form className="flex flex-wrap items-center gap-2 mb-8" action="/master/prestadores">
        <input name="q" aria-label="Buscar" defaultValue={busca} placeholder="Nome, telefone ou serviço" className="flex-1 min-w-[200px] max-w-sm border border-linha-forte rounded-lg px-3 py-2 text-sm bg-white" />
        {todasAreas.length > 0 && <select name="area" aria-label="Serviço" defaultValue={areaSel} className="border border-linha-forte rounded-lg px-3 py-2 text-sm bg-white"><option value="">Todos os serviços</option>{todasAreas.map((a) => <option key={a}>{a}</option>)}</select>}
        <button className="btn btn-secundario">Buscar</button>
      </form>

      {lista.length === 0 && <Vazio>{prestadores?.length ? 'Nenhum prestador com esse filtro.' : 'Nenhum prestador cadastrado ainda.'}</Vazio>}
      {[
        ['Com serviço em aberto', lista.filter((p) => p.ativo !== false && abertas[p.id])],
        ['Disponíveis', lista.filter((p) => p.ativo !== false && !abertas[p.id])],
        ['Inativos', lista.filter((p) => p.ativo === false)],
      ].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length}>
          {ls.map((p) => {
            const falta = [!comAcesso.has(p.id) && 'acesso', !p.pix_chave && 'Pix', !p.asaas_wallet_id && 'Asaas'].filter(Boolean);
            return (
              <Linha key={p.id} href={`/master/prestadores/${p.id}`} titulo={p.nome} sub={(p.areas || []).join(', ')}
                quem={[p.telefone, p.email].filter(Boolean).join(', ') || 'Sem contato cadastrado'}
                info={falta.length ? <span className="text-alerta">Falta {falta.join(', ')}</span> : 'Cadastro completo'}
                valor={abertas[p.id] ? `${abertas[p.id]} em aberto` : ''} />
            );
          })}
        </Grupo>
      ))}
    </AppShell>
  );
}
