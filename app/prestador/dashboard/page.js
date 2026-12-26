import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import StatusOS from '@/components/StatusOS';
import { PRESTADOR_TABS } from '@/lib/navTabs';
import { ORIGEM_OS } from '@/lib/ordensStatus';
import { situacaoPrazo, cadastroCompleto } from '@/lib/etapasObra';
import { Conta } from '@/components/financeiro/Financeiro';
import { Grupo, Linha, Vazio } from '@/components/Lista';

export const dynamic = 'force-dynamic';

export function PainelPrestadorView({ profile, todas, fin, cadastro = { pct: 100, faltam: [] }, semPixComOrdemAprovada = false }) {
  const conta = (...s) => todas.filter((o) => s.includes(o.status)).length;
  const agir = todas.filter((o) => ['enviada', 'aceita', 'reprovada', 'em_execucao'].includes(o.status));
  const primeiro = (profile.nome_completo || '').split(' ')[0];
  const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <PageHeader titulo={`Olá, ${primeiro}`} subtitulo="Suas ordens de serviço com a FixIn" />
      {semPixComOrdemAprovada && <Link href="/prestador/dados" className="block rounded-xl border border-erro/40 bg-erro/10 p-4 mb-4 text-sm"><b className="text-erro">Você tem serviço aprovado, mas ainda não cadastrou a chave Pix.</b> Sem ela não conseguimos pagar. Toque para cadastrar.</Link>}
      {cadastro.pct < 100 && <Link href="/prestador/dados" className="block border-b border-linha pb-5 mb-7"><div className="flex items-center justify-between text-sm"><b>Complete seu cadastro para receber</b><span className="font-mono">{cadastro.pct}%</span></div><div className="h-2 rounded-full bg-linha mt-2 overflow-hidden"><div className="h-full bg-sucesso" style={{ width: `${cadastro.pct}%` }} /></div><p className="text-xs text-marinho/75 mt-2">Falta: {cadastro.faltam.join(', ')}.</p></Link>}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-x-14 items-start">
        <div className="min-w-0">
          {!agir.length && <Vazio>Tudo em dia. Quando a FixIn enviar uma nova ordem, ela aparece aqui e chega no seu e-mail.</Vazio>}
          <Grupo titulo="Precisa da sua ação" qtd={agir.length}>
            {agir.map((o) => {
              const pz = situacaoPrazo(o.prazo_em, o.status);
              return (
                <Linha key={o.id} href={`/prestador/ordens/${o.id}`} titulo={o.endereco} sub={`${o.numero}, ${ORIGEM_OS[o.origem]}`}
                  info={<><StatusOS status={o.status} />{pz && <span className={`block text-xs ${pz.cor === 'erro' ? 'text-erro' : pz.cor === 'alerta' ? 'text-alerta' : ''}`}>{pz.texto}</span>}</>}>
                  {o.status === 'reprovada' && o.reprovacao_motivo && <p className="pb-3 text-sm text-erro">Ajustar: {o.reprovacao_motivo}</p>}
                </Linha>
              );
            })}
          </Grupo>
          <Grupo titulo="Suas ordens" qtd={todas.length}>
            {[
              ['Para aceitar', 'Aceite ou recuse', conta('enviada'), '?status=enviada'],
              ['Enviar valores', 'Mão de obra e material', conta('aceita'), '?status=aceita'],
              ['Em execução', 'Faça e envie as fotos (inclui refazer)', conta('em_execucao', 'reprovada'), '?status=em_execucao'],
              ['Com a FixIn', 'Valores ou fotos em conferência', conta('orcada', 'aplicada', 'conclusao_pendente'), ''],
              ['Concluídas', 'Aprovadas e pagas', conta('aprovada', 'paga'), '?status=aprovada'],
            ].map(([titulo, sub, qtd, q]) => <Linha key={titulo} href={`/prestador/ordens${q}`} titulo={titulo} sub={sub} valor={`${qtd}`} />)}
          </Grupo>
        </div>
        <section>
          <h2 className="text-sm font-semibold text-marinho mb-2">Seu dinheiro</h2>
          <Conta linhas={[{ nome: 'A receber', nota: 'aprovado, ainda não pago', valor: fin.aReceber }, { nome: 'Em execução', nota: 'serviços em andamento', valor: fin.emExecucao }]} total={{ nome: 'Ainda por receber', valor: fin.aReceber + fin.emExecucao }} />
          <dl className="mt-5 space-y-3 text-sm text-marinho">
            <div className="flex justify-between gap-4"><dt>Já recebido<span className="block text-xs text-marinho/75">{fin.processando > 0 ? `${brl(fin.processando)} em processamento` : 'com comprovante'}</span></dt><dd className="tabular-nums whitespace-nowrap">{brl(fin.recebido)}</dd></div>
            <div className="flex justify-between gap-4"><dt>Notas fiscais<span className="block text-xs text-marinho/75">{fin.semNota ? 'anexe para receber' : 'nada pendente'}</span></dt><dd className={fin.semNota ? 'font-semibold text-erro' : ''}>{fin.semNota ? `${fin.semNota} pendente${fin.semNota > 1 ? 's' : ''}` : 'Em dia'}</dd></div>
          </dl>
          <Link href="/prestador/financeiro" className="inline-block mt-4 text-sm underline">Abrir meu financeiro</Link>
        </section>
      </div>
    </AppShell>
  );
}

