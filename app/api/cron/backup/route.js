import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { gerarBackup, nomeBackup, enviarParaDrive, criptografarBackup } from '@/lib/backup';
import { enviarEmail } from '@/lib/email';

export const runtime = 'nodejs';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';

// Backup diário (Vercel Cron). Sem CRON_SECRET configurado, recusa — ninguém de fora pode disparar.
export async function GET(req) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }
  const admin = createAdminClient();
  let nome = nomeBackup();
  const gerado = await gerarBackup(admin).catch((e) => ({ erro: String(e?.message || e) }));
  if (gerado.erro) return falhou(admin, gerado.erro);
  const info = gerado.info;
  // Com BACKUP_SENHA definida, o arquivo enviado ao Drive/e-mail vai criptografado (.zip.enc).
  const cifrado = !!process.env.BACKUP_SENHA;
  const zip = cifrado ? criptografarBackup(gerado.zip, process.env.BACKUP_SENHA) : gerado.zip;
  if (cifrado) nome += '.enc';

  const drive = await enviarParaDrive(nome, zip);

  // Cópia por e-mail para o dono (se o envio de e-mail estiver configurado e o arquivo couber)
  let email = { enviado: false, motivo: 'não tentado' };
  if (!drive.ok || process.env.BACKUP_EMAIL_SEMPRE === '1') {
    const { data: dono } = await admin.from('profiles').select('email').eq('dono', true).maybeSingle();
    const para = process.env.BACKUP_EMAIL || dono?.email;
    if (zip.length > 15 * 1024 * 1024) email = { enviado: false, motivo: 'arquivo grande demais para e-mail' };
    else email = await enviarEmail({ para, assunto: `Backup FixIn — ${nome}`, html: '<p>Segue o backup completo do sistema FixIn. Guarde em local privado. As instruções de restauração estão dentro do pacote (LEIA-ME.md).</p>', anexos: [{ nome, conteudo: Buffer.from(zip), tipo: cifrado ? 'application/octet-stream' : 'application/zip' }] });
  }

  const resumo = `${Object.values(info.tabelas).reduce((a, b) => a + b, 0)} linhas, ${info.arquivos} arquivos, ${(zip.length / 1048576).toFixed(1)} MB · Criptografado: ${cifrado ? 'sim' : 'não'} · Drive: ${drive.ok ? 'ok' : drive.motivo} · E-mail: ${email.enviado ? 'ok' : email.motivo || '-'}${info.avisos.length ? ` · avisos: ${info.avisos.length}` : ''}`;
  try { await admin.from('auditoria').insert({ acao: 'Backup automático', detalhe: resumo, alvo_tipo: 'sistema', autor_nome: 'Sistema', autor_role: 'master' }); } catch (e) { logErro('api/cron/backup', e); }
  // sem destino, ou com tabela ou arquivo de fora, não é backup: a rotina aparece com erro na Vercel e na conta do dono
  if (!(drive.ok || email.enviado) || info.avisos.length) return falhou(admin, info.avisos.length ? `incompleto: ${info.avisos.join('; ')}` : 'nenhum destino recebeu a cópia', resumo);
  return NextResponse.json({ ok: true, resumo });
}

async function falhou(admin, motivo, resumo) {
  logErro('api/cron/backup', new Error(motivo));
  try { await admin.from('auditoria').insert({ acao: 'ATENÇÃO: backup automático falhou', detalhe: motivo.slice(0, 500), alvo_tipo: 'sistema', autor_nome: 'Sistema', autor_role: 'master' }); } catch (e) { logErro('api/cron/backup', e); }
  return NextResponse.json({ ok: false, motivo, resumo }, { status: 500 });
}
