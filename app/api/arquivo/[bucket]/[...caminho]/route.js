import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/getProfile';
import { createAdminClient } from '@/lib/supabase/admin';
import { BUCKETS_PRIVADOS } from '@/lib/arquivos';
import { veValores } from '@/lib/permissoes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Abre um arquivo privado de um orçamento. Quem pode: o dono (tudo) e a imobiliária dona do orçamento.
// O "Orçamento 2" (outra empresa, +30%) é só do dono.
export async function GET(req, { params }) {
  const { bucket } = params;
  const dec = (p) => { try { return decodeURIComponent(p); } catch (e) { return p; } };
  const caminho = (params.caminho || []).map(dec).join('/');
  if (!BUCKETS_PRIVADOS.includes(bucket) || !caminho || caminho.includes('..')) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });

  const { user, profile, supabase } = await getProfile();
  if (!user) return NextResponse.redirect(new URL('/login', req.url));

  // Arquivos das ordens de serviço (fotos, notas, comprovantes): equipe FixIn ou o prestador dono da ordem.
  if (bucket === 'ordens-arquivos') {
    const osId = caminho.split('/')[0];
    if (!UUID.test(osId)) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });
    if (profile.role !== 'master') {
      if (profile.role !== 'prestador') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
      const { data: minha } = await supabase.from('ordens_servico').select('id').eq('id', osId).maybeSingle();
      if (!minha) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
    }
    const { data: sig, error: eSig } = await createAdminClient().storage.from(bucket).createSignedUrl(caminho, 120);
    if (eSig || !sig?.signedUrl) return NextResponse.json({ error: 'arquivo não encontrado' }, { status: 404 });
    const rr = NextResponse.redirect(sig.signedUrl, 302);
    rr.headers.set('Cache-Control', 'no-store');
    return rr;
  }

  const orcamentoId = caminho.split('/')[0];
  if (!UUID.test(orcamentoId)) return NextResponse.json({ error: 'não encontrado' }, { status: 404 });

  if (profile.role !== 'master') {
    if (profile.role !== 'imobiliaria') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
    if (bucket === 'orcamentos-pdfs' && /orcamento[ _-]?2/i.test(caminho)) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
    const { data: visivel } = await supabase.from('orcamentos_cliente').select('id').eq('id', orcamentoId).maybeSingle();
    if (!visivel) return NextResponse.json({ error: 'sem permissão' }, { status: 403 });
    // comprovante, nota e boleto têm R$: o operacional só abre os do orçamento que ele mesmo pediu (mesma regra das telas)
    if (['comprovantes-pagamento', 'documentos-fiscais'].includes(bucket) && !veValores(profile)) {
      const { data: ve } = await supabase.rpc('vejo_valores_do_orcamento', { p_id: orcamentoId });
      if (ve !== true) return NextResponse.json({ error: 'Este arquivo tem valores: só o administrador da imobiliária abre.' }, { status: 403 });
    }
  }

  const admin = createAdminClient();
  // PDFs de orçamento são entregues direto (a tela precisa baixar o arquivo para imprimir); o resto vai por link temporário.
  if (bucket === 'orcamentos-pdfs') {
    const { data: arq, error: erroDown } = await admin.storage.from(bucket).download(caminho);
    if (erroDown || !arq) return NextResponse.json({ error: 'arquivo não encontrado' }, { status: 404 });
    const nome = caminho.split('/').pop().normalize('NFD').replace(/[^\x20-\x7E]/g, '-');
    return new NextResponse(Buffer.from(await arq.arrayBuffer()), { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nome}"`, 'Cache-Control': 'private, no-store' } });
  }
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(caminho, 120);
  if (error || !data?.signedUrl) return NextResponse.json({ error: 'arquivo não encontrado' }, { status: 404 });
  const r = NextResponse.redirect(data.signedUrl, 302);
  r.headers.set('Cache-Control', 'no-store');
  return r;
}
