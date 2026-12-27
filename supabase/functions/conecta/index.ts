// Função "conecta" (publicar com verify_jwt desligado: quem confere o login é o sistema da FixIn, abaixo).
// Segredos (Supabase > Edge Functions > Secrets, nunca no chat), todos com CONECTA_ na frente porque o projeto é o mesmo do sistema:
// WHATS_TOKEN, WHATS_PHONE_ID, WHATS_WABA_ID, WHATS_APP_SECRET, WHATS_VERIFY, VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTATO. Balde privado: "conecta".
import postgres from "npm:postgres@3.4.7";
import webpush from "npm:web-push@3.6.7";
import { ErroMeta, Recusa, criar } from "./nucleo.ts";
import { assinaturaOk, igual, marcaDe } from "./seguranca.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const GRAPH = env("CONECTA_GRAPH_URL") || "https://graph.facebook.com/v23.0"; // só nos testes
const ORIGENS = ["https://app.fixinreformas.com", ...env("CONECTA_ORIGENS_EXTRAS").split(",").filter(Boolean)];
// mesmo banco do sistema: este papel só alcança o esquema "conecta", e consulta presa cai sozinha
const sql = postgres(env("SUPABASE_DB_URL"), { max: 3, idle_timeout: 20, prepare: false, connection: { role: "conecta_servidor", statement_timeout: 15_000 } });
const base = `${env("SUPABASE_URL")}/storage/v1/object`, chave = { Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`, apikey: env("SUPABASE_SERVICE_ROLE_KEY") };
const ok = async (r: Response, o: string) => { if (!r.ok) throw new Error(`${o}: ${r.status}`); return r; };

async function graph(caminho: string, init: RequestInit) {
  // queda de rede ou demora NÃO vira ErroMeta: o núcleo entende como "não sabemos se saiu" e não repete
  const r = await fetch(GRAPH + caminho, { ...init, headers: { Authorization: `Bearer ${env("CONECTA_WHATS_TOKEN")}`, ...init.headers }, signal: AbortSignal.timeout(20_000) });
  const d = await r.json().catch(() => null);
  if (r.ok && d && !d.error) return d;
  if (!d?.error) throw new Error(`Meta: resposta ${r.status} sem explicação`);
  const c = Number(d.error.code);
  throw new ErroMeta(d.error.error_user_msg || d.error.error_data?.details || d.error.message, c, [4, 80007, 130429, 131048, 131056].includes(c));
}
const corpoJson = (b: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });

if (env("CONECTA_VAPID_PUBLICA")) webpush.setVapidDetails(env("CONECTA_VAPID_CONTATO"), env("CONECTA_VAPID_PUBLICA"), env("CONECTA_VAPID_PRIVADA"));
const central = criar({
  sql, agora: () => new Date(),
  meta: {
    enviar: async (b) => (await graph(`/${env("CONECTA_WHATS_PHONE_ID")}/messages`, corpoJson(b))).messages[0].id,
    baixar: async (id) => {
      const i = await graph(`/${id}`, {});
      if (Number(i.file_size) > 25 * 1_048_576) throw new Error("arquivo grande demais");
      const r = await ok(await fetch(i.url, { headers: { Authorization: `Bearer ${env("CONECTA_WHATS_TOKEN")}` }, signal: AbortSignal.timeout(30_000) }), "baixar");
      return { bytes: new Uint8Array(await r.arrayBuffer()), tipo: i.mime_type };
    },
    subir: async (bytes, tipo, nome) => {
      const f = new FormData(); f.set("messaging_product", "whatsapp"); f.set("file", new Blob([bytes as BlobPart], { type: tipo }), nome);
      return (await graph(`/${env("CONECTA_WHATS_PHONE_ID")}/media`, { method: "POST", body: f })).id;
    },
    criarModelo: async (name, text, ex) => { await graph(`/${env("CONECTA_WHATS_WABA_ID")}/message_templates`, corpoJson({ name, language: "pt_BR", category: "UTILITY", components: [{ type: "BODY", text, ...(ex.length ? { example: { body_text: [ex] } } : {}) }] })); },
  },
  arquivos: {
    guardar: async (c, bytes, tipo) => { await ok(await fetch(`${base}/conecta/${c}`, { method: "POST", headers: { ...chave, "Content-Type": tipo, "x-upsert": "true" }, body: bytes as BodyInit }), "guardar arquivo"); },
    ler: async (c) => new Uint8Array(await (await ok(await fetch(`${base}/conecta/${c}`, { headers: chave }), "ler arquivo")).arrayBuffer()),
    link: async (c) => { const r = await ok(await fetch(`${base}/sign/conecta/${c}`, { ...corpoJson({ expiresIn: 120 }), headers: { ...chave, "Content-Type": "application/json" } }), "link"); return `${env("SUPABASE_URL")}/storage/v1${(await r.json()).signedURL}`; },
  },
  push: async (a, corpo) => {
    if (!env("CONECTA_VAPID_PUBLICA")) return 0;
    try { return (await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, corpo, { TTL: 3600, urgency: "high" })).statusCode; } catch (e) { return (e as { statusCode?: number }).statusCode ?? 0; }
  },
});

/** O sistema da FixIn confirma o login e se é da equipe (is_master). Guarda a resposta por 1 minuto. */
const vistos = new Map<string, { email: string; ate: number }>();
async function quemE(req: Request): Promise<string> {
  const t = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const v = vistos.get(t);
  if (v && v.ate > Date.now()) return v.email;
  if (!t) throw new Recusa("Entre de novo no sistema.", 401);
  const h = { headers: { apikey: env("SUPABASE_ANON_KEY"), Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000) };
  const [u, m] = await Promise.all([fetch(`${env("SUPABASE_URL")}/auth/v1/user`, h), fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/is_master`, { ...h, method: "POST", body: "{}" })]);
  if ([401, 403].includes(u.status) || m.status === 401) throw new Recusa("Entre de novo no sistema.", 401);
  if (!u.ok || !m.ok) throw new Error(`login: ${u.status} ${m.status}`);
  if ((await m.json()) !== true) throw new Recusa("Só a equipe da FixIn.", 403);
  // mesma regra do middleware do sistema: quem ligou a verificação em duas etapas precisa ter passado por ela (o login já conferiu este token)
  const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))), user = await u.json();
  if (p.aal !== "aal2" && user.factors?.some((f: { status: string }) => f.status === "verified")) throw new Recusa("Confirme o código da verificação em duas etapas no sistema.", 403);
  const email = String(user.email).toLowerCase();
  if (vistos.size > 200) vistos.clear();
  vistos.set(t, { email, ate: Math.min(Date.now() + 60_000, Number(p.exp) * 1000) });
  return email;
}
// deno-lint-ignore no-explicit-any
const depois = (p: Promise<unknown>) => { const x = p.catch((e) => console.error(e)); (globalThis as any).EdgeRuntime?.waitUntil(x); };

