// Roda no Node contra um Postgres vazio e temporário: ver testes/rodar.sh. Só dados fictícios.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHmac, randomUUID } from "node:crypto";
import { ErroMeta, criar } from "../../supabase/functions/conecta/nucleo.ts";
import { aberto, assuntoPrest, camposDe, esconderCpf, pediuParar, preencher, textoMeta, triar } from "../../supabase/functions/conecta/regras.ts";
import { assinaturaOk } from "../../supabase/functions/conecta/seguranca.ts";

const postgres = createRequire(`${process.env.CONECTA_MODULOS}/`)("postgres");
const sql = postgres(process.env.CONECTA_TESTE_DB!, { max: 8, onnotice() {}, connection: { role: "conecta_servidor" } });
after(() => sql.end());
let relogio = new Date("2027-01-04T15:00:00Z").getTime(); // segunda, meio-dia em São Paulo
let falha: (() => Error) | null = null, semMidia = false;
const saiu: any[] = [], avisos: string[] = [];
const arq = new Map<string, Uint8Array>();
const c = criar({ sql, agora: () => new Date(relogio),
  meta: { enviar: async (b) => { if (falha) throw falha(); saiu.push(b); return `wamid.s${saiu.length}`; }, baixar: async () => { if (semMidia) throw new Error("fora do ar"); return { bytes: new Uint8Array(2048), tipo: "image/jpeg" }; }, subir: async () => "m1", criarModelo: async () => {} },
  arquivos: { guardar: async (k, v) => { arq.set(k, v); }, ler: async (k) => arq.get(k)!, link: async (k) => `https://x/${k}` },
  push: async (_a, t) => { avisos.push(t); return 410; } });
const ADM = "adm@exemplo.com", ANA = "ana@exemplo.com", BIA = "bia@exemplo.com";
let n = 0;
const evento = (field: string, value: unknown) => JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field, value }] }] });
const chega = async (fone: string, body: string, extra: any = {}) => { const e = evento("messages", { contacts: [{ wa_id: fone, profile: { name: "Cliente " + fone.slice(-2) } }], messages: [{ from: fone, id: `wamid.c${++n}`, timestamp: String(relogio / 1000), type: "text", text: { body }, ...extra }] }); await c.guardar(e, `m${n}`); await c.processar(); return e; };
const status = async (id: string, s: string, extra = {}) => { await c.guardar(evento("messages", { statuses: [{ id, status: s, timestamp: String(relogio / 1000), ...extra }] }), `s${++n}`); await c.processar(); };
const ver = (e: string): Promise<any> => c.agir(e, { acao: "estado" }) as any;
const de = async (e: string, fim: string) => (await ver(e)).conversas.filter((x: any) => x.telefone.endsWith(fim)).sort((a: any, b: any) => Number(a.resolvida) - Number(b.resolvida))[0];
const nega = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message) || assert.fail(e.message));
const manda = (e: string, id: string, texto: string, chave: string = randomUUID()) => c.agir(e, { acao: "enviar", id, texto, chave });

