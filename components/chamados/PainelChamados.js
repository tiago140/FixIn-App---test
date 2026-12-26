import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { comLinksTemporarios } from '@/lib/chamados';
import { Grupo, Linha, Filtros, Vazio } from '@/components/Lista';
import { STATUS_CHAMADO, PRIORIDADES } from '@/lib/chamadosTextos';
import { fmtDataHoraSP } from '@/lib/format';
import { intervalo, inicioSP, fimSP } from '@/lib/periodos';
import LinkQr from './LinkQr';
import DetalheChamado from './DetalheChamado';

async function MasterLinks({ supabase }) {
  const { data } = await supabase.from('clientes').select('id, nome_empresa, slug_chamados').not('slug_chamados', 'is', null).order('nome_empresa');
  return (
    <details className="mb-7 text-sm">
      <summary className="cursor-pointer text-marinho/75">Links e QR de cada imobiliária</summary>
      <div className="mt-3 space-y-3">{(data || []).map((c) => <LinkQr key={c.id} slug={c.slug_chamados} nome={c.nome_empresa} />)}</div>
    </details>
  );
}

const ORDEM_PRIO = { urgente: 0, alta: 1, normal: 2, baixa: 3 };

// Lista (já filtrada pelas regras do banco: dono vê tudo, imobiliária só os dela).
export async function ListaChamadosPainel({ supabase, base, master, profile, filtro, periodo, quem }) {
  let q = supabase.from('chamados').select('*, clientes(nome_empresa, slug_chamados)').order('atualizado_em', { ascending: false }).limit(300);
  // Por padrão só o que está em andamento; encerrados e "todos" a um clique. Um status exato (?s=aberto) continua funcionando.
  const GRUPOS = { andamento: ['aberto', 'em_analise', 'orcamento', 'aprovado', 'em_execucao'], encerrados: ['concluido', 'cancelado'] };
  const ativo = filtro === 'todos' ? 'todos' : GRUPOS[filtro] ? filtro : STATUS_CHAMADO[filtro] ? filtro : 'andamento';
  if (ativo === 'todos') { /* sem filtro */ } else if (GRUPOS[ativo]) q = q.in('status', GRUPOS[ativo]); else q = q.eq('status', ativo);
  // Equipe: filtro por data de abertura (hoje, ontem, semana, mês) e por quem abriu/atendeu.
  const PER = [['', 'Todo o período'], ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Esta semana'], ['mes', 'Este mês']];
  const per = master && PER.some(([v]) => v && v === periodo) ? periodo : '';
  if (per) { const { de, ate } = intervalo(per); q = q.gte('criado_em', inicioSP(de)).lt('criado_em', fimSP(ate)); }
  const { data } = await q;
  let atendimento = new Map(); let equipe = [];
  if (master && data?.length) {
    const admin = createAdminClient();
    const ids = data.map((c) => c.id);
    const { data: abertos } = await admin.from('auditoria').select('alvo_id, autor_nome').eq('alvo_tipo', 'chamado').eq('acao', 'Chamado aberto internamente').in('alvo_id', ids);
    const { data: msgs } = await admin.from('chamado_mensagens').select('chamado_id, autor_nome, criado_em').eq('autor_tipo', 'fixin').in('chamado_id', ids).order('criado_em');
    for (const a of abertos || []) atendimento.set(a.alvo_id, { ...(atendimento.get(a.alvo_id) || {}), abertoPor: a.autor_nome });
    for (const m of msgs || []) atendimento.set(m.chamado_id, { ...(atendimento.get(m.chamado_id) || {}), respondidoPor: m.autor_nome, respondidoEm: m.criado_em });
    const { data: eq } = await admin.from('profiles').select('nome_completo').eq('role', 'master').eq('ativo', true).order('nome_completo');
    equipe = (eq || []).map((e) => e.nome_completo).filter(Boolean);
  }
  const filtroQuem = master && equipe.includes(quem) ? quem : '';
  const linhas = filtroQuem ? (data || []).filter((c) => { const a = atendimento.get(c.id) || {}; return a.abertoPor === filtroQuem || a.respondidoPor === filtroQuem; }) : (data || []);
  const lista = linhas.slice().sort((a, b) => {
    const fa = ['concluido', 'cancelado'].includes(a.status) ? 1 : 0, fb = ['concluido', 'cancelado'].includes(b.status) ? 1 : 0;
    return fa - fb || (ORDEM_PRIO[a.prioridade] ?? 2) - (ORDEM_PRIO[b.prioridade] ?? 2);
  });

  const url = (x) => {
    const q2 = new URLSearchParams(Object.entries({ s: filtro, p: per, u: filtroQuem, ...x }).filter(([, v]) => v));
    return q2.size ? `${base}?${q2}` : base;
  };

  let slug = null, nome = null;
  if (!master && profile.cliente_id) {
    const { data: cli } = await supabase.from('clientes').select('slug_chamados, nome_empresa').eq('id', profile.cliente_id).maybeSingle();
    slug = cli?.slug_chamados; nome = cli?.nome_empresa;
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mb-6">
        <Filtros className="flex-1" itens={[['andamento', 'Em andamento'], ['encerrados', 'Encerrados'], ['todos', 'Todos'], ...(!GRUPOS[ativo] && ativo !== 'todos' ? [[ativo, STATUS_CHAMADO[ativo]]] : [])].map(([k, r]) => [url({ s: k === 'andamento' ? '' : k }), r, ativo === k])} />
        <Link href={`${base}/novo`} className="btn btn-primario">Novo chamado</Link>
      </div>
      {master && <div className="flex flex-wrap gap-x-6 gap-y-1 mb-4">
        <Filtros className="" rotulo="Aberto em" itens={PER.map(([v, r]) => [url({ p: v }), r, per === v])} />
        {equipe.length > 0 && <Filtros className="" rotulo="Quem atendeu" itens={[['', 'Todos'], ...equipe.map((n) => [n, n.split(' ')[0]])].map(([v, r]) => [url({ u: v }), r, filtroQuem === v])} />}
      </div>}
      {master && <MasterLinks supabase={supabase} />}
      {slug && <LinkQr slug={slug} nome={nome} />}
      {lista.length === 0 && <Vazio>{ativo === 'andamento' && !per && !filtroQuem ? 'Nenhum chamado em andamento. Tudo resolvido.' : 'Nenhum chamado por aqui.'}</Vazio>}
      {Object.keys(STATUS_CHAMADO).map((st) => {
        const ls = lista.filter((c) => c.status === st);
        return (
          <Grupo key={st} titulo={STATUS_CHAMADO[st]} qtd={ls.length}>
            {ls.map((c) => {
              const a = atendimento.get(c.id) || {};
              const equipeTxt = [a.abertoPor && `Aberto por ${a.abertoPor}`, a.respondidoPor && `último atendimento de ${a.respondidoPor}`].filter(Boolean).join(', ');
              return (
                <Linha key={c.id} href={`${base}/${c.id}`} titulo={c.titulo} sub={[c.numero, c.endereco].filter(Boolean).join(', ')}
                  quem={<><span className="block">{c.solicitante_tipo === 'locador' ? 'Locador' : 'Locatário'} {c.solicitante_nome}</span>{master && <span className="block text-xs">{[c.clientes?.nome_empresa, equipeTxt].filter(Boolean).join('. ')}</span>}</>}
                  info={`Atualizado ${fmtDataHoraSP(c.atualizado_em)}`} valor={['alta', 'urgente'].includes(c.prioridade) ? <span className="text-erro">{PRIORIDADES[c.prioridade]}</span> : ''} />
              );
            })}
          </Grupo>
        );
      })}
    </div>
  );
}

export async function DetalheChamadoPainel({ supabase, id, master, orcamentoHref, podeExcluir = false }) {
  const { data: c } = await supabase.from('chamados').select('*, clientes(nome_empresa)').eq('id', id).maybeSingle();
  if (!c) return null;
  const { data: msgs } = await supabase.from('chamado_mensagens').select('*').eq('chamado_id', id).order('criado_em');
  const mensagens = await comLinksTemporarios(createAdminClient(), msgs); // só chega aqui depois do banco confirmar que o chamado é visível para este usuário
  return <DetalheChamado chamado={c} mensagens={mensagens} meuTipo={master ? 'fixin' : 'imobiliaria'} orcamentoHref={orcamentoHref} podeExcluir={podeExcluir} empresa={master ? c.clientes?.nome_empresa : null} />;
}
