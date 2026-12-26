import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { imobiliariaTabs } from '@/lib/navTabs';
import { veValores } from '@/lib/permissoes';
import { Conta } from '@/components/financeiro/Financeiro';
import { fmtBRL } from '@/lib/format';
import { ESTAGIOS_APROVADO } from '@/lib/painel';

export const dynamic = 'force-dynamic';

const num = (v) => (v == null ? null : Number(v));

export default async function ImobiliariaFinanceiro() {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role === 'master') redirect('/master/dashboard');
  // O operacional não vê valores em R$, então esta tela não existe para ele.
  if (!veValores(profile)) redirect('/imobiliaria/dashboard');

  const { data: linhas } = await supabase.from('orcamentos_cliente').select('*').order('criado_em', { ascending: false });
  const todos = (linhas || []).map((o) => ({ ...o, total: num(o.total), valor_pago: num(o.valor_pago), valor_pendente: num(o.valor_pendente) }));
  const aguardando = todos.filter((o) => o.status === 'enviado');
  const aprovados = todos.filter((o) => ESTAGIOS_APROVADO.includes(o.status));
  const totalAprovado = aprovados.reduce((a, o) => a + (o.total || 0), 0);
  const totalPago = aprovados.reduce((a, o) => a + (o.valor_pago || 0), 0);
  const totalFalta = aprovados.reduce((a, o) => a + (o.valor_pendente || 0), 0);

  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <PageHeader icone="financeiro" titulo="Financeiro" etiqueta={profile.empresa} subtitulo="Situação dos seus orçamentos" />

      <div className="max-w-sm mb-10">
        <Conta linhas={[{ nome: 'Aprovado', valor: totalAprovado, nota: aguardando.length > 0 && `mais ${aguardando.length} aguardando sua aprovação` }, { nome: 'Já pago', valor: -totalPago }]} total={{ nome: 'Falta pagar', valor: totalFalta }} />
      </div>

      <h2 className="text-sm font-semibold text-marinho border-b border-marinho pb-2">Orçamentos aprovados</h2>
      {aprovados.length === 0 ? (
        <p className="p-10 text-center text-sm text-marinho/75">Nenhum orçamento aprovado ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="[&_tr>*:first-child]:pl-0 [&_tr>*:last-child]:pr-0 w-full text-sm">
            <thead><tr className="text-left text-xs text-marinho/75 border-b border-linha">
              <th className="px-4 py-2.5 font-medium">Obra</th><th className="px-3 py-2.5 font-medium text-right">Valor</th><th className="px-3 py-2.5 font-medium text-right">Pago</th><th className="px-3 py-2.5 font-medium text-right">Falta pagar</th><th className="px-4 py-2.5 font-medium">Situação</th>
            </tr></thead>
            <tbody>
              {[...aprovados].sort((a, b) => (b.em_atraso === true) - (a.em_atraso === true) || (b.valor_pendente || 0) - (a.valor_pendente || 0)).map((o) => {
                const [rot, cor] = !(o.valor_pendente > 0) ? ['Pago', 'text-marinho/75'] : o.em_atraso ? ['Em atraso', 'text-erro font-semibold'] : ['Em aberto', 'text-marinho'];
                return (
                  <tr key={o.id} className="relative border-b border-linha last:border-0 hover:bg-papel tabular-nums">
                    <td className="px-4 py-3"><Link href={`/imobiliaria/orcamentos/${o.id}`} className="font-semibold text-marinho after:absolute after:inset-0">{o.endereco || o.numero}</Link><div className="text-xs text-marinho/75">{o.numero}</div></td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{fmtBRL(o.total)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">{o.valor_pago > 0 ? fmtBRL(o.valor_pago) : fmtBRL(0)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap font-semibold">{o.valor_pendente > 0 ? fmtBRL(o.valor_pendente) : fmtBRL(0)}</td>
                    <td className="px-4 py-3"><span className={`whitespace-nowrap ${cor}`}>{rot}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
