import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import AppShell from '@/components/AppShell';
import { TopoFinanceiro, Destaque, Divisao } from '@/components/financeiro/Destaque';
import { MASTER_TABS } from '@/lib/navTabs';
import { montarDre, totalAno, MESES } from '@/lib/dre';
import { hojeSP } from '@/lib/lancamentos';
import { fmtBRL } from '@/lib/format';
import { BarrasMensais } from '@/components/Graficos';
import ExportarCsv from '@/components/ExportarCsv';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'DRE gerencial' };

export default async function DrePage({ searchParams }) {
  const { user, profile, supabase } = await getProfile();
  if (!user) redirect('/login');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  if (!profile.dono) redirect('/master/dashboard');

  const anoAtual = Number(hojeSP().slice(0, 4));
  const ano = Math.min(anoAtual + 1, Math.max(2024, Number(searchParams?.ano) || anoAtual));
  const regime = searchParams?.regime === 'previsto' ? 'previsto' : 'caixa';

  const { data: lancs } = await supabase.from('lancamentos').select('tipo, categoria, status, valor, valor_pago, vencimento, data_pagamento, cliente_id, orcamento_id').neq('status', 'cancelado').limit(20000);
  const { data: orcs } = await supabase.from('orcamentos').select('id, numero, endereco, cliente_id').in('id', [...new Set((lancs || []).map((l) => l.orcamento_id).filter(Boolean))].slice(0, 1000));
  const { data: clientes } = await supabase.from('clientes').select('id, nome_empresa').order('nome_empresa');
  const orcPorId = Object.fromEntries((orcs || []).map((o) => [o.id, o]));
  const clienteDe = (l) => (l.orcamento_id && orcPorId[l.orcamento_id]?.cliente_id) || l.cliente_id || null;
  const filtroCliente = (clientes || []).some((c) => c.id === searchParams?.cliente) ? searchParams.cliente : '';
  const filtroOrc = orcPorId[searchParams?.orc] ? searchParams.orc : '';
  const base = lancs || [];
  const filtradas = filtroOrc ? base.filter((l) => l.orcamento_id === filtroOrc) : filtroCliente ? base.filter((l) => clienteDe(l) === filtroCliente) : base;
  const d = montarDre(filtradas, ano, regime);
  const escopoNome = filtroOrc ? `Obra ${orcPorId[filtroOrc].numero}` : filtroCliente ? (clientes || []).find((c) => c.id === filtroCliente)?.nome_empresa : null;

  // quadro por imobiliária (só lançamentos ligados a uma imobiliária ou orçamento)
  const porCliente = (clientes || []).map((c) => {
    const x = montarDre(base.filter((l) => clienteDe(l) === c.id), ano, regime);
    const rec = totalAno(x.receitaBruta), res = totalAno(x.resultado);
    return { id: c.id, nome: c.nome_empresa, rec, custos: totalAno(x.custos) + totalAno(x.L.impostos), res, pct: rec > 0 ? (res / rec) * 100 : null };
  }).filter((r) => r.rec > 0 || r.custos > 0).sort((a, b) => b.res - a.res);
  const obras = (orcs || []).slice().sort((a, b) => String(b.numero).localeCompare(String(a.numero)));
  const tRec = totalAno(d.receitaBruta);

  const link = (a, r) => `/master/financeiro/dre?ano=${a}&regime=${r}${filtroOrc ? `&orc=${filtroOrc}` : filtroCliente ? `&cliente=${filtroCliente}` : ''}`;
  const pct = (v) => (tRec > 0 ? `${((v / tRec) * 100).toFixed(1).replace('.', ',')}%` : '—');
  const cel = (v, neg) => (v === 0 ? <span className="text-marinho/75">–</span> : <span className={v < 0 || neg ? 'text-red-700' : ''}>{neg ? '(' : ''}{Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}{neg ? ')' : ''}</span>);

  const tRes = totalAno(d.resultado);
  const melhor = d.resultado.reduce((m, v, i) => (v > m.v ? { v, i } : m), { v: -Infinity, i: 0 });
  const dadosMes = MESES.map((mes, i) => ({ mes, Receita: d.receitaBruta[i], Saídas: d.L.impostos[i] + d.custos[i] + d.despesas[i], Resultado: d.resultado[i] }));
  const composicao = [
    { nome: 'Prestadores', valor: totalAno(d.L.prestadores), cor: 'var(--p-txt)' },
    { nome: 'Material', valor: totalAno(d.L.material), cor: 'var(--c-azul)' },
    { nome: 'Impostos e taxas', valor: totalAno(d.L.impostos), cor: 'var(--c-ambar)' },
    { nome: 'Software, pessoal e outras', valor: totalAno(d.despesas), cor: 'var(--c-cinza)' },
    { nome: 'Sobrou (resultado)', valor: Math.max(0, tRes), cor: 'var(--c-verde)' },
  ];

  // tipo: 'linha' normal, 'sub' subtotal (negrito), 'res' resultado final
  const linhas = [
    { n: '(+) Receita de serviços', a: d.L.servicos },
    { n: '(+) Outras receitas e reembolsos', a: d.L.outrasRec },
    { n: '(=) Receita bruta', a: d.receitaBruta, t: 'sub' },
    { n: '(–) Impostos e taxas', a: d.L.impostos, neg: true },
    { n: '(=) Receita líquida', a: d.receitaLiquida, t: 'sub' },
    { n: '(–) Prestadores (mão de obra)', a: d.L.prestadores, neg: true },
    { n: '(–) Material', a: d.L.material, neg: true },
    { n: '(=) Margem de contribuição', a: d.margem, t: 'sub' },
    { n: '(–) Software e sistemas', a: d.L.software, neg: true },
    { n: '(–) Pessoal', a: d.L.pessoal, neg: true },
    { n: '(–) Outras despesas', a: d.L.outrasDesp, neg: true },
    { n: '(=) Resultado do período', a: d.resultado, t: 'res' },
  ];

  return (
    <AppShell profile={profile} tabs={MASTER_TABS} homeHref="/master/dashboard">
      <TopoFinanceiro aba="resultado" />
      <form method="get" className="flex flex-wrap items-end gap-3 text-sm mb-6">
        <input type="hidden" name="ano" value={ano} /><input type="hidden" name="regime" value={regime} />
        <div className="flex rounded-lg border border-linha-forte overflow-hidden" role="group" aria-label="O que contar">
          {[['caixa', 'Só o que foi pago'], ['previsto', 'Tudo que está lançado']].map(([k, t]) => <Link key={k} href={link(ano, k)} aria-current={regime === k ? 'true' : undefined} className={`px-3.5 py-2 font-medium ${regime === k ? 'bg-marinho text-white' : 'bg-white text-marinho'}`}>{t}</Link>)}
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Ano">
          <Link href={link(ano - 1, regime)} aria-label={`Ver ${ano - 1}`} className="px-3 py-2 rounded-lg hover:bg-papel">‹</Link>
          <b>{ano}</b>
          {ano < anoAtual + 1 && <Link href={link(ano + 1, regime)} aria-label={`Ver ${ano + 1}`} className="px-3 py-2 rounded-lg hover:bg-papel">›</Link>}
        </div>
        <label className="flex flex-col gap-1 text-xs text-marinho/75">Imobiliária
          <select name="cliente" defaultValue={filtroCliente} className="border border-linha-forte rounded-lg bg-white px-2 py-2 text-sm text-marinho w-44">
            <option value="">Todas (empresa toda)</option>
            {(clientes || []).map((c) => <option key={c.id} value={c.id}>{c.nome_empresa}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-marinho/75">Obra (orçamento)
          <select name="orc" defaultValue={filtroOrc} className="border border-linha-forte rounded-lg bg-white px-2 py-2 text-sm text-marinho w-44">
            <option value="">Todas</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.numero} · {o.endereco}</option>)}
          </select>
        </label>
        <button className="btn btn-secundario">Ver DRE</button>
        {(filtroCliente || filtroOrc) && <Link href={`/master/financeiro/dre?ano=${ano}&regime=${regime}`} className="underline text-marinho/75 pb-2">Limpar</Link>}
        {escopoNome && <span className="ml-auto text-xs text-marinho/75 pb-2">Mostrando só: <b className="text-marinho">{escopoNome}</b> (despesas gerais da empresa ficam de fora)</span>}
      </form>

      <Destaque rotulo={`Resultado de ${ano}, ${regime === 'caixa' ? 'só o que já foi pago' : 'com tudo que está lançado'}`} valor={tRes}
        texto={<>{regime === 'caixa' ? 'Entraram' : 'Receita lançada de'} <b>{fmtBRL(tRec)}</b>.{tRec > 0 && <> De cada R$ 100, {tRes >= 0 ? 'sobraram' : 'faltaram'} <b>{fmtBRL((Math.abs(tRes) / tRec) * 100)}</b>.</>}{melhor.v > 0 && <> Melhor mês: <b>{MESES[melhor.i]}</b>, com {fmtBRL(melhor.v)}.</>}</>}>
        <Divisao partes={composicao} />
      </Destaque>

      <section className="card rounded-xl p-5 mb-5">
        <h2 className="font-semibold text-marinho mb-3">Receita e saídas, mês a mês</h2>
        <BarrasMensais altura={230} dados={dadosMes} series={[{ chave: 'Receita', nome: 'Receita', cor: 'var(--c-verde)' }, { chave: 'Saídas', nome: 'Saídas', cor: 'var(--c-cinza)' }]} />
      </section>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <h2 className="font-semibold text-marinho flex-1">Da receita ao resultado <span className="font-normal text-xs text-marinho/75">em reais, sem centavos</span></h2>
        <ExportarCsv nome={`dre-${ano}-${regime}`} cabecalho={['Linha', ...MESES, 'Ano']} linhas={linhas.map((l) => [l.n.replace(/^\([+–=]\)\s*/, ''), ...l.a.map((v) => (l.neg ? -v : v)), l.neg ? -totalAno(l.a) : totalAno(l.a)])} />
      </div>
      <div className="card rounded-xl overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead>
            <tr className="text-left text-marinho/75 border-b border-linha">
              <th className="p-2 min-w-[190px] sticky left-0 bg-white">Linha</th>
              {MESES.map((m) => <th key={m} className="p-2 text-right">{m}</th>)}
              <th className="p-2 text-right">Ano</th>
              <th className="p-2 text-right">% receita</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const tot = totalAno(l.a);
              const forte = l.t === 'sub' || l.t === 'res';
              return (
                <tr key={l.n} className={`border-b border-linha/60 ${forte ? 'font-semibold bg-papel' : ''} ${l.t === 'res' ? 'text-marinho' : ''}`}>
                  <td className={`p-2 sticky left-0 ${forte ? 'bg-papel' : 'bg-white'}`}>{l.n}</td>
                  {l.a.map((v, i) => <td key={i} className="p-2 text-right whitespace-nowrap">{cel(v, l.neg)}</td>)}
                  <td className="p-2 text-right whitespace-nowrap">{cel(tot, l.neg)}</td>
                  <td className="p-2 text-right text-marinho/75">{pct(tot)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!escopoNome && porCliente.length > 0 && (
        <div className="card rounded-xl overflow-x-auto mt-6">
          <div className="px-4 py-3 border-b border-linha"><h3 className="font-semibold text-marinho">Resultado por imobiliária em {ano}</h3><p className="text-xs text-marinho/75">Receita menos prestadores, material e impostos de cada uma. Clique para abrir a DRE dela.</p></div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-marinho/75 border-b border-linha"><th className="p-3">Imobiliária</th><th className="p-3 text-right">Receita</th><th className="p-3 text-right">Custos</th><th className="p-3 text-right">Resultado</th><th className="p-3 text-right">Margem</th></tr></thead>
            <tbody>
              {porCliente.map((r) => (
                <tr key={r.id} className="border-b border-linha/60 hover:bg-papel">
                  <td className="p-3"><Link href={`/master/financeiro/dre?ano=${ano}&regime=${regime}&cliente=${r.id}`} className="font-semibold text-marinho underline">{r.nome}</Link></td>
                  <td className="p-3 text-right whitespace-nowrap">{fmtBRL(r.rec)}</td>
                  <td className="p-3 text-right whitespace-nowrap text-marinho/75">{fmtBRL(r.custos)}</td>
                  <td className={`p-3 text-right whitespace-nowrap font-semibold ${r.res < 0 ? 'text-red-700' : 'text-sucesso'}`}>{fmtBRL(r.res)}</td>
                  <td className="p-3 text-right whitespace-nowrap text-marinho/75">{r.pct == null ? '—' : `${r.pct.toFixed(1).replace('.', ',')}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-marinho/75 mt-3">Cancelados ficam de fora. Para cada lançamento escolha a categoria certa em Financeiro: é ela que decide em qual linha da DRE o valor aparece.</p>
    </AppShell>
  );
}
