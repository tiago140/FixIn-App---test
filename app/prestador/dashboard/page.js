import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { KeyRound, MapPin, MessageCircle } from 'lucide-react';
import { PRESTADOR_TABS } from '@/lib/navTabs';
import { acaoPrestador, cadastroCompleto, paraFazer, proximoPassoOS, situacaoPrazo } from '@/lib/etapasObra';
import { inteiro } from '@/components/Quadros';
import { fmtBRL } from '@/lib/format';

export const dynamic = 'force-dynamic';

const WHATS = 'https://wa.me/5515996540710?text=';

// Um serviço que espera por ele: onde é, até quando, quanto vale e um botão só. O primeiro vem grande.
function Servico({ o, grande }) {
  const [botao, parte] = acaoPrestador(o.status, o.temNota);
  const pz = situacaoPrazo(o.prazo_em, o.status);
  const href = `/prestador/ordens/${o.id}${parte}`;
  return (
    <li className={`rounded-xl border bg-white p-4 text-marinho ${grande ? 'border-verde border-2' : 'border-linha'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/prestador/ordens/${o.id}`} className={`block font-semibold break-words ${grande ? 'text-lg leading-snug' : 'text-sm'}`}>{o.endereco}</Link>
          <div className="text-xs text-marinho/75 mt-0.5">{o.numero}{pz && <>, <span className={pz.cor === 'erro' ? 'text-erro font-semibold' : pz.cor === 'alerta' ? 'text-alerta font-semibold' : ''}>{pz.texto.toLowerCase()}</span></>}</div>
        </div>
        {o.total > 0 && <b className="font-semibold tabular-nums whitespace-nowrap">{fmtBRL(o.total)}</b>}
      </div>
      {o.status === 'reprovada' && o.reprovacao_motivo && <p className="text-sm text-erro mt-2">Ajustar: {o.reprovacao_motivo}</p>}
      {grande && <p className="text-sm mt-2">{proximoPassoOS(o.status)}</p>}
      {grande && o.chaves && <p className="text-sm mt-2 flex gap-2"><KeyRound size={16} className="shrink-0 mt-0.5" aria-hidden="true" /><span><b className="font-semibold">Chaves:</b> {o.chaves}</span></p>}
      <Link href={href} className={`btn ${grande ? 'btn-primario !flex !py-3.5 !text-base' : 'btn-secundario !flex !py-2.5'} justify-center w-full mt-3`}>{botao}</Link>
      {grande && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(o.endereco)}&travelmode=driving`} target="_blank" rel="noreferrer" className="btn btn-secundario !flex justify-center"><MapPin size={16} aria-hidden="true" /> Como chegar</a>
          <a href={WHATS + encodeURIComponent(`Olá, é sobre a ordem ${o.numero}, ${o.endereco}.`)} target="_blank" rel="noreferrer" className="btn btn-secundario !flex justify-center"><MessageCircle size={16} aria-hidden="true" /> Falar</a>
        </div>
      )}
    </li>
  );
}

// Início do prestador: o dinheiro em uma linha e, logo abaixo, o que fazer. O resto fica no menu.
export function PainelPrestadorView({ profile, todas, fin, cadastro = { pct: 100, faltam: [] }, semPixComOrdemAprovada = false }) {
  const fazer = paraFazer(todas);
  const comFixin = todas.filter((o) => ['orcada', 'aplicada', 'conclusao_pendente'].includes(o.status)).length;
  const primeiro = (profile.nome_completo || '').split(' ')[0];
  const valores = [['Aprovado, a receber', fin.aReceber, 'text-verde'], ['Em serviço', fin.emExecucao, ''], ['Já recebido', fin.recebido, '']];
  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-marinho">Olá, {primeiro}</h1>
        <Link href="/prestador/financeiro" aria-label="Ver o meu dinheiro" className="grid grid-cols-3 rounded-xl border border-linha bg-white divide-x divide-linha">
          {valores.map(([nome, v, cor]) => <span key={nome} className="p-3 sm:p-4 min-w-0 text-marinho"><span className="block text-xs text-marinho/75 min-h-[2rem]">{nome}</span><b className={`block text-base sm:text-xl font-semibold tabular-nums ${cor}`}>{inteiro(v)}</b></span>)}
        </Link>
        {semPixComOrdemAprovada ? <Link href="/prestador/dados" className="block rounded-xl border border-erro/40 bg-erro/10 p-4 text-sm"><b className="text-erro">Cadastre sua chave Pix para receber.</b> Você tem serviço aprovado e sem ela não conseguimos pagar.</Link>
          : cadastro.pct < 100 && <Link href="/prestador/dados" className="block rounded-xl border border-alerta/40 bg-alerta/10 p-4 text-sm"><b>Complete seu cadastro para receber.</b> Falta: {cadastro.faltam.join(', ')}.</Link>}
        <section aria-label="Para fazer">
          <h2 className="text-sm font-semibold text-marinho mb-2">{fazer.length ? `Para fazer: ${fazer.length}` : 'Nada para fazer agora'}</h2>
          {fazer.length ? <ul className="space-y-3">{fazer.slice(0, 6).map((o, i) => <Servico key={o.id} o={o} grande={i === 0} />)}</ul>
            : <p className="text-sm text-marinho/75">Quando a FixIn enviar um serviço, ele aparece aqui.</p>}
          {fazer.length > 6 && <Link href="/prestador/ordens" className="block mt-3 text-sm font-semibold text-marinho underline">Ver os outros {fazer.length - 6}</Link>}
          {comFixin > 0 && <Link href="/prestador/ordens" className="block mt-3 text-sm text-marinho underline">{comFixin} {comFixin > 1 ? 'serviços estão' : 'serviço está'} com a FixIn, aguarde</Link>}
        </section>
      </div>
    </AppShell>
  );
}

export default async function PrestadorDashboard() {
  const { profile, supabase } = await getProfile();
  const [{ data: ordens }, { data: itens }, { data: pags }, { data: notas }, { data: prest }] = await Promise.all([
    supabase.from('ordens_servico').select('id, numero, endereco, status, criado_em, prazo_em, chaves, reprovacao_motivo').order('criado_em', { ascending: false }).limit(200),
    supabase.from('os_itens').select('os_id, mo, ma'),
    supabase.from('pagamentos_prestador').select('os_id, valor, status'),
    supabase.from('os_notas').select('os_id'),
    supabase.from('prestadores').select('telefone, tipo_pessoa, cpf, cnpj, pix_chave, banco, agencia, conta').eq('id', profile.prestador_id).maybeSingle(),
  ]);
  const totalDe = (id) => (itens || []).filter((i) => i.os_id === id).reduce((s, i) => s + Number(i.mo || 0) + Number(i.ma || 0), 0);
  const todas = (ordens || []).map((o) => ({ ...o, total: totalDe(o.id), temNota: (notas || []).some((n) => n.os_id === o.id) }));
  const ok = (p) => (p.status || 'confirmado') === 'confirmado';
  const pagoDe = (id) => (pags || []).filter((p) => p.os_id === id && ok(p)).reduce((s, p) => s + Number(p.valor), 0);
  const fin = {
    aReceber: todas.filter((o) => o.status === 'aprovada').reduce((s, o) => s + Math.max(0, totalDe(o.id) - pagoDe(o.id)), 0),
    recebido: (pags || []).filter(ok).reduce((s, p) => s + Number(p.valor), 0),
    emExecucao: todas.filter((o) => ['em_execucao', 'reprovada', 'conclusao_pendente'].includes(o.status)).reduce((s, o) => s + totalDe(o.id), 0),
  };
  const cadastro = cadastroCompleto(prest);
  const semPix = !String(prest?.pix_chave || '').trim() && todas.some((o) => ['aprovada', 'conclusao_pendente'].includes(o.status));
  return <PainelPrestadorView profile={profile} todas={todas} fin={fin} cadastro={cadastro} semPixComOrdemAprovada={semPix} />;
}