test("prepara a equipe", async () => {
  await sql`insert into conecta.pessoas (email, nome, setor, acesso) values (${ADM}, 'Adm', 'Obras', 'admin'), (${ANA}, 'Ana', 'Obras', 'atendente'), (${BIA}, 'Bia', 'Financeiro', 'atendente')`;
  await nega(ver("fora@exemplo.com"), /não foi liberado/);
});
test("recebe uma vez só, com ou sem o 9, e separa por setor", async () => {
  const e = await chega("551588880001", "A obra não terminou");
  await c.guardar(e, "m1"); await c.guardar(e, "outra-marca"); await c.processar();
  await chega("5515988880001", "meu cpf é 529.982.247-25");
  const x = await de(ANA, "0001");
  assert.equal((await ver(ADM)).conversas.length, 1);
  assert.equal(x.setor, "Obras"); assert.equal(x.naoLidas, 2);
  assert.equal(x.msgs.filter((m: any) => m.de === "cliente").length, 2);
  assert.ok(!JSON.stringify(x).includes("529.982"));
  assert.equal((await sql`select 1 from conecta.eventos where corpo::text like '%529.982%'`).length, 0);
  assert.equal(await de(BIA, "0001"), undefined);
});
test("duas mensagens simultâneas do mesmo número novo: uma conversa", async () => {
  const m = (i: string) => evento("messages", { messages: [{ from: "5515988880002", id: i, timestamp: String(relogio / 1000), type: "text", text: { body: "boleto" } }] });
  await Promise.all([c.guardar(m("wamid.p1"), "p1"), c.guardar(m("wamid.p2"), "p2")]);
  await Promise.all([c.processar(), c.processar(), c.processar()]); await c.processar();
  const x = await de(BIA, "0002"); assert.equal(x.msgs.filter((y: any) => y.de === "cliente").length, 2);
});
test("dois assumem ao mesmo tempo: só um fica; quem não vê não mexe", async () => {
  const x = await de(ANA, "0001");
  const r = await Promise.allSettled([c.agir(ANA, { acao: "assumir", id: x.id }), c.agir(ADM, { acao: "assumir", id: x.id })]);
  assert.equal(r.filter((y) => y.status === "fulfilled").length, 1);
  await c.agir(ADM, { acao: "assumir", id: x.id, tomar: true }).catch(() => {});
  await sql`update conecta.conversas set dono = ${ANA} where id = ${x.id}`;
  await nega(c.agir(BIA, { acao: "assumir", id: x.id, tomar: true }), /não encontrada/);
  await nega(manda(ADM, x.id, "oi"), /Outra pessoa/);
});
test("envia uma vez mesmo com clique duplo e envios em paralelo, com assinatura", async () => {
  const x = await de(ANA, "0001"), k = randomUUID();
  await Promise.all([manda(ANA, x.id, "Olá", k), manda(ANA, x.id, "Olá", k)]); await manda(ANA, x.id, "Tudo bem?");
  await Promise.all([c.enviarFila(), c.enviarFila(), c.enviarFila()]); await c.enviarFila();
  assert.deepEqual(saiu.map((s) => s.text.body), ["*Ana:*\nOlá", "*Ana:*\nTudo bem?"]);
  assert.equal(saiu[0].to, "5515988880001");
  await status("wamid.s1", "read"); await status("wamid.s1", "delivered");
  assert.equal((await de(ANA, "0001")).msgs.find((m: any) => m.texto === "Olá").estado, "lida");
});
test("falha: repete só o que é seguro; dúvida não repete; chave vencida pausa tudo", async () => {
  const x = await de(ANA, "0001"), antes = saiu.length;
  falha = () => new ErroMeta("muitas", 130429, true); await manda(ANA, x.id, "a"); await c.enviarFila();
  falha = null; await c.enviarFila(); assert.equal(saiu.length, antes);
  relogio += 61_000; await c.enviarFila(); assert.equal(saiu.length, antes + 1);
  falha = () => new Error("timeout"); await manda(ANA, x.id, "b"); await c.enviarFila(); falha = null; relogio += 3600_000; await c.enviarFila();
  assert.equal(saiu.length, antes + 1);
  assert.match((await de(ANA, "0001")).msgs.at(-1).erro, /Não sabemos/);
  falha = () => new ErroMeta("x", 190, false); await manda(ANA, x.id, "c"); await c.enviarFila(); falha = null;
  assert.equal((await ver(ANA)).pausada, true);
  await manda(ANA, x.id, "d"); await c.enviarFila(); assert.equal(saiu.length, antes + 1);
  await nega(c.agir(ANA, { acao: "pausar", sim: false }), /administrador/);
  await c.agir(ADM, { acao: "pausar", sim: false }); await c.enviarFila(); assert.equal(saiu.length, antes + 2);
});
test("servidor caiu no meio do envio: avisa, não manda de novo", async () => {
  const x = await de(ANA, "0001"), k = randomUUID(), antes = saiu.length; await manda(ANA, x.id, "z", k);
  await sql`update conecta.mensagens set estado = 'enviando', pegou_em = ${new Date(relogio)} where id = ${k}`;
  relogio += 6 * 60_000; await c.enviarFila(); assert.equal(saiu.length, antes);
  assert.equal((await sql`select estado from conecta.mensagens where id = ${k}`)[0].estado, "falhou");
});
test("24 horas, mensagem pronta, autorização e PARAR", async () => {
  const x = await de(ANA, "0001"); relogio += 25 * 3600_000;
  await nega(manda(ANA, x.id, "oi"), /24 horas/);
  await nega(c.agir(ANA, { acao: "novoModelo", nome: "x", texto: "Oi, {nome}, tudo certo?" }), /administrador/);
  await nega(c.agir(ADM, { acao: "novoModelo", nome: "x", texto: "Visita em {endereco}." }), /terminar/);
  await c.agir(ADM, { acao: "novoModelo", nome: "Lembrete", texto: "Olá, {nome}. Aqui é a FixIn. Visita {quando}, certo?" });
  const [md] = await sql`select * from conecta.modelos`;
  const pronta = (campos = { nome: "Lia", quando: "terça" }) => c.agir(ANA, { acao: "enviar", id: x.id, chave: randomUUID(), modelo: md.id, campos });
  await nega(pronta(), /aprovada/);
  await c.guardar(evento("message_template_status_update", { event: "APPROVED", message_template_name: md.nome_meta, reason: "NONE" }), "t1"); await c.processar();
  await nega(pronta(), /autorizou/);
  await c.agir(ANA, { acao: "autorizou", id: x.id, como: "Autorizou por telefone" });
  await nega(pronta({ nome: "Lia", quando: "" }), /quando/);
  await pronta(); await c.enviarFila();
  assert.deepEqual(saiu.at(-1).template.components[0].parameters.map((p: any) => p.text), ["Lia", "terça"]);
  await pronta(); await chega("5515988880001", "PARAR"); const antes = saiu.length; await c.enviarFila();
  assert.equal(saiu.length, antes); await nega(pronta(), /parar/);
});
test("queda da nota para as prontas; restrição da Meta pausa tudo", async () => {
  await c.guardar(evento("phone_number_quality_update", { event: "FLAGGED", current_limit: "TIER_250" }), "q1"); await c.processar();
  assert.match((await ver(ADM)).numero.prontasParadas, /caiu/);
  await c.agir(ADM, { acao: "liberarProntas" }); assert.equal((await ver(ADM)).numero.prontasParadas, undefined);
  await c.guardar(evento("account_update", { event: "ACCOUNT_RESTRICTION" }), "q2"); await c.processar();
  assert.equal((await ver(ADM)).pausada, true); await c.agir(ADM, { acao: "pausar", sim: false });
});
test("foto: baixa, guarda e só quem vê a conversa abre; reação não vira mensagem", async () => {
  await chega("5515988880001", "", { type: "image", text: undefined, image: { id: "f1", mime_type: "image/jpeg", caption: "a pia" } });
  await chega("5515988880001", "", { type: "reaction", text: undefined, reaction: { emoji: "x" } });
  const m = (await de(ANA, "0001")).msgs.at(-1); assert.deepEqual([m.texto, m.anexo.pronto, m.anexo.info], ["a pia", true, "2 KB"]);
  assert.match(((await c.agir(ANA, { acao: "anexo", id: m.id })) as any).link, /^https/);
  await nega(c.agir(BIA, { acao: "anexo", id: m.id }), /não encontrado/);
  await nega(c.agir(ANA, { acao: "enviar", id: (await de(ANA, "0001")).id, chave: randomUUID(), arquivo: { tipo: "text/html", nome: "x", base64: "AA==" } }), /JPG/);
});
test("nota, retorno, transferir, resolver e conversa nova depois", async () => {
  const x = await de(ANA, "0001"), antes = saiu.length;
  await c.agir(ANA, { acao: "nota", id: x.id, texto: "recado" }); await c.enviarFila(); assert.equal(saiu.length, antes);
  await nega(c.agir(ANA, { acao: "retorno", id: x.id, em: relogio - 1, texto: "a" }), /não passou/);
  await c.agir(ANA, { acao: "retorno", id: x.id, em: relogio + 60_000, texto: "ligar" }); assert.equal((await de(ANA, "0001")).retorno.texto, "ligar");
  await c.agir(ANA, { acao: "resolver", id: x.id }); await nega(manda(ANA, x.id, "oi"), /resolvida/i);
  await chega("5515988880001", "voltei, e a obra?"); const y = await de(ANA, "0001"); assert.notEqual(y.id, x.id); assert.equal(y.dono, null);
  await c.agir(ANA, { acao: "assumir", id: y.id }); await c.agir(ANA, { acao: "transferir", id: y.id, setor: "Financeiro", pessoa: "Bia" });
  assert.equal((await de(BIA, "0001")).dono, "Você"); assert.ok(!(await ver(ANA)).conversas.some((z: any) => z.id === y.id));
});
test("configurações: horário, saída da equipe e aviso de fora do horário uma vez", async () => {
  const semana = [null, ...Array(5).fill({ abre: "08:00", fecha: "18:00" }), null];
  const equipe = [{ email: BIA, nome: "Bia", setor: "Financeiro", acesso: "atendente", ativo: false }];
  await nega(c.agir(ADM, { acao: "salvar", dados: { semana: [] }, equipe, assina: "Adm" }), /horários/);
  await c.agir(ADM, { acao: "salvar", dados: { semana, feriados: [], avisoFora: "Fechado agora.", devolverHoras: 2 }, equipe, assina: "Adm" });
  assert.equal((await de(ADM, "0001")).dono, null); await nega(ver(BIA), /liberado/);
  relogio = new Date("2027-01-10T15:00:00Z").getTime(); // domingo
  await chega("5515988880003", "oi"); await chega("5515988880003", "alguém?");
  const x = await de(ADM, "0003"); assert.equal(x.msgs.filter((m: any) => m.auto).length, 1);
  await c.agir(ADM, { acao: "assumir", id: x.id }); relogio += 3 * 3600_000; await c.rodar();
  assert.equal((await de(ADM, "0003")).dono, "Você", "domingo não conta"); // só devolve depois de 2 h de atendimento
  relogio = new Date("2027-01-11T12:45:00Z").getTime(); await c.rodar(); assert.equal((await de(ADM, "0003")).dono, "Você");
  relogio = new Date("2027-01-11T13:00:00Z").getTime(); await c.rodar(); assert.equal((await de(ADM, "0003")).dono, null);
  const novo = (email: string, nome: string) => c.agir(ADM, { acao: "salvar", dados: { semana }, equipe: [{ email, nome, setor: "Obras", acesso: "atendente", ativo: true }], assina: "Adm" });
  await nega(novo("outra@exemplo.com", "ana"), /Já existe alguém/); await nega(novo(ADM, "Eu"), /é o seu/);
});
test("aviso de envio desconhecido não segura a mensagem do cliente; entrega confirma o envio que ficou em dúvida", async () => {
  await c.guardar(evento("messages", { statuses: [{ id: "wamid.outro", status: "sent", timestamp: String(relogio / 1000) }], messages: [{ from: "5515988880005", id: "wamid.mista", timestamp: String(relogio / 1000), type: "text", text: { body: "oi, a obra" } }] }), "mista");
  await c.processar(); const x = await de(ADM, "0005"); assert.equal(x.msgs[0].texto, "oi, a obra"); assert.equal((await ver(ADM)).numero.presas, 0);
  await c.agir(ADM, { acao: "assumir", id: x.id }); const k = randomUUID(), antes = saiu.length;
  falha = () => new Error("timeout"); await manda(ADM, x.id, "caiu a rede", k); await c.enviarFila(); falha = null;
  const m = async () => (await de(ADM, "0005")).msgs.find((y: any) => y.id === k);
  assert.equal((await m()).estado, "falhou"); await status("wamid.tardio", "delivered", { biz_opaque_callback_data: k });
  assert.deepEqual([(await m()).estado, (await m()).erro, saiu.length], ["entregue", undefined, antes]);
  await status("wamid.tardio", "failed", { errors: [{ code: 131026 }] }); await status("wamid.tardio", "sent"); assert.equal((await m()).estado, "falhou");
});
test("o que falha espera cada vez mais antes de tentar de novo", async () => {
  await c.guardar(evento("messages", { messages: [{ id: "wamid.sem", timestamp: "1", type: "text", text: { body: "x" } }] }), "ruim");
  for (let i = 0; i < 30; i++) await c.processar();
  assert.equal((await sql`select tentativas from conecta.eventos where marca = 'ruim'`)[0].tentativas, 1);
  semMidia = true; await chega("5515988880005", "", { type: "image", text: undefined, image: { id: "f9", mime_type: "image/jpeg" } }); for (let i = 0; i < 10; i++) await c.processar();
  semMidia = false; relogio += 60_000; await c.processar(); assert.equal((await de(ADM, "0005")).msgs.at(-1).anexo.pronto, true);
  await sql`update conecta.eventos set processado = now() where marca = 'ruim'`;
});
test("relógio do banco adiantado não atrasa a fila", async () => {
  const [a] = await sql`select (select max(proxima) from conecta.mensagens where tentativas = 0) < now() - interval '1 year' m, (select max(proxima) from conecta.eventos where tentativas = 0) < now() - interval '1 year' e`;
  assert.deepEqual({ ...a }, { m: true, e: true });
});
test("a Meta melhorou ou liberou de novo: volta a enviar", async () => {
  const q = async (campo: string, v: any) => { await c.guardar(evento(campo, v), `v${++n}`); await c.processar(); };
  await q("phone_number_quality_update", { event: "FLAGGED" }); assert.ok((await ver(ADM)).numero.prontasParadas);
  await q("phone_number_quality_update", { event: "UNFLAGGED" }); assert.equal((await ver(ADM)).numero.prontasParadas, undefined);
  const [md] = await sql`select * from conecta.modelos`;
  await q("message_template_status_update", { event: "PAUSED", message_template_name: md.nome_meta }); assert.equal((await ver(ADM)).modelos[0].aprovacao, "recusada");
  await q("message_template_status_update", { event: "REINSTATED", message_template_name: md.nome_meta }); assert.equal((await ver(ADM)).modelos[0].aprovacao, "aprovada");
  await q("account_update", { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "REINSTATE" } }); assert.equal((await ver(ADM)).pausada, false);
});
test("a FixIn começa a conversa: só com autorização, mensagem aprovada e uma vez", async () => {
  const [md] = await sql`select * from conecta.modelos`, antes = saiu.length, chave = randomUUID();
  const p = { acao: "iniciar", chave, nome: "Rui Exemplo", telefone: "+55 (15) 98888-0009", como: "Autorizou por e-mail", modelo: md.id, campos: { nome: "Rui", quando: "terça" } };
  await nega(c.agir(ANA, { ...p, como: "" }), /Escreva/); await nega(c.agir(ANA, { ...p, telefone: "123" }), /telefone/);
  assert.equal((await sql`select 1 from conecta.contatos where telefone like '%80009'`).length, 0, "recusa não deixa contato pela metade");
  await Promise.all([c.agir(ANA, p), c.agir(ANA, p)]); await c.enviarFila();
  assert.equal(saiu.length, antes + 1); assert.equal(saiu.at(-1).to, "5515988880009");
  await nega(c.agir(ANA, { ...p, chave: randomUUID() }), /já tem uma conversa/);
  await chega("551588880009", "oi, recebi"); const x = await de(ANA, "0009"); assert.equal(x.dono, "Você"); assert.equal(x.msgs.at(-1).texto, "oi, recebi");
  await chega("5515988880009", "parar"); await c.agir(ANA, { acao: "resolver", id: x.id }); await nega(c.agir(ANA, { ...p, chave: randomUUID() }), /parar/);
});
test("leitura: nada mudou = resposta curta; resolvidas só quando pede, e só as que a pessoa pode ver", async () => {
  const a = await ver(ADM); assert.ok(a.conversas.every((x: any) => !x.resolvida));
  const de2 = (extra = {}) => c.agir(ADM, { acao: "estado", marca: a.marca, marcaDados: a.marcaDados, ...extra }) as any;
  assert.deepEqual(await de2(), { igual: true }); await chega("5515988880004", "mais uma");
  const b = await de2(); assert.equal(b.dados, undefined); assert.notEqual(b.marca, a.marca); assert.ok((await de2({ marcaDados: "" })).dados);
  const antigas = async (e: string, q = "") => ((await c.agir(e, { acao: "resolvidas", q })) as any).conversas;
  assert.ok((await antigas(ANA)).length); assert.ok((await antigas(ADM, "rui")).every((x: any) => x.cliente === "Rui Exemplo" && x.resolvida)); assert.equal((await antigas(ADM, "%")).length, 0);
});
test("aviso no computador sem dados do cliente; aparelho morto sai da lista; histórico soma", async () => {
  await nega(c.agir(ADM, { acao: "aparelho", endpoint: "https://10.0.0.1/x", p256dh: "a", auth: "b" }), /não aceito/);
  await c.agir(ADM, { acao: "aparelho", endpoint: "https://fcm.googleapis.com/x", p256dh: "a", auth: "b" });
  avisos.length = 0; await chega("5515988880004", "segredo da obra"); await c.rodar(); await c.rodar();
  assert.equal(avisos.length, 1); assert.ok(!/segredo|Cliente|8888/.test(avisos[0]));
  assert.equal((await sql`select count(*)::int n from conecta.aparelhos`)[0].n, 0);
  assert.ok((await ver(ADM)).historico.some((h: any) => h.pessoa === "Ana" && h.conversas >= 1));
  await nega(c.agir(ADM, { acao: "constructor" }), /desconhecido/);
});
test("regras puras e assinatura da Meta", async () => {
  assert.equal(esconderCpf("ligue 15988880001"), "ligue 15988880001"); assert.ok(pediuParar("Parar.")); assert.ok(!pediuParar("não quero parar"));
  assert.equal(textoMeta("Oi {nome}, {quando}!"), "Oi {{1}}, {{2}}!"); assert.deepEqual(camposDe("{a} {b}"), ["a", "b"]); assert.equal(preencher("{a}-{b}", ["1", "2"]), "1-2");
  const s = [null, { abre: "08:00", fecha: "18:00" }, null, null, null, null, null];
  assert.ok(aberto({ semana: s }, new Date("2027-01-04T11:00:00Z"))); assert.ok(!aberto({ semana: s }, new Date("2027-01-04T10:59:00Z"))); assert.ok(!aberto({ semana: s, feriados: ["2027-01-04"] }, new Date("2027-01-04T12:00:00Z")));
  const a = "sha256=" + createHmac("sha256", "k").update("{}").digest("hex");
  assert.ok(await assinaturaOk("{}", a, "k")); assert.ok(!(await assinaturaOk("{ }", a, "k"))); assert.ok(!(await assinaturaOk("{}", a, "")));
});
test("a central não alcança o resto do sistema nem apaga conversa", async () => {
  await assert.rejects(sql`select * from public.orcamentos`, /permission denied/);
  await assert.rejects(sql`delete from conecta.mensagens`, /permission denied/);
});
test("quem entra direto no banco com a chave pública não lê nada", async () => {
  await sql.begin(async (tx: any) => { await tx`set local role anon`; await assert.rejects(tx.savepoint((s: any) => s`select * from conecta.contatos`), /permission denied/); });
});

