import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const dig = (s) => String(s ?? '').replace(/\D/g, '');
const fmtCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const txt = (s, n = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Cadastro externo de imobiliária: público, cai numa fila e só vira cliente depois que a equipe aprova.
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  if (b.site) return NextResponse.json({ ok: true }); // campo-isca: robô preenche, pessoa não vê
  const d = { nome_empresa: txt(b.nome_empresa), cnpj: dig(b.cnpj), responsavel: txt(b.responsavel), telefone: dig(b.telefone), email: txt(b.email, 160).toLowerCase(), cidade: txt(b.cidade) };

  if (d.nome_empresa.length < 3) return NextResponse.json({ error: 'Informe o nome da imobiliária.' }, { status: 400 });
  if (d.cnpj.length !== 14) return NextResponse.json({ error: 'CNPJ inválido (14 números).' }, { status: 400 });
  if (!d.cidade) return NextResponse.json({ error: 'Informe a cidade.' }, { status: 400 });
  if (d.responsavel.length < 3) return NextResponse.json({ error: 'Informe o nome do responsável.' }, { status: 400 });
  if (d.telefone.length < 10) return NextResponse.json({ error: 'Informe um telefone com DDD.' }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
  if (b.aceite !== true) return NextResponse.json({ error: 'Confirme que as informações são verdadeiras.' }, { status: 400 });

  const ip = String(req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip';
  const ipHash = createHash('sha256').update(ip + (process.env.CRON_SECRET || 'fixin')).digest('hex').slice(0, 32);
  const admin = createAdminClient();

  const { count } = await admin.from('imobiliarias_cadastros').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('criado_em', new Date(Date.now() - 3600000).toISOString());
  if ((count || 0) >= 5) return NextResponse.json({ error: 'Muitas tentativas. Tente de novo mais tarde.' }, { status: 429 });

  // já existe pedido pendente com o mesmo CNPJ ou e-mail? não duplica
  // uma consulta por campo: o texto do visitante nunca entra num filtro montado à mão
  for (const campo of ['cnpj', 'email']) {
    const { data: pend } = await admin.from('imobiliarias_cadastros').select('id').eq('status', 'pendente').eq(`dados->>${campo}`, d[campo]).limit(1);
    if (pend?.length) return NextResponse.json({ ok: true, repetido: true });
  }
  const { data: jaTem } = await admin.from('profiles').select('id').eq('email', d.email).limit(1);
  if (jaTem?.length) return NextResponse.json({ error: 'Este e-mail já tem acesso. Fale com a FixIn.' }, { status: 409 });
  const { data: jaCli } = await admin.from('clientes').select('id').in('cnpj', [d.cnpj, fmtCnpj(d.cnpj)]).limit(1);
  if (jaCli?.length) return NextResponse.json({ error: 'Este CNPJ já está cadastrado. Fale com a FixIn.' }, { status: 409 });

  const { error } = await admin.from('imobiliarias_cadastros').insert({ dados: d, ip_hash: ipHash });
  if (error) return NextResponse.json({ error: 'Não foi possível enviar agora. Tente de novo.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
