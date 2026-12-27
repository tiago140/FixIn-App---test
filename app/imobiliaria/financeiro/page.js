import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import { imobiliariaTabs } from '@/lib/navTabs';
import { veValores } from '@/lib/permissoes';
import { CheckCircle2 } from 'lucide-react';
import { BarrasEmPartes, Espera, Falta, inteiro, Medidor, Numero, Quadro } from '@/components/Quadros';
import { fmtBRL } from '@/lib/format';
import { ESTAGIOS_APROVADO, visaoDoTodo } from '@/lib/painel';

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
  const v = visaoDoTodo(todos);
  const aprovados = todos.filter((o) => ESTAGIOS_APROVADO.includes(o.status));
  const totalAprovado = aprovados.reduce((a, o) => a + (o.total || 0), 0);
  const totalPago = aprovados.reduce((a, o) => a + (o.valor_pago || 0), 0);
  const totalFalta = aprovados.reduce((a, o) => a + (o.valor_pendente || 0), 0);

  const abertos = aprovados.filter((o) => o.valor_pendente > 0).sort((a, b) => b.valor_pendente - a.valor_pendente);

  return (
    <AppShell profile={profile} tabs={imobiliariaTabs(profile)} homeHref="/imobiliaria/dashboard">
      <PageHeader titulo="Financeiro" etiqueta={profile.empresa} subtitulo="Situação dos seus orçamentos" />

      <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-3 gap-4 mb-4">
        <Falta nome="Falta pagar" rotuloPago="Pago" pago={totalPago} falta={totalFalta} atraso={v.atraso} />
        <Numero icone={CheckCircle2} cor="var(--v3)" nome="Aprovado" valor={inteiro(totalAprovado)} nota={`${aprovados.length} orçamento(s)`}>
          <Medidor pct={totalAprovado > 0 ? (totalPago / totalAprovado) * 100 : 0} cor="var(--v3)" />
          <p className="text-xs text-marinho/75 mt-2">{totalAprovado > 0 ? Math.round((totalPago / totalAprovado) * 100) : 0}% já pago</p>
        </Numero>
        <Espera nome="Esperando você" v={v} veValores />
      </div>
      {abertos.length > 0 && (
        <Quadro titulo="Obras com pagamento em aberto" sub="clique na obra para abrir" className="mb-10">
          <BarrasEmPartes legenda={[['Pago', 'var(--v3)'], ['Falta pagar', 'var(--v1)'], ['Em atraso', 'var(--g-erro)']]}
            itens={abertos.slice(0, 8).map((o) => ({ chave: o.id, nome: o.endereco || o.numero, href: `/imobiliaria/orcamentos/${o.id}`, valor: o.total || 0, partes: [o.valor_pago || 0, o.em_atraso ? 0 : o.valor_pendente, o.em_atraso ? o.valor_pendente : 0] }))} />
        </Quadro>
      )}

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