Deno.serve(async (req) => {
  const o = req.headers.get("Origin") ?? "";
  const cors = { "Access-Control-Allow-Origin": ORIGENS.includes(o) ? o : ORIGENS[0], Vary: "Origin", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST" };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    return env("CONECTA_WHATS_VERIFY") && igual(q.get("hub.verify_token") ?? "", env("CONECTA_WHATS_VERIFY")) ? new Response(q.get("hub.challenge") ?? "") : new Response("não autorizado", { status: 403 });
  }
  const bruto = await req.text();
  try {
    if (req.headers.has("x-hub-signature-256")) {
      if (!(await assinaturaOk(bruto, req.headers.get("x-hub-signature-256")!, env("CONECTA_WHATS_APP_SECRET")))) return new Response("assinatura inválida", { status: 401 });
      await central.guardar(bruto, await marcaDe(bruto)); // falhou aqui = erro 500 = a Meta manda de novo
      depois(central.rodar());
      return new Response("ok");
    }
    const b = JSON.parse(bruto || "{}");
    if (b.acao === "rodar") {
      const [{ cron }] = await sql`select cron from conecta.config`;
      if (!igual(req.headers.get("x-conecta") ?? "", cron)) throw new Recusa("Não autorizado.", 403);
      return json(await central.rodar());
    }
    // deno-lint-ignore no-explicit-any
    const r: any = await central.agir(await quemE(req), b);
    if (r?.enviar) depois(central.enviarFila());
    return json(b.acao === "estado" && !r.igual ? { ...r, avisos: env("CONECTA_VAPID_PUBLICA") } : r ?? { ok: true });
  } catch (e) {
    if (e instanceof Recusa) return json({ erro: e.message }, e.status);
    if (e instanceof ErroMeta) return json({ erro: `Meta: ${e.message}` }, 400);
    console.error(e);
    return json({ erro: "A central falhou agora. Tente de novo em instantes." }, 500);
  }
});