export default async function PrestadorDashboard() {
  const { profile, supabase } = await getProfile();
  const [{ data: ordens }, { data: itens }, { data: pags }, { data: notas }, { data: prest }] = await Promise.all([
    supabase.from('ordens_servico').select('id, numero, endereco, origem, status, criado_em, prazo_em, reprovacao_motivo').order('criado_em', { ascending: false }).limit(200),
    supabase.from('os_itens').select('os_id, mo, ma'),
    supabase.from('pagamentos_prestador').select('os_id, valor, status'),
    supabase.from('os_notas').select('os_id'),
    supabase.from('prestadores').select('telefone, tipo_pessoa, cpf, cnpj, pix_chave, banco, agencia, conta').eq('id', profile.prestador_id).maybeSingle(),
  ]);
  const todas = ordens || [];
  const totalDe = (id) => (itens || []).filter((i) => i.os_id === id).reduce((s, i) => s + Number(i.mo || 0) + Number(i.ma || 0), 0);
  const ok = (p) => (p.status || 'confirmado') === 'confirmado';
  const pagoDe = (id) => (pags || []).filter((p) => p.os_id === id && ok(p)).reduce((s, p) => s + Number(p.valor), 0);
  const fin = {
    aReceber: todas.filter((o) => o.status === 'aprovada').reduce((s, o) => s + Math.max(0, totalDe(o.id) - pagoDe(o.id)), 0),
    recebido: (pags || []).filter(ok).reduce((s, p) => s + Number(p.valor), 0),
    processando: (pags || []).filter((p) => p.status === 'processando').reduce((s, p) => s + Number(p.valor), 0),
    emExecucao: todas.filter((o) => ['em_execucao', 'reprovada', 'conclusao_pendente'].includes(o.status)).reduce((s, o) => s + totalDe(o.id), 0),
    semNota: todas.filter((o) => ['conclusao_pendente', 'aprovada', 'paga'].includes(o.status) && !(notas || []).some((n) => n.os_id === o.id)).length,
  };
  const cadastro = cadastroCompleto(prest);
  const semPix = !String(prest?.pix_chave || '').trim() && todas.some((o) => ['aprovada', 'conclusao_pendente'].includes(o.status));
  return <PainelPrestadorView profile={profile} todas={todas} fin={fin} cadastro={cadastro} semPixComOrdemAprovada={semPix} />;
}
