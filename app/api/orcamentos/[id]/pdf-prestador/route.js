import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { cabecalhosPdf, gerarPdfPrestador, nomeDaOrdem } from '@/lib/gerarPdfPrestador';

export const runtime = 'nodejs';

// A equipe FixIn gera: custo base (sem a margem), pro prestador. GET: abre direto na aba, e o navegador salva com o nome certo.
export async function GET(req, { params }) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master') {
    return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
  }

  const id = params.id;
  const { data: orcamento, error: erroOrc } = await supabase
    .from('orcamentos')
    .select('*, prestadores(nome)')
    .eq('id', id)
    .single();
  if (erroOrc || !orcamento) return NextResponse.json({ error: 'orçamento não encontrado' }, { status: 404 });

  let { data: itens } = await supabase.from('orcamento_itens').select('*').eq('orcamento_id', id).order('ordem');
  // Se já existe ordem de serviço ativa, o PDF sai com os valores da ordem (os que o master editou para repassar), não os do orçamento.
  let prestadorPdf = orcamento.prestadores;
  const { data: oss } = await supabase.from('ordens_servico').select('id, numero, prazo_em, chaves, descricao, prestadores(nome), os_itens(*)').eq('orcamento_id', id).not('status', 'in', '(cancelada,recusada)').order('criado_em', { ascending: false }).limit(1);
  if (oss?.[0]?.os_itens?.length) {
    itens = [...oss[0].os_itens].sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    prestadorPdf = oss[0].prestadores || prestadorPdf;
    Object.assign(orcamento, { numero_os: oss[0].numero, prazo_em: oss[0].prazo_em, chaves: oss[0].chaves, instrucoes: oss[0].descricao });
  }

  let pdfBuffer;
  try {
    pdfBuffer = await gerarPdfPrestador(orcamento, prestadorPdf, itens || []);
  } catch (e) {
    return NextResponse.json({ error: 'erro ao gerar PDF: ' + e.message }, { status: 500 });
  }

  await supabase.from('auditoria').insert({
    acao: 'Gerou PDF interno do prestador',
    detalhe: orcamento.numero || '',
    alvo_tipo: 'orcamento', alvo_id: id,
    autor_id: user.id, autor_nome: profile.nome_completo, autor_role: profile.role,
  });

  return new NextResponse(pdfBuffer, { status: 200, headers: cabecalhosPdf(nomeDaOrdem(orcamento.endereco)) });
}
