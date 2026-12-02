import crypto from 'crypto';

// PASSE DE ENTRADA ENTRE O PORTAL RENOVA E A FIXIN (troca de ambiente sem novo login).
// O passe é um texto "dados.assinatura": dados = JSON em base64url, assinatura = HMAC-SHA256 com SSO_SECRET
// (o mesmo segredo nos dois lados). Vale poucos segundos e só uma vez (nonce guardado em sso_usados).
// aud = para quem é ('fixin' ou 'renova'); k = 'imob' (imobiliária) ou 'equipe'; i = id da imobiliária na Renova.

export const PORTAL_RENOVA = process.env.RENOVA_PORTAL_URL || 'https://portal.renovavistoria.com.br';
const b64 = (s) => Buffer.from(s).toString('base64url');

function hmac(dados) {
  return crypto.createHmac('sha256', String(process.env.SSO_SECRET || '')).update(dados).digest('base64url');
}

export function criarPasse({ aud, email, k, i, nm }, validadeSeg = 90) {
  if (!process.env.SSO_SECRET) throw new Error('SSO_SECRET não configurado');
  const dados = b64(JSON.stringify({ v: 1, aud, e: String(email).toLowerCase(), k, i: i || null, nm: String(nm || '').slice(0, 120), exp: Math.floor(Date.now() / 1000) + validadeSeg, n: crypto.randomUUID() }));
  return `${dados}.${hmac(dados)}`;
}

// Devolve os dados do passe ou lança Error com o motivo (texto seguro para mostrar).
export function lerPasse(passe, audEsperada) {
  if (!process.env.SSO_SECRET) throw new Error('Ligação não configurada.');
  const [dados, assin] = String(passe || '').split('.');
  if (!dados || !assin) throw new Error('Passe inválido.');
  const a = Buffer.from(hmac(dados));
  const b = Buffer.from(assin);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Passe inválido.');
  let p;
  try { p = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')); } catch { throw new Error('Passe inválido.'); }
  if (p.v !== 1 || p.aud !== audEsperada) throw new Error('Passe inválido.');
  if (!p.exp || p.exp < Math.floor(Date.now() / 1000)) throw new Error('O passe expirou. Volte e clique de novo.');
  return p;
}

export const paginaErro = (msg, voltarUrl = PORTAL_RENOVA) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FixIn</title>` +
      `<body style="font-family:system-ui,sans-serif;background:#F6F3EC;color:#182F50;display:grid;place-items:center;min-height:100vh;margin:0">` +
      `<div style="max-width:420px;padding:28px;background:#fff;border-radius:14px;box-shadow:0 2px 12px #0001"><h1 style="font-size:20px;margin:0 0 10px">Não foi possível entrar</h1>` +
      `<p style="margin:0 0 18px;line-height:1.5">${String(msg).replace(/[<>&]/g, '')}</p>` +
      `<a href="${voltarUrl}" style="display:inline-block;background:#182F50;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Voltar</a></div></body>`,
    { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
  );
