import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import ControleTabela from '@/components/ControleTabela';
import { MASTER_TABS } from '@/lib/navTabs';
import { calcularTotalComMargem } from '@/lib/format';
import { decisaoDoOrcamento } from '@/lib/linhaTempoOrcamento';

export const dynamic = 'force-dynamic';

export default async function ControlePage() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');

  const { data: orcamentos } = await supabase
    .from('orcamentos')
    .select('id, numero, endereco, status, numero_contrato, data_deposito, data_inicio, comissao_percentual, comissao_equipe_percentual, aprovado_em, aprovado_por_nome, margem_percentual, acrescimo, clientes(nome_empresa), prestadores(nome), orcamento_itens(mo, ma)')
    .order('criado_em', { ascending: false })
    .limit(2000);

  // quem aprovou ou recusou cada orçamento (registro do cliente ou mudança feita pela FixIn)
  const { data: auditoria } = await supabase.from('auditoria').select('acao, detalhe, alvo_id, autor_nome, autor_role, criado_em').eq('alvo_tipo', 'orcamento').in('acao', ['Aprovou o orçamento', 'Recusou o orçamento', 'Mudou status']).limit(5000);
  const audPorOrc = new Map();
  for (const a of auditoria || []) { if (!audPorOrc.has(a.alvo_id)) audPorOrc.set(a.alvo_id, []); audPorOrc.get(a.alvo_id).push(a); }

  const linhas = (orcamentos || []).map((o) => {
    const total = calcularTotalComMargem(o.orcamento_itens, o.margem_percentual, o.acrescimo);
    const comissao = o.comissao_percentual != null ? Number(o.comissao_percentual) : 10;
    const valorImob = (total * comissao) / 100;
    const comissaoEquipe = o.comissao_equipe_percentual != null ? Number(o.comissao_equipe_percentual) : 10;
    const dec = ['aprovado', 'em_execucao', 'finalizado', 'rejeitado'].includes(o.status) ? decisaoDoOrcamento(o, audPorOrc.get(o.id) || []) : null;
    return {
      id: o.id,
      cliente: o.clientes?.nome_empresa || '',
      numero_contrato: o.numero_contrato,
      endereco: o.endereco,
      temItens: (o.orcamento_itens || []).length > 0,
      status: o.status,
      data_deposito: o.data_deposito,
      total,
      comissao,
      valorImob,
      valorPrest: total - valorImob,
      comissaoEquipe,
      valorEquipe: (Math.max(0, total - (o.orcamento_itens || []).reduce((a, it) => a + (Number(it.mo) || 0) + (Number(it.ma) || 0), 0) - valorImob) * comissaoEquipe) / 100,
      decididoPor: dec?.quem ? `${dec.quem}${dec.papel ? ` (${dec.papel})` : ''}` : '',
      decididoEm: dec?.quando || null,
      prestador: o.prestadores?.nome || '',
      data_inicio: o.data_inicio,
    };
  });

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard" fullWidth>
      <PageHeader
        titulo="Controle"
        subtitulo="Visão em planilha, no mesmo formato do seu controle de manutenção"
      />
      <ControleTabela linhas={linhas} role="master" podeEditar />
    </AppShell>
  );
}
