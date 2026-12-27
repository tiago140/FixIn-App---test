import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { limparTermoBusca, padraoBusca, juntarUnicos } from '@/lib/busca';

export const dynamic = 'force-dynamic';

const LIMITE = 5;
const STATUS_ROTULO = { pendente: 'Pendente', em_preparacao: 'Em preparação', enviado: 'Enviado', aprovado: 'Aprovado', rejeitado: 'Recusado', em_execucao: 'Em execução', finalizado: 'Finalizado' };

// Busca rápida (somente leitura). Nunca devolve valores em R$.
//  - equipe FixIn (master): orçamentos, ordens de serviço, prestadores e imobiliárias
//  - imobiliária: só os orçamentos do próprio cliente, pelas visões *_cliente (o banco já filtra pelo cliente dela)
//  - qualquer outro perfil (prestador etc.): sem acesso
export async function GET(req) {
  const { user, profile, supabase } = await getProfile();
  if (!user || !profile) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  if (profile.role !== 'master' && profile.role !== 'imobiliaria') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });

  const termo = limparTermoBusca(new URL(req.url).searchParams.get('q'));
  if (termo.length < 2) return NextResponse.json({ grupos: [] });
  const padrao = padraoBusca(termo);
  const grupos = [];

  if (profile.role === 'imobiliaria') {
    const colunas = 'id, numero, endereco, status, nome_cliente_final';
    const buscas = await Promise.all(['numero', 'endereco', 'nome_cliente_final'].map((c) =>
      supabase.from('orcamentos_cliente').select(colunas).ilike(c, padrao).order('criado_em', { ascending: false }).limit(LIMITE)));
    const orc = juntarUnicos(buscas.map((b) => b.data), LIMITE);
    if (orc.length) grupos.push({ titulo: 'Orçamentos', itens: orc.map((o) => ({ id: o.id, titulo: `${o.numero} · ${o.endereco || 'sem endereço'}`, sub: STATUS_ROTULO[o.status] || o.status, href: `/imobiliaria/orcamentos/${o.id}` })) });
    return NextResponse.json({ grupos });
  }

  // equipe FixIn
  const [cliQ, prestQ] = await Promise.all([
    supabase.from('clientes').select('id, nome_empresa, nome').or(`nome_empresa.ilike.${padrao},nome.ilike.${padrao}`).limit(LIMITE),
    supabase.from('prestadores').select('id, nome, areas, ativo').ilike('nome', padrao).limit(LIMITE),
  ]);
  const idsCli = (cliQ.data || []).map((c) => c.id);
  const colsOrc = 'id, numero, endereco, status';
  const filtroOrc = ['numero', 'endereco', 'nome_cliente_final', 'numero_contrato'].map((c) => supabase.from('orcamentos').select(colsOrc).ilike(c, padrao).order('criado_em', { ascending: false }).limit(LIMITE));
  if (idsCli.length) filtroOrc.push(supabase.from('orcamentos').select(colsOrc).in('cliente_id', idsCli).order('criado_em', { ascending: false }).limit(LIMITE));
  const [orcRes, osRes] = await Promise.all([
    Promise.all(filtroOrc),
    Promise.all(['numero', 'endereco', 'descricao'].map((c) => supabase.from('ordens_servico').select('id, numero, endereco, status').ilike(c, padrao).order('criado_em', { ascending: false }).limit(LIMITE))),
  ]);

  const orc = juntarUnicos(orcRes.map((b) => b.data), LIMITE);
  if (orc.length) grupos.push({ titulo: 'Orçamentos', itens: orc.map((o) => ({ id: o.id, titulo: `${o.numero} · ${o.endereco || 'sem endereço'}`, sub: STATUS_ROTULO[o.status] || o.status, href: `/master/orcamentos/${o.id}` })) });
  const os = juntarUnicos(osRes.map((b) => b.data), LIMITE);
  if (os.length) grupos.push({ titulo: 'Ordens de serviço', itens: os.map((o) => ({ id: o.id, titulo: `${o.numero || 'OS'} · ${o.endereco || 'sem endereço'}`, sub: String(o.status || '').replace(/_/g, ' '), href: `/master/ordens/${o.id}` })) });
  const prest = prestQ.data || [];
  if (prest.length) grupos.push({ titulo: 'Prestadores', itens: prest.map((p) => ({ id: p.id, titulo: p.nome, sub: [(p.areas || []).slice(0, 3).join(' · '), p.ativo === false ? 'inativo' : ''].filter(Boolean).join(' · '), href: `/master/prestadores/${p.id}` })) });
  const cli = cliQ.data || [];
  if (cli.length) grupos.push({ titulo: 'Imobiliárias', itens: cli.map((c) => ({ id: c.id, titulo: c.nome_empresa, sub: c.nome || '', href: `/master/clientes/${c.id}` })) });
  return NextResponse.json({ grupos });
}