test("prestador do cadastro cai no canal dele, no setor certo; quem saiu e cliente comum, não", async () => {
  await chega("5515988880077", "Oi, quando cai o meu pagamento?");
  const x = await de(ADM, "0077");
  assert.deepEqual([x.papel, x.cliente, x.setor], ["Prestador", "Diego Ramos", "Financeiro"]);
  await chega("5515988880078", "Oi, quando cai o meu pagamento?");
  assert.notEqual((await de(ADM, "0078")).papel, "Prestador");
  await assert.rejects(sql`select * from public.prestadores`, /permission denied/);
});
test("assunto do prestador", () => {
  for (const [t, a] of [["Já fiz o pix da nota, quando recebo o pagamento?", "Pagamento"], ["Onde mando as fotos do serviço?", "Fotos"], ["Que horas é a visita amanhã?", "Visitas"], ["Terminei a pintura do apartamento", "Ordem de serviço"]]) assert.equal(assuntoPrest(t), a);
});
test("triagem da FixIn: orçamento é do dia a dia, parceria é Comercial, emergência é urgente", () => {
  for (const [t, setor, urgente] of [["Quero um orçamento de pintura", "Orçamentos"], ["Preciso de um pedreiro, podem fazer orçamento?", "Orçamentos"], ["O pintor não apareceu hoje", "Obras"], ["A pintura ficou horrível", "Obras"], ["Preciso da nota fiscal", "Financeiro"],
    ["Somos imobiliária e queremos uma parceria", "Comercial"], ["Sou pintor e quero trabalhar com vocês", "Obras"], ["O cano estourou e está alagando a cozinha", "Orçamentos", true], ["Vou procurar um advogado, a obra ficou péssima", "Obras", true],
    ["Posso apresentar energia solar em parceria?", "Orçamentos"]] as [string, string, boolean?][]) { const r = triar(t); assert.deepEqual([t, r.setor, !!r.urgente], [t, setor, !!urgente]); }
  assert.equal(triar("Bom dia").claro, false);
});
