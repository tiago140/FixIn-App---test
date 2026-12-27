import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import StatusOS from '@/components/StatusOS';
import { PRESTADOR_TABS } from '@/lib/navTabs';
import { ORIGEM_OS } from '@/lib/ordensStatus';
import { situacaoPrazo, cadastroCompleto } from '@/lib/etapasObra';
import NumerosPrestador from '@/components/NumerosPrestador';
import { Quadro } from '@/components/Quadros';
import { Grupo, Linha, Vazio } from '@/components/Lista';

export const dynamic = 'force-dynamic';

export function PainelPrestadorView({ profile, todas, fin, cadastro = { pct: 100, faltam: [] }, semPixComOrdemAprovada = false }) {
  const conta = (...s) => todas.filter((o) => s.includes(o.status)).length;
  const agir = todas.filter((o) => ['enviada', 'aceita', 'reprovada', 'em_execucao'].includes(o.status));
  const primeiro = (profile.nome_completo || '').split(' ')[0];
  const etapas = [
    ['Para aceitar', conta('enviada'), '?status=enviada', 'var(--v2)'],
    ['Enviar valores', conta('aceita'), '?status=aceita', 'var(--v2)'],
    ['Em execução', conta('em_execucao', 'reprovada'), '?status=em_execucao', 'var(--v1)'],
    ['Com a FixIn', conta('orcada', 'aplicada', 'conclusao_pendente'), '', 'var(--v4)'],
    ['Concluídas', conta('aprovada', 'paga'), '?status=aprovada', 'var(--v3)'],
  ];
  const maior = Math.max(1, ...etapas.map((e) => e[1]));
  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <PageHeader titulo={`Olá, ${primeiro}`} subtitulo="Suas ordens de serviço com a FixIn" />
      {semPixComOrdemAprovada && <Link href="/prestador/dados" className="block rounded-xl border border-erro/40 bg-erro/10 p-4 mb-4 text-sm"><b className="text-erro">Você tem serviço aprovado, mas ainda não cadastrou a chave Pix.</b> Sem ela não conseguimos pagar. Toque para cadastrar.</Link>}
      {cadastro.pct < 100 && <Link href="/prestador/dados" className="block border-b border-linha pb-5 mb-7"><div className="flex items-center justify-between text-sm"><b>Complete seu cadastro para receber</b><span className="font-mono">{cadastro.pct}%</span></div><div className="h-2 rounded-full bg-linha mt-2 overflow-hidden"><div className="h-full bg-sucesso" style={{ width: `${cadastro.pct}%` }} /></div><p className="text-xs text-marinho/75 mt-2">Falta: {cadastro.faltam.join(', ')}.</p></Link>}
      <NumerosPrestador fin={fin} />
      <Quadro titulo="Suas ordens por etapa" sub="clique numa coluna para ver as ordens" className="mb-9">
        <ul className="flex gap-2 sm:gap-6 text-center text-xs sm:text-sm text-marinho">
          {etapas.map(([nome, qtd, q, cor]) => (
            <li key={nome} className="flex-1 min-w-0">
              <Link href={`/prestador/ordens${q}`} aria-label={`${nome}: ${qtd}`} className="block rounded-lg hover:bg-marinho/5 pt-1 pb-2">
                <span className="h-36 flex flex-col justify-end items-center"><b className="text-xl font-semibold tabular-nums mb-1">{qtd}</b><span aria-hidden="true" className="w-full max-w-[72px] rounded-t-md" style={{ height: `max(3px, ${(qtd / maior) * 70}%)`, background: qtd ? cor : 'var(--p-trilho)' }} /></span>
                <span className="block pt-2 leading-tight">{nome}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Quadro>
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
  const precisamNota = todas.filter((o) => ['conclusao_pendente', 'aprovada', 'paga'].includes(o.status));
  const comNota = precisamNota.filter((o) => (notas || []).some((n) => n.os_id === o.id)).length;
  const fin = {
    aReceber: todas.filter((o) => o.status === 'aprovada').reduce((s, o) => s + Math.max(0, totalDe(o.id) - pagoDe(o.id)), 0),
    recebido: (pags || []).filter(ok).reduce((s, p) => s + Number(p.valor), 0),
    processando: (pags || []).filter((p) => p.status === 'processando').reduce((s, p) => s + Number(p.valor), 0),
    emExecucao: todas.filter((o) => ['em_execucao', 'reprovada', 'conclusao_pendente'].includes(o.status)).reduce((s, o) => s + totalDe(o.id), 0),
    comNota, semNota: precisamNota.length - comNota,
  };
  const cadastro = cadastroCompleto(prest);
  const semPix = !String(prest?.pix_chave || '').trim() && todas.some((o) => ['aprovada', 'conclusao_pendente'].includes(o.status));
  return <PainelPrestadorView profile={profile} todas={todas} fin={fin} cadastro={cadastro} semPixComOrdemAprovada={semPix} />;
}
