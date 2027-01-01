import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import AbrirContaAsaas from '@/components/AbrirContaAsaas';
import { contaPrestadorAtiva } from '@/lib/contaAsaas';
import { PRESTADOR_TABS } from '@/lib/navTabs';

export const dynamic = 'force-dynamic';

const PASSOS = ['Confirme seus dados', 'Crie a senha pelo e-mail do Asaas', 'Envie documento e selfie no Asaas', 'Crie sua chave Pix no Asaas e coloque no Cadastro'];

// Abertura da conta Asaas, opcional: o pagamento da FixIn continua indo para a chave Pix do cadastro.
export default async function PrestadorConta() {
  const { profile, supabase } = await getProfile();
  if (!contaPrestadorAtiva()) redirect('/prestador/dados');
  const { data: p } = await supabase.from('prestadores').select('nome, email, telefone, tipo_pessoa, cpf, cnpj, asaas_wallet_id').eq('id', profile.prestador_id).maybeSingle();
  const aberta = !!p?.asaas_wallet_id, atual = aberta ? 1 : 0;
  return (
    <AppShell profile={profile} tabs={PRESTADOR_TABS} homeHref="/prestador/dashboard">
      <div className="max-w-2xl space-y-5 text-marinho">
        <div>
          <h1 className="text-xl font-bold">{aberta ? 'Conta Asaas criada' : 'Abra sua conta Asaas'}</h1>
          <p className="text-sm text-marinho/75 mt-1">{aberta ? 'Agora siga pelo e-mail do Asaas. Até você trocar a chave Pix no Cadastro, a FixIn paga na chave atual.' : 'É opcional. Se você já recebe por Pix em outro banco, não precisa.'}</p>
        </div>
        <ol className="space-y-2 text-sm">
          {PASSOS.map((t, i) => <li key={t} aria-current={i === atual ? 'step' : undefined} className="flex items-center gap-3"><span className={`w-7 h-7 shrink-0 rounded-full text-xs font-bold flex items-center justify-center ${i < atual ? 'bg-sucesso text-white' : i === atual ? 'bg-marinho text-white' : 'border border-linha-forte text-marinho/75'}`}>{i < atual ? '✓' : i + 1}</span><span className={i === atual ? 'font-semibold' : 'text-marinho/75'}>{t}</span></li>)}
        </ol>
        {p && !aberta && <><p className="text-sm">{p.nome}, {(p.tipo_pessoa === 'pj' ? p.cnpj : p.cpf) || 'sem CPF ou CNPJ'}, {p.email || 'sem e-mail'}, {p.telefone || 'sem celular'}. <Link href="/prestador/dados" className="underline font-semibold">Corrigir</Link></p><AbrirContaAsaas pj={p.tipo_pessoa === 'pj'} /></>}
        {aberta && <Link href="/prestador/dados" className="btn btn-primario !flex justify-center w-full !py-3.5 !text-base">Atualizar minha chave Pix</Link>}
      </div>
    </AppShell>
  );
}
