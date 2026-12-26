import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { Grupo, Linha, Filtros, Vazio } from '@/components/Lista';
import StatusTag from '@/components/StatusTag';
import { MASTER_TABS } from '@/lib/navTabs';
import { intervalo, inicioSP, fimSP } from '@/lib/periodos';
import { ACOES_FEITO, resumirEventos, contarPorPessoa } from '@/lib/orcamentosEnviados';
import { calcularTotalComMargem, fmtBRL, fmtDataHoraSP } from '@/lib/format';

export const dynamic = 'force-dynamic';

const PERIODOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Esta semana'], ['mes', 'Este mês'], ['mes_passado', 'Mês passado']];
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dm = (iso) => iso.split('-').reverse().slice(0, 2).join('/');

export default async function EnviadosPage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const personalizado = DATA.test(searchParams?.de || '') && DATA.test(searchParams?.ate || '');
  const p = PERIODOS.some(([v]) => v === searchParams?.p) ? searchParams.p : 'semana';
  const { de, ate } = personalizado ? { de: searchParams.de, ate: searchParams.ate < searchParams.de ? searchParams.de : searchParams.ate } : intervalo(p);
  const quem = UUID.test(searchParams?.u || '') ? searchParams.u : '';
  const cli = UUID.test(searchParams?.c || '') ? searchParams.c : '';
  const so = searchParams?.so === 'enviados' ? 'enviados' : '';

  const admin = createAdminClient();
  const { data: eventos } = await admin.from('auditoria').select('alvo_id, acao, autor_id, autor_nome, criado_em')
    .eq('alvo_tipo', 'orcamento').in('acao', ACOES_FEITO).gte('criado_em', inicioSP(de)).lt('criado_em', fimSP(ate)).order('criado_em').limit(5000);
  const resumos = resumirEventos(eventos);
  const ids = [...resumos.keys()];
  const [{ data: orcs }, { data: itens }] = await Promise.all([
    ids.length
      ? supabase.from('orcamentos').select('id, numero, endereco, status, cliente_id, margem_percentual, acrescimo, criado_em, clientes(nome_empresa)').in('id', ids)
      : { data: [] },
    ids.length ? supabase.from('orcamento_itens').select('orcamento_id, mo, ma').in('orcamento_id', ids) : { data: [] },
  ]);
  const [{ data: clientes }, { data: equipe }] = await Promise.all([
    supabase.from('clientes').select('id, nome_empresa').order('nome_empresa'),
    admin.from('profiles').select('id, nome_completo').eq('role', 'master').eq('ativo', true).order('nome_completo'),
  ]);

  const linhas = (orcs || []).map((o) => {
    const r = resumos.get(o.id);
    return { o, r, total: calcularTotalComMargem((itens || []).filter((i) => i.orcamento_id === o.id), o.margem_percentual, o.acrescimo) };
  }).filter(({ o, r }) => (!cli || o.cliente_id === cli) && (!quem || r.feitoPorId === quem || r.enviadoPorId === quem) && (so !== 'enviados' || r.enviadoEm))
    .sort((a, b) => new Date(b.r.enviadoEm || b.r.feitoEm) - new Date(a.r.enviadoEm || a.r.feitoEm));

  const resFiltrados = new Map(linhas.map(({ o, r }) => [o.id, r]));
  const pessoas = contarPorPessoa(resFiltrados);

  const url = (extra) => {
    const q = new URLSearchParams();
    if (personalizado && !extra.p) { q.set('de', de); q.set('ate', ate); } else q.set('p', extra.p || p);
    const u = 'u' in extra ? extra.u : quem; const c = 'c' in extra ? extra.c : cli; const s = 'so' in extra ? extra.so : so;
    if (u) q.set('u', u); if (c) q.set('c', c); if (s) q.set('so', s);
    return `/master/enviados?${q}`;
  };

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <PageHeader titulo="Orçamentos feitos e enviados" subtitulo={`${de === ate ? dm(de) : `${dm(de)} a ${dm(ate)}`}, e quem fez cada um`} />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mb-4">
        <Filtros className="" rotulo="Quando" itens={PERIODOS.map(([v, l]) => [url({ p: v }), l, !personalizado && p === v])} />
        <Filtros className="" rotulo="Mostrar" itens={[[url({ so: '' }), 'Feitos e enviados', !so], [url({ so: 'enviados' }), 'Só enviados', so === 'enviados']]} />
      </div>
      <form className="flex flex-wrap items-end gap-3 text-xs text-marinho/75 mb-8" action="/master/enviados">
        <label>De<input type="date" name="de" defaultValue={de} className="mt-1 block border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho" /></label>
        <label>Até<input type="date" name="ate" defaultValue={ate} className="mt-1 block border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho" /></label>
        <label>Quem fez<select name="u" defaultValue={quem} className="mt-1 block border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho"><option value="">Todos</option>{(equipe || []).map((e) => <option key={e.id} value={e.id}>{e.nome_completo}</option>)}</select></label>
        <label>Imobiliária<select name="c" defaultValue={cli} className="mt-1 block max-w-[16rem] border border-linha-forte rounded-lg px-3 py-2 bg-white text-sm text-marinho"><option value="">Todas</option>{(clientes || []).map((c) => <option key={c.id} value={c.id}>{c.nome_empresa}</option>)}</select></label>
        {so && <input type="hidden" name="so" value={so} />}
        <button className="btn btn-secundario">Filtrar</button>
      </form>

      <Grupo titulo="Por pessoa" qtd={pessoas.length}>
        {pessoas.map((x) => <Linha key={x.id} titulo={x.nome || 'Não registrado'} info={`${x.feitos} feito(s)`} valor={`${x.enviados} enviado(s)`} />)}
      </Grupo>

      {linhas.length === 0 && <Vazio>Nenhum orçamento feito ou enviado neste período com esses filtros.</Vazio>}
      {[['Feitos, ainda não enviados', linhas.filter(({ r }) => !r.enviadoEm)], ['Enviados', linhas.filter(({ r }) => r.enviadoEm)]].map(([titulo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.reduce((x, l) => x + l.total, 0)}>
          {ls.map(({ o, r, total }) => (
            <Linha key={o.id} href={`/master/orcamentos/${o.id}`} titulo={o.endereco || o.numero} sub={`${o.numero}, ${o.clientes?.nome_empresa || ''}`}
              quem={<><span className="block">Feito por {r.feitoPor || 'não registrado'}, {fmtDataHoraSP(r.feitoEm)}</span>{r.enviadoEm && <span className="block">Enviado por {r.enviadoPor || 'não registrado'}, {fmtDataHoraSP(r.enviadoEm)}</span>}</>}
              info={<StatusTag status={o.status} />} valor={fmtBRL(total)} />
          ))}
        </Grupo>
      ))}
      <p className="text-xs text-marinho/75 mt-3">“Feito” = alguém gerou o PDF do orçamento; “Enviado” = enviou por e-mail. Horários de Brasília. A semana vai de segunda a domingo.</p>
    </AppShell>
  );
}
