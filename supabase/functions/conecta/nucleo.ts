// FixIn Conecta: tudo que a central faz, sem depender de Deno (os testes rodam no Node com um Postgres de verdade).
// Regra de ouro: guarda antes de responder, confere de novo antes de enviar e, na dúvida se saiu, NÃO manda outra vez.
import { ACESSOS, JANELA_H, LIMITE_TEXTO, SETORES, aberto, camposDe, digitos, esconderCpf, horasUteis, pediuParar, preencher, textoMeta, triar, triarPrest, type Dados } from "./regras.ts";

export class Recusa extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }
export class ErroMeta extends Error { codigo: number; repetir: boolean; constructor(m: string, codigo: number, repetir: boolean) { super(m); this.codigo = codigo; this.repetir = repetir; } }

/** O que muda entre o servidor real e o teste. */
export interface Meios {
  // deno-lint-ignore no-explicit-any
  sql: any;
  meta: {
    enviar(corpo: Record<string, unknown>): Promise<string>;
    baixar(id: string): Promise<{ bytes: Uint8Array; tipo: string }>;
    subir(bytes: Uint8Array, tipo: string, nome: string): Promise<string>;
    criarModelo(nome: string, texto: string, exemplos: string[]): Promise<void>;
  };
  arquivos: { guardar(caminho: string, bytes: Uint8Array, tipo: string): Promise<void>; ler(caminho: string): Promise<Uint8Array>; link(caminho: string): Promise<string> };
  push(a: { endpoint: string; p256dh: string; auth: string }, corpo: string): Promise<number>;
  agora(): Date;
}
export interface Pessoa { email: string; nome: string; assina: string | null; setor: string; acesso: string; ativo: boolean }
// deno-lint-ignore no-explicit-any
type Linha = any;

const TIPOS: Record<string, { tipo: string; max: number }> = { "image/jpeg": { tipo: "foto", max: 5 }, "image/png": { tipo: "foto", max: 5 }, "application/pdf": { tipo: "pdf", max: 10 } };
const CAMPO: Record<string, string> = { nome: "Maria", codigo: "ORC-0001", quando: "segunda, às 14h", endereco: "Rua Exemplo, 100" };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const kb = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function criar(m: Meios) {
  const { sql } = m;
  const sistema = (tx: Linha, conversa: string, texto: string) => tx`insert into conecta.mensagens (conversa, de, texto, em) values (${conversa}, 'sistema', ${texto}, ${m.agora()})`;

  // ---------- quem vê o quê ----------
  const veTudo = (p: Pessoa) => p.acesso === "admin";
  function podeVer(c: { dono: string | null; setor: string }, p: Pessoa) {
    return veTudo(p) || c.dono === p.email || (c.setor === p.setor && (p.acesso === "gestor" || !c.dono));
  }
  async function pessoa(email: string): Promise<Pessoa> {
    const [p] = await sql`select * from conecta.pessoas where email = ${email.toLowerCase()} and ativo`;
    if (!p) throw new Recusa("O seu login ainda não foi liberado na central. Peça ao administrador.", 403);
    return p;
  }
  /** Trava a conversa durante a mudança: dois cliques ou duas pessoas ao mesmo tempo não se atropelam. */
  async function pegar(tx: Linha, id: string, p: Pessoa) {
    const [c] = await tx`select c.*, k.telefone, k.wa_id, k.nome as cliente, k.consentimento, k.parou_em,
      (select max(em) from conecta.mensagens x where x.conversa = c.id and x.de = 'cliente') as ultima
      from conecta.conversas c join conecta.contatos k on k.id = c.contato where c.id = ${id} for update of c`;
    if (!c || !podeVer(c, p)) throw new Recusa("Conversa não encontrada.", 404);
    return c;
  }
  const minha = (c: Linha, p: Pessoa) => {
    if (c.resolvida) throw new Recusa("Conversa resolvida. Se o cliente escrever de novo, abre outra.");
    if (!c.dono) throw new Recusa("Assuma a conversa para responder.");
    if (c.dono !== p.email) throw new Recusa("Outra pessoa está com esta conversa.");
  };
  const naJanela = (ultima: Date | null) => !!ultima && m.agora().getTime() - new Date(ultima).getTime() < JANELA_H * 3_600_000;

  // ---------- receber ----------
  /** Guarda o aviso da Meta. Se isto falhar, quem chama devolve erro e a Meta manda de novo. */
  async function guardar(bruto: string, marca: string) {
    await sql`insert into conecta.eventos (marca, corpo) values (${marca}, ${sql.json(JSON.parse(bruto))}) on conflict (marca) do nothing`;
  }
  async function processar(limite = 50) {
    const pend = await sql`select id from conecta.eventos where processado is null and tentativas < 20 and proxima <= ${m.agora()} order by id limit ${limite}`;
    for (const { id } of pend) {
      try {
        await sql.begin(async (tx: Linha) => {
          const [e] = await tx`select * from conecta.eventos where id = ${id} and processado is null for update skip locked`;
          if (!e) return;
          for (const en of e.corpo.entry ?? []) for (const ch of en.changes ?? []) await mudanca(tx, ch.field, ch.value ?? {});
          // já virou mensagem: o aviso bruto (que pode ter CPF) é esvaziado; a marca fica para reconhecer repetição
          await tx`update conecta.eventos set processado = ${m.agora()}, corpo = '{}', erro = null where id = ${id}`;
        });
      } catch (err) {
        console.error("evento", id, String(err));
        await sql`update conecta.eventos set tentativas = tentativas + 1, erro = ${String((err as Error).message).slice(0, 300)},
          proxima = ${m.agora()}::timestamptz + least(3600, 30 * 2 ^ tentativas) * interval '1 second' where id = ${id}`;
      }
    }
    await baixarAnexos();
  }
  async function mudanca(tx: Linha, campo: string, v: Linha) {
    if (campo === "phone_number_quality_update") {
      const ruim = /^(FLAGGED|DOWNGRADE|RESTRICT)/i.test(`${v.event}`); // "UNFLAGGED" é notícia boa
      await tx`update conecta.config set numero = numero || ${tx.json({ aviso: v.event ?? null, limite: v.current_limit ?? null })}`;
      if (ruim) await pausarModelos(tx, "A Meta avisou que a qualidade do número caiu.");
      if (v.event === "UNFLAGGED") await tx`update conecta.config set numero = numero - 'prontasParadas'`;
      return;
    }
    if (campo === "account_update") {
      const ev = String(v.event ?? "");
      if (v.ban_info?.waba_ban_state === "REINSTATE") return; // conta devolvida: quem retoma os envios é o administrador
      if (/BAN|RESTRICT|DISABLE|VIOLATION/i.test(ev)) await tx`update conecta.config set pausada = true, motivo_pausa = ${`A Meta avisou: ${ev}. Veja o Gerenciador do WhatsApp antes de retomar.`}`;
      return;
    }
    if (campo === "message_template_status_update") {
      const s = v.event === "APPROVED" || v.event === "REINSTATED" ? "aprovada" : /REJECTED|DISABLED|PAUSED|FLAGGED/.test(v.event) ? "recusada" : "analise";
      await tx`update conecta.modelos set aprovacao = ${s}, motivo = ${v.reason && v.reason !== "NONE" ? String(v.reason) : null} where nome_meta = ${String(v.message_template_name ?? "")}`;
      return;
    }
    if (campo !== "messages") return;
    const nomes = new Map((v.contacts ?? []).map((c: Linha) => [c.wa_id, c.profile?.name]));
    for (const msg of v.messages ?? []) await entrar(tx, msg, String(nomes.get(msg.from) ?? ""));
    for (const st of v.statuses ?? []) await situacao(tx, st);
  }
  const pausarModelos = (tx: Linha, motivo: string) => tx`update conecta.config set numero = numero || ${tx.json({ prontasParadas: motivo })}`;

  async function entrar(tx: Linha, msg: Linha, nome: string) {
    if (msg.type === "reaction") return; // joinha não é pergunta
    // sem número (a pessoa escondeu o telefone): não dá para responder por aqui ainda; fica registrado como erro
    if (!msg.from) throw new Error("mensagem sem telefone");
    const [ja] = await tx`select 1 from conecta.mensagens where wamid = ${msg.id}`;
    if (ja) return;
    const midia = msg[msg.type]?.id ? msg[msg.type] : null;
    const texto = esconderCpf(String(msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title ?? midia?.caption
      ?? (msg.location ? `Localização: https://maps.google.com/?q=${msg.location.latitude},${msg.location.longitude}` : midia ? "" : "O cliente enviou algo que a central ainda não abre.")));
    const em = new Date(Number(msg.timestamp) * 1000 || m.agora());
    const [k] = await tx`insert into conecta.contatos (telefone, wa_id, nome) values (conecta.telefone(${msg.from}), ${msg.from}, ${nome || `Contato ${String(msg.from).slice(-4)}`})
      on conflict (telefone) do update set wa_id = excluded.wa_id returning *`;
    // o "do update" acima já travou o contato: duas mensagens da mesma pessoa entram uma de cada vez
    let [c] = await tx`select * from conecta.conversas where contato = ${k.id} and resolvida is null`;
    const [{ prest }] = await tx`select conecta.prestador(${k.telefone}) as prest`;
    if (prest && k.papel === "Número novo") await tx`update conecta.contatos set papel = 'Prestador', nome = ${prest} where id = ${k.id}`;
    const t = prest ? triarPrest(texto) : triar(texto), nova = !c;
    if (!c) [c] = await tx`insert into conecta.conversas (contato, setor, urgente) values (${k.id}, ${t.setor}, ${!!t.urgente}) returning *`;
    const parar = pediuParar(texto);
    const anexo = midia ? { tipo: msg.type === "image" || msg.type === "sticker" ? "foto" : msg.type === "audio" ? "audio" : "pdf", nome: midia.filename ?? { image: "Foto", audio: "Áudio", video: "Vídeo", sticker: "Figurinha" }[msg.type as string] ?? "Documento", info: "Baixando…", mime: midia.mime_type ?? "", midia: midia.id, tentativas: 0 } : null;
    await tx`insert into conecta.mensagens (conversa, de, texto, em, wamid, anexo, sem_resposta) values (${c.id}, 'cliente', ${texto}, ${em}, ${msg.id}, ${anexo ? tx.json(anexo) : null}, ${parar})`;
    await tx`update conecta.conversas set nao_lidas = nao_lidas + 1, urgente = urgente or ${!!t.urgente}, fora = false,
      setor = case when dono is null and ${!nova && t.claro} and (setor = 'Orçamentos' or ${t.setor === "Comercial"}) then ${t.setor} else setor end where id = ${c.id}`;
    if (nova) await sistema(tx, c.id, t.urgente ? `Marcada como urgente: ${t.motivo}` : t.claro ? `Separada para ${t.setor}: ${t.motivo}` : "Assunto não identificado: a equipe separa");
    if (parar) {
      await tx`update conecta.contatos set parou_em = ${em}, consentimento = null where id = ${k.id}`;
      await sistema(tx, c.id, "Pediu para parar. Não recebe mais mensagens prontas");
      return;
    }
    const [{ dados }] = await tx`select dados from conecta.config`;
    const cfg = dados as Dados;
    if (cfg.avisoFora && !aberto(cfg, em) && naJanela(em)) {
      const [avisou] = await tx`select 1 from conecta.mensagens x join conecta.conversas y on y.id = x.conversa where y.contato = ${k.id} and x.auto and x.em > ${new Date(em.getTime() - 12 * 3_600_000)} limit 1`;
      if (!avisou) await tx`insert into conecta.mensagens (conversa, de, autor, auto, texto, em, estado) values (${c.id}, 'equipe', 'Resposta automática', true, ${cfg.avisoFora}, ${m.agora()}, 'fila')`;
    }
  }
  async function situacao(tx: Linha, st: Linha) {
    const novo = ({ sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" } as Record<string, string>)[st.status];
    if (!novo) return;
    // a Meta devolve o nosso número da mensagem: acha até o envio que ficou sem resposta (queda de rede) ou que ainda não terminou de gravar
    const nosso = UUID.test(st.biz_opaque_callback_data ?? "") ? st.biz_opaque_callback_data : null;
    const [x] = await tx`select id, estado, wamid from conecta.mensagens where wamid = ${st.id} or (id = ${nosso} and wamid is null) for update`;
    if (!x || (x.estado === "falhou" && x.wamid)) return;
    const ordem = ["fila", "enviando", "enviada", "entregue", "lida"];
    if (novo !== "falhou" && ordem.indexOf(novo) <= ordem.indexOf(x.estado)) return;
    await tx`update conecta.mensagens set estado = ${novo}, erro = ${novo === "falhou" ? traduzir(st.errors?.[0]?.code, st.errors?.[0]?.title) : null}, wamid = ${st.id} where id = ${x.id}`;
  }
  /** A Meta guarda a mídia por poucos dias: baixa logo e guarda no arquivo privado da central. */
  async function baixarAnexos() {
    const l = await sql`select id, conversa, anexo from conecta.mensagens where anexo ? 'midia' and (anexo->>'tentativas')::int < 8 and coalesce((anexo->>'depois')::bigint, 0) <= ${m.agora().getTime()} order by ordem desc limit 10`;
    for (const x of l) {
      try {
        const { bytes, tipo } = await m.meta.baixar(x.anexo.midia), caminho = `${x.conversa}/${x.id}`;
        await m.arquivos.guardar(caminho, bytes, tipo);
        const { midia: _m, tentativas: _t, depois: _d, ...resto } = x.anexo;
        await sql`update conecta.mensagens set anexo = ${sql.json({ ...resto, caminho, mime: tipo, info: kb(bytes.length) })} where id = ${x.id}`;
      } catch (e) {
        console.error("anexo", x.id, String(e));
        const n = x.anexo.tentativas + 1;
        await sql`update conecta.mensagens set anexo = anexo || ${sql.json({ tentativas: n, depois: m.agora().getTime() + 2 ** n * 15_000, ...(n >= 8 ? { info: "Não foi possível baixar" } : {}) })} where id = ${x.id}`;
      }
    }
  }

  // ---------- enviar ----------
  function traduzir(codigo?: number, titulo?: string) {
    return ({ 131026: "Esse número não tem WhatsApp ou não pode receber.", 131047: "Passaram 24 horas da última mensagem do cliente.", 131042: "Falta forma de pagamento na Meta.", 131049: "A Meta segurou esta mensagem para não cansar o cliente.", 190: "A chave da Meta venceu.", 132001: "Mensagem pronta ainda não aprovada.", 132015: "Mensagem pronta pausada pela Meta.", 131050: "O cliente pediu para não receber." } as Record<number, string>)[codigo ?? 0] ?? (titulo || "A Meta recusou o envio.");
  }
  async function enviarFila(limite = 40) {
    // ficou "enviando" e ninguém terminou: não dá para saber se saiu, então avisa em vez de mandar duas vezes
    await sql`update conecta.mensagens set estado = 'falhou', erro = 'Não sabemos se chegou. Confira com o cliente antes de repetir.' where estado = 'enviando' and pegou_em < ${new Date(m.agora().getTime() - 5 * 60_000)}`;
    let n = 0;
    for (; n < limite; n++) {
      // uma por conversa e na ordem: a segunda mensagem não passa na frente da primeira
      const [x] = await sql`update conecta.mensagens set estado = 'enviando', pegou_em = ${m.agora()}, tentativas = tentativas + 1 where id = (
        select q.id from conecta.mensagens q where q.estado = 'fila' and q.proxima <= ${m.agora()} and not (select pausada from conecta.config)
          and not exists (select 1 from conecta.mensagens a where a.conversa = q.conversa and a.ordem < q.ordem and a.estado in ('fila','enviando'))
        order by q.ordem limit 1 for update skip locked) and estado = 'fila' returning *`;
      if (!x) break;
      const [k] = await sql`select k.*, (select max(em) from conecta.mensagens y where y.conversa = ${x.conversa} and y.de = 'cliente') as ultima from conecta.conversas c join conecta.contatos k on k.id = c.contato where c.id = ${x.conversa}`;
      const falhar = (erro: string) => sql`update conecta.mensagens set estado = 'falhou', erro = ${erro} where id = ${x.id} and estado = 'enviando'`;
      // a situação pode ter mudado enquanto a mensagem esperava
      const [cf] = await sql`select numero from conecta.config`;
      if (x.modelo && cf.numero.prontasParadas) { await falhar(`Mensagens prontas paradas. ${cf.numero.prontasParadas}`); continue; }
      if (x.modelo ? k.parou_em || !k.consentimento : !naJanela(k.ultima)) { await falhar(x.modelo ? "O cliente não autoriza receber mensagens." : traduzir(131047)); continue; }
      try {
        const para = { messaging_product: "whatsapp", to: k.wa_id ?? `55${k.telefone}`, biz_opaque_callback_data: x.id };
        let corpo: Record<string, unknown>;
        if (x.modelo) {
          const [md] = await sql`select * from conecta.modelos where id = ${x.modelo}`;
          if (md.aprovacao !== "aprovada") { await falhar(traduzir(132001)); continue; }
          corpo = { ...para, type: "template", template: { name: md.nome_meta, language: { code: "pt_BR" }, components: x.parametros?.length ? [{ type: "body", parameters: x.parametros.map((text: string) => ({ type: "text", text })) }] : [] } };
        } else if (x.anexo) {
          const id = await m.meta.subir(await m.arquivos.ler(x.anexo.caminho), x.anexo.mime, x.anexo.nome);
          corpo = x.anexo.tipo === "foto" ? { ...para, type: "image", image: { id } } : { ...para, type: "document", document: { id, filename: x.anexo.nome } };
        } else corpo = { ...para, type: "text", text: { body: x.assinatura ? `*${x.assinatura}:*\n${x.texto}` : x.texto } };
        const wamid = await m.meta.enviar(corpo);
        // o "entregue" da Meta pode ter chegado antes desta linha: não volta para "enviada"
        await sql`update conecta.mensagens set wamid = ${wamid}, estado = case when estado = 'enviando' then 'enviada' else estado end where id = ${x.id}`;
      } catch (e) {
        if (e instanceof ErroMeta && e.repetir && x.tentativas < 5) {
          await sql`update conecta.mensagens set estado = 'fila', proxima = ${new Date(m.agora().getTime() + 2 ** x.tentativas * 30_000)} where id = ${x.id}`;
        } else if (e instanceof ErroMeta) {
          await falhar(traduzir(e.codigo, e.message));
          if (e.codigo === 190 || e.codigo === 131042) { await sql`update conecta.config set pausada = true, motivo_pausa = ${traduzir(e.codigo)}`; break; }
        } else await falhar("Não sabemos se chegou. Confira com o cliente antes de repetir.");
      }
    }
    return n;
  }

  /** De minuto em minuto. */
  async function rodar() {
    await processar();
    const [{ dados }] = await sql`select dados from conecta.config`;
    const horas = Number((dados as Dados).devolverHoras);
    if (horas >= 1) {
      const limite = new Date(m.agora().getTime() - horas * 3_600_000);
      // quem espera desde a primeira mensagem do cliente depois da última resposta da equipe
      const l = await sql`select * from (select c.id, c.dono, p.nome, (
        select min(x.em) from conecta.mensagens x where x.conversa = c.id and x.de = 'cliente' and not x.sem_resposta and x.ordem > coalesce(
          (select max(r.ordem) from conecta.mensagens r where r.conversa = c.id and r.de = 'equipe' and not r.auto and r.estado <> 'falhou'), 0)) desde
        from conecta.conversas c join conecta.pessoas p on p.email = c.dono where c.resolvida is null) y where desde < ${limite}`;
      // só conta o horário de atendimento: noite e fim de semana não tiram a conversa de ninguém
      for (const c of l) if (horasUteis(dados as Dados, c.desde, m.agora(), horas) >= horas) await sql.begin(async (tx: Linha) => {
        const [ok] = await tx`update conecta.conversas set dono = null where id = ${c.id} and dono = ${c.dono} returning id`;
        if (ok) await sistema(tx, c.id, `Voltou para a fila: ${c.nome} ficou ${horas} h de atendimento sem responder`);
      });
    }
    const enviadas = await enviarFila();
    await avisarAparelhos();
    return { enviadas };
  }

  /** Aviso no computador com o aplicativo fechado: só quantas esperam, sem nome nem texto do cliente. */
  async function avisarAparelhos() {
    const novas = await sql`update conecta.config set numero = numero || jsonb_build_object('avisouAte', (select coalesce(max(ordem), 0) from conecta.mensagens))
      where (select coalesce(max(ordem), 0) from conecta.mensagens where de = 'cliente') > coalesce((numero->>'avisouAte')::bigint, 0) returning 1`;
    if (!novas.length) return;
    const ap = await sql`select a.*, p.nome, p.setor, p.acesso, p.ativo from conecta.aparelhos a join conecta.pessoas p using (email) where p.ativo`;
    const abertas = await sql`select dono, setor from conecta.conversas where resolvida is null and nao_lidas > 0`;
    for (const a of ap) {
      const n = abertas.filter((c: Linha) => podeVer(c, a) && (!c.dono || c.dono === a.email)).length;
      if (!n) continue;
      const s = await m.push(a, JSON.stringify({ titulo: "FixIn Conecta", corpo: n === 1 ? "1 conversa com mensagem nova" : `${n} conversas com mensagem nova`, n })).catch(() => 0);
      if (s === 404 || s === 410) await sql`delete from conecta.aparelhos where endpoint = ${a.endpoint}`;
    }
  }

  // ---------- o que a tela mostra ----------
  type Quem = (e: string | null) => string | null;
  const quemE = (p: Pessoa, equipe: Pessoa[]): Quem => { const nome = new Map(equipe.map((x) => [x.email, x.nome])); return (e) => (e === p.email ? "Você" : e ? nome.get(e) ?? e : null); };
  async function montar(cs: Linha[], quem: Quem, modelos: Linha[]) {
    const ms = cs.length ? await sql`select * from (select x.*, row_number() over (partition by conversa order by ordem desc) n from conecta.mensagens x where conversa in ${sql(cs.map((c: Linha) => c.id))}) y where n <= 60 order by ordem` : [];
    const por = new Map<string, Linha[]>();
    for (const x of ms) por.set(x.conversa, [...(por.get(x.conversa) ?? []), {
      id: x.id, de: x.de, autor: x.autor ? quem(x.autor) : undefined, texto: x.texto, em: +x.em, estado: x.estado === "enviando" ? "fila" : x.estado ?? undefined, erro: x.erro ?? undefined,
      modelo: x.modelo ? modelos.find((y: Linha) => y.id === x.modelo)?.nome ?? "Mensagem pronta" : undefined, assinatura: x.assinatura ?? undefined, auto: x.auto || undefined, semResposta: x.sem_resposta || undefined,
      anexo: x.anexo ? { tipo: x.anexo.tipo, nome: x.anexo.nome, info: x.anexo.info, pronto: !!x.anexo.caminho } : undefined }]);
    return cs.map((c: Linha) => ({
      id: c.id, cliente: c.cliente, papel: c.papel, telefone: c.telefone.replace(/^(\d\d)(\d{4,5})(\d{4})$/, "($1) $2-$3"), imob: c.imob ?? undefined, setor: c.setor, dono: quem(c.dono), resolvida: !!c.resolvida,
      naoLidas: c.nao_lidas, consentimento: c.consentimento, parou: !!c.parou_em, fora: c.fora || undefined, urgente: c.urgente || undefined, setorAntes: c.setor_antes ?? undefined,
      retorno: c.retorno_em ? { em: +c.retorno_em, texto: c.retorno_texto } : undefined, msgs: por.get(c.id) ?? [] }));
  }
  /** Resolvidas ficam fora da leitura de sempre: só vêm quando alguém abre a aba ou procura. */
  async function resolvidas(p: Pessoa, b: Linha) {
    const q = String(b.q ?? "").trim().slice(0, 60), como = `%${q.replace(/[\\%_]/g, "\\$&")}%`, fone = q.replace(/\D/g, "");
    const cs = await sql`select c.*, k.nome as cliente, k.papel, k.telefone, k.imob, k.consentimento, k.parou_em from conecta.conversas c join conecta.contatos k on k.id = c.contato
      where c.resolvida is not null and (${veTudo(p)} or c.dono = ${p.email} or (c.setor = ${p.setor} and (${p.acesso === "gestor"} or c.dono is null)))
        and (${!q} or k.nome ilike ${como} or k.imob ilike ${como} or (${fone.length > 3} and k.telefone like ${`%${fone}%`}))
      order by c.resolvida desc limit 60`;
    return { conversas: await montar(cs, quemE(p, await sql`select * from conecta.pessoas`), await sql`select id, nome from conecta.modelos`) };
  }
  async function estado(p: Pessoa, b: Linha = {}) {
    // o "retrato" do banco só muda quando alguém grava alguma coisa: igual ao anterior = nada para reler
    const [{ marca }] = await sql`select md5(${p.email} || pg_current_snapshot()::text) marca`;
    if (b.marca === marca) return { igual: true };
    const [cfg] = await sql`select *, md5(dados::text) as marca from conecta.config`;
    const equipe: Pessoa[] = await sql`select * from conecta.pessoas order by nome`;
    const quem = quemE(p, equipe);
    const modelos = await sql`select id, nome, texto, aprovacao from conecta.modelos where ativo order by nome`;
    const cs = await sql`select c.*, k.nome as cliente, k.papel, k.telefone, k.imob, k.consentimento, k.parou_em from conecta.conversas c join conecta.contatos k on k.id = c.contato
      where c.resolvida is null and (${veTudo(p)} or c.dono = ${p.email} or (c.setor = ${p.setor} and (${p.acesso === "gestor"} or c.dono is null)))
      order by c.criada desc limit 500`;
    const conversas = await montar(cs, quem, modelos);
    const inicioMes = new Date(m.agora()); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
    const [mes] = await sql`select count(*) filter (where modelo is null)::int comuns, count(*) filter (where modelo is not null)::int prontas from conecta.mensagens where de = 'equipe' and estado in ('enviada','entregue','lida') and em >= ${inicioMes}`;
    const { avisouAte: _a, ...numero } = cfg.numero;
    // aviso da Meta que não conseguimos ler: o administrador precisa saber
    if (veTudo(p)) numero.presas = (await sql`select count(*)::int n from conecta.eventos where processado is null and tentativas >= 3`)[0].n;
    return {
      eu: { nome: p.nome, assina: p.assina ?? p.nome, setor: p.setor, acesso: p.acesso }, pausada: cfg.pausada, motivoPausa: cfg.motivo_pausa, numero: { ...numero, ...mes }, marcaDados: cfg.marca, dados: b.marcaDados === cfg.marca ? undefined : cfg.dados, modelos,
      equipe: equipe.filter((x) => x.email !== p.email).map((x) => ({ nome: x.nome, setor: x.setor, acesso: x.acesso, ativo: x.ativo, ...(veTudo(p) ? { email: x.email } : {}) })),
      marca, conversas, historico: await historico(p, quem),
    };
  }
  async function historico(p: Pessoa, quem: Quem) {
    const l = await sql`with r as (
        select c.id, c.setor, coalesce(k.imob, 'Sem imobiliária') imob, x.autor, x.em,
          (select min(y.em) from conecta.mensagens y where y.conversa = c.id and y.de = 'cliente') chegou, row_number() over (partition by c.id order by x.ordem) n
        from conecta.mensagens x join conecta.conversas c on c.id = x.conversa join conecta.contatos k on k.id = c.contato
        where x.de = 'equipe' and not x.auto and x.estado <> 'falhou' and x.em > ${new Date(m.agora().getTime() - 30 * 86_400_000)})
      select d.dias, autor, setor, imob, count(*)::int conversas, round(avg(greatest(0, extract(epoch from em - chegou) / 60)))::int resposta
      from r cross join (values (7), (30)) d(dias) where n = 1 and chegou is not null and em > ${m.agora()}::timestamptz - d.dias * interval '1 day'
        and (${veTudo(p)} or autor = ${p.email} or (${p.acesso === "gestor"} and setor = ${p.setor})) group by 1, 2, 3, 4 order by 1, 2, 3, 4`;
    return l.map((x: Linha) => ({ pessoa: quem(x.autor), setor: x.setor, imob: x.imob, dias: x.dias, conversas: x.conversas, respostaMin: x.resposta }));
  }

  // ---------- o que a equipe faz ----------
  const texto = (v: unknown, max: number) => { const t = String(v ?? "").trim(); if (!t) throw new Recusa("Escreva o texto."); if (t.length > max) throw new Recusa(`O texto passou de ${max} letras.`); return t; };
  const setorDe = (v: unknown) => { if (!SETORES.includes(v as never)) throw new Recusa("Setor inválido."); return v as string; };
  const uuid = (v: unknown) => { if (!UUID.test(String(v))) throw new Recusa("Pedido inválido."); return String(v); };
  const soAdmin = (p: Pessoa) => { if (p.acesso !== "admin") throw new Recusa("Só o administrador.", 403); };
  const naConversa = (id: unknown, p: Pessoa, f: (tx: Linha, c: Linha) => Promise<unknown>) => sql.begin(async (tx: Linha) => f(tx, await pegar(tx, uuid(id), p)));

  /** Mensagem pronta aprovada, para quem autorizou. "c" traz a autorização do contato. */
  async function pronta(tx: Linha, id: string, c: Linha, p: Pessoa, b: Linha) {
    const [cfg] = await tx`select numero from conecta.config`;
    const [md] = await tx`select * from conecta.modelos where id = ${uuid(b.modelo)} and ativo`;
    if (!md || md.aprovacao !== "aprovada") throw new Recusa("Esta mensagem ainda não foi aprovada pela Meta.");
    if (c.parou_em) throw new Recusa("Este cliente pediu para parar.");
    if (!c.consentimento) throw new Recusa("Este cliente ainda não autorizou receber mensagens da FixIn.");
    if (cfg.numero.prontasParadas) throw new Recusa(`Mensagens prontas paradas. ${cfg.numero.prontasParadas}`);
    const campos = camposDe(md.texto), v = campos.map((k: string) => String(b.campos?.[k] ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
    const falta = campos.find((_: string, i: number) => !v[i]);
    if (falta) throw new Recusa(`Falta preencher: ${falta}.`);
    await tx`insert into conecta.mensagens (id, conversa, de, autor, texto, em, estado, modelo, parametros) values (${id}, ${c.id}, 'equipe', ${p.email}, ${preencher(md.texto, v)}, ${m.agora()}, 'fila', ${md.id}, ${tx.json(v)})`;
  }

  const ACOES: Record<string, (p: Pessoa, b: Linha) => Promise<unknown>> = {
    estado,
    resolvidas,
    lida: (p, b) => naConversa(b.id, p, async (tx, c) => { if (c.dono === p.email) await tx`update conecta.conversas set nao_lidas = 0 where id = ${c.id}`; }),
    assumir: (p, b) => naConversa(b.id, p, async (tx, c) => {
      if (c.resolvida) throw new Recusa("Conversa resolvida.");
      if (c.dono === p.email) return;
      // "de" é quem a tela mostrava: se outra pessoa pegou nesse meio tempo, avisa em vez de tomar dela
      if (c.dono && !b.tomar) throw new Recusa("Outra pessoa acabou de assumir esta conversa.", 409);
      await tx`update conecta.conversas set dono = ${p.email}, nao_lidas = 0 where id = ${c.id}`;
      await sistema(tx, c.id, `${p.nome} assumiu a conversa`);
    }),
    transferir: (p, b) => naConversa(b.id, p, async (tx, c) => {
      minha(c, p);
      const setor = setorDe(b.setor);
      let para: Linha = null;
      if (b.pessoa) { [para] = await tx`select * from conecta.pessoas where nome = ${String(b.pessoa)} and ativo`; if (!para) throw new Recusa("Essa pessoa não está atendendo."); }
      await tx`update conecta.conversas set setor = ${setor}, fora = false, dono = ${para?.email ?? null} where id = ${c.id}`;
      await sistema(tx, c.id, `${p.nome} transferiu para ${para ? `${para.nome}, em ` : "a fila de "}${setor}`);
    }),
    separar: (p, b) => naConversa(b.id, p, async (tx, c) => {
      const nome = ({ atendimento: "Atendimento", comercial: "Comercial", fora: "Fora do assunto" } as Record<string, string>)[b.para];
      if (!nome) throw new Recusa("Assunto inválido.");
      const setor = b.para === "comercial" ? "Comercial" : c.setor === "Comercial" ? c.setor_antes ?? "Orçamentos" : c.setor;
      await tx`update conecta.conversas set fora = ${b.para === "fora"}, setor = ${setor}, setor_antes = ${c.setor === "Comercial" ? c.setor_antes : c.setor} where id = ${c.id}`;
      await sistema(tx, c.id, `${p.nome} separou como ${nome}`);
    }),
    resolver: (p, b) => naConversa(b.id, p, async (tx, c) => {
      minha(c, p);
      await tx`update conecta.conversas set resolvida = ${m.agora()}, nao_lidas = 0, retorno_em = null, retorno_texto = null where id = ${c.id}`;
      await sistema(tx, c.id, `Conversa resolvida por ${p.nome}`);
    }),
    nota: (p, b) => naConversa(b.id, p, (tx, c) => tx`insert into conecta.mensagens (conversa, de, autor, texto, em) values (${c.id}, 'nota', ${p.email}, ${esconderCpf(texto(b.texto, 1000))}, ${m.agora()})`),
    retorno: (p, b) => naConversa(b.id, p, async (tx, c) => {
      if (c.resolvida) throw new Recusa("Conversa resolvida.");
      if (!b.em) { await tx`update conecta.conversas set retorno_em = null, retorno_texto = null where id = ${c.id}`; return sistema(tx, c.id, "Retorno feito"); }
      const em = new Date(Number(b.em)), t = esconderCpf(texto(b.texto, 140));
      if (!(em > m.agora())) throw new Recusa("Escolha uma hora que ainda não passou.");
      await tx`update conecta.conversas set retorno_em = ${em}, retorno_texto = ${t} where id = ${c.id}`;
      await sistema(tx, c.id, `${p.nome} marcou retorno para ${em.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}: ${t}`);
    }),
    /** Autorização dita pelo cliente: fica quem registrou e quando. */
    autorizou: (p, b) => naConversa(b.id, p, async (tx, c) => {
      minha(c, p);
      const como = texto(b.como, 120);
      await tx`update conecta.contatos set consentimento = ${como}, consentimento_em = ${m.agora()}, consentimento_por = ${p.email}, parou_em = null where id = ${c.contato}`;
      await sistema(tx, c.id, `${p.nome} registrou a autorização para mensagens: ${como}`);
    }),
    contato: (p, b) => naConversa(b.id, p, async (tx, c) => {
      minha(c, p);
      await tx`update conecta.contatos set nome = ${texto(b.nome, 80)}, papel = ${texto(b.papel, 40)}, imob = ${String(b.imob ?? "").trim().slice(0, 80) || null} where id = ${c.contato}`;
    }),
    enviar: async (p, b) => {
      const id = uuid(b.chave); // a tela cria o número da mensagem: clicar duas vezes ou repetir por queda de rede não envia duas
      let arq: { tipo: string; info: string; caminho: string } | null = null;
      if (b.arquivo && !b.modelo) {
        const t = TIPOS[b.arquivo.tipo];
        if (!t) throw new Recusa("Envie foto JPG, PNG ou um PDF.");
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(String(b.arquivo.base64)), (x) => x.charCodeAt(0)); } catch { throw new Recusa("O arquivo chegou incompleto."); }
        if (!bytes.length || bytes.length > t.max * 1_048_576) throw new Recusa(`O arquivo precisa ter até ${t.max} MB.`);
        await naConversa(b.id, p, async (_tx, c) => minha(c, p)); // confere antes de guardar; a gravação do arquivo não segura a conversa
        const caminho = `${uuid(b.id)}/${id}`;
        await m.arquivos.guardar(caminho, bytes, b.arquivo.tipo);
        arq = { tipo: t.tipo, info: kb(bytes.length), caminho };
      }
      await naConversa(b.id, p, async (tx, c) => {
        minha(c, p);
        const [ja] = await tx`select 1 from conecta.mensagens where id = ${id}`;
        if (ja) return;
        const [cfg] = await tx`select * from conecta.config`;
        if (b.modelo) {
          await pronta(tx, id, c, p, b);
        } else {
          if (!naJanela(c.ultima)) throw new Recusa("Passaram 24 horas da última mensagem do cliente. Agora só dá para enviar uma mensagem pronta.");
          const assina = (cfg.dados as Dados).assinar === false ? null : p.assina ?? p.nome;
          if (b.arquivo) {
            await tx`insert into conecta.mensagens (id, conversa, de, autor, em, estado, anexo) values (${id}, ${c.id}, 'equipe', ${p.email}, ${m.agora()}, 'fila', ${tx.json({ tipo: arq!.tipo, nome: String(b.arquivo.nome).slice(0, 120), info: arq!.info, mime: b.arquivo.tipo, caminho: arq!.caminho })})`;
          } else {
            const t = esconderCpf(texto(b.texto, LIMITE_TEXTO));
            if (t.length + (assina ? assina.length + 4 : 0) > LIMITE_TEXTO) throw new Recusa("O texto passou do limite do WhatsApp.");
            await tx`insert into conecta.mensagens (id, conversa, de, autor, texto, em, estado, assinatura) values (${id}, ${c.id}, 'equipe', ${p.email}, ${t}, ${m.agora()}, 'fila', ${assina})`;
          }
        }
        await tx`update conecta.conversas set nao_lidas = 0 where id = ${c.id}`;
      });
      return { enviar: true };
    },
    /** A FixIn fala primeiro: só com mensagem pronta e autorização registrada. */
    iniciar: async (p, b) => {
      const id = uuid(b.chave), fone = digitos(b.telefone);
      if (!/^[1-9]\d{9,10}$/.test(fone)) throw new Recusa("Confira o telefone: DDD e número.");
      const nome = texto(b.nome, 80);
      const conversa = await sql.begin(async (tx: Linha) => {
        // o "do update" trava o contato: dois pedidos juntos para o mesmo número entram um de cada vez
        const [k] = await tx`insert into conecta.contatos (telefone, nome) values (conecta.telefone(${fone}), ${nome}) on conflict (telefone) do update set telefone = excluded.telefone returning *`;
        const [ja] = await tx`select conversa from conecta.mensagens where id = ${id} and autor = ${p.email}`;
        if (ja) return ja.conversa; // clique duplo ou repetição por queda de rede
        const [ab] = await tx`select setor from conecta.conversas where contato = ${k.id} and resolvida is null`;
        if (ab) throw new Recusa(`Este cliente já tem uma conversa aberta em ${ab.setor}.`, 409);
        if (k.parou_em) throw new Recusa("Este cliente pediu para parar. Só ele pode voltar a escrever.");
        if (!k.consentimento) {
          k.consentimento = texto(b.como, 120);
          await tx`update conecta.contatos set consentimento = ${k.consentimento}, consentimento_em = ${m.agora()}, consentimento_por = ${p.email} where id = ${k.id}`;
        }
        const [c] = await tx`insert into conecta.conversas (contato, setor, dono) values (${k.id}, ${p.setor}, ${p.email}) returning id`;
        await sistema(tx, c.id, `${p.nome} iniciou a conversa. Autorização: ${k.consentimento}`);
        await pronta(tx, id, { ...k, id: c.id }, p, b);
        return c.id;
      });
      return { enviar: true, conversa };
    },
    anexo: async (p, b) => {
      const [x] = await sql`select x.anexo, c.dono, c.setor from conecta.mensagens x join conecta.conversas c on c.id = x.conversa where x.id = ${uuid(b.id)}`;
      if (!x?.anexo?.caminho || !podeVer(x, p)) throw new Recusa("Arquivo não encontrado.", 404);
      return { link: await m.arquivos.link(x.anexo.caminho) };
    },
    pausar: async (p, b) => { soAdmin(p); await sql`update conecta.config set pausada = ${!!b.sim}, motivo_pausa = ${b.sim ? `Pausado por ${p.nome}` : null}`; return { enviar: !b.sim }; },
    liberarProntas: async (p) => { soAdmin(p); await sql`update conecta.config set numero = numero - 'prontasParadas'`; },
    salvar: async (p, b) => {
      soAdmin(p);
      const d = b.dados ?? {};
      if (!Array.isArray(d.semana) || d.semana.length !== 7 || d.semana.some((h: Linha) => h && !(h.abre < h.fecha))) throw new Recusa("Confira os horários de atendimento.");
      if (JSON.stringify(d).length > 2_000_000) throw new Recusa("As fotos ficaram grandes demais.");
      await sql.begin(async (tx: Linha) => {
        const antes = await tx`select * from conecta.pessoas for update`;
        for (const x of b.equipe ?? []) {
          const email = String(x.email ?? "").trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Recusa(`Falta o e-mail de ${x.nome}.`);
          if (email === p.email) throw new Recusa("Este e-mail é o seu: o seu próprio acesso não muda por aqui.");
          if (!ACESSOS.includes(x.acesso)) throw new Recusa("Acesso inválido.");
          await tx`insert into conecta.pessoas (email, nome, setor, acesso, ativo) values (${email}, ${texto(x.nome, 60)}, ${setorDe(x.setor)}, ${x.acesso}, ${!!x.ativo})
            on conflict (email) do update set nome = excluded.nome, setor = excluded.setor, acesso = excluded.acesso, ativo = excluded.ativo`
            .catch((e: { code?: string }) => { throw e.code === "23505" ? new Recusa(`Já existe alguém com o nome ${x.nome}. Use um nome diferente, com sobrenome.`) : e; });
          // quem saiu do atendimento não fica com conversa presa
          if (!x.ativo && antes.some((a: Linha) => a.email === email)) for (const c of await tx`update conecta.conversas set dono = null where dono = ${email} and resolvida is null returning id`) await sistema(tx, c.id, `Voltou para a fila: ${x.nome} saiu do atendimento`);
        }
        await tx`update conecta.pessoas set assina = ${texto(b.assina, 40)} where email = ${p.email}`;
        await tx`update conecta.config set dados = ${tx.json(d)}`;
      });
    },
    novoModelo: async (p, b) => {
      soAdmin(p);
      const nome = texto(b.nome, 60), t = texto(b.texto, 1024), campos = camposDe(t);
      if (campos.some((c) => !(c in CAMPO)) || /[{}]/.test(t.replace(/\{[a-z]+\}/g, ""))) throw new Recusa("Use só {nome}, {codigo}, {quando} e {endereco}.");
      // a Meta recusa campo no começo ou no fim
      if (/^\{|\}[\s.!?]*$/.test(t)) throw new Recusa("O texto não pode começar nem terminar com um campo.");
      const nomeMeta = `conecta_${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40)}_${m.agora().getTime().toString(36)}`;
      await m.meta.criarModelo(nomeMeta, textoMeta(t), campos.map((c) => CAMPO[c]));
      await sql`insert into conecta.modelos (nome, nome_meta, texto) values (${nome}, ${nomeMeta}, ${t})`;
    },
    tirarModelo: async (p, b) => { soAdmin(p); await sql`update conecta.modelos set ativo = false where id = ${uuid(b.modelo)}`; },
    aparelho: async (p, b) => {
      const u = new URL(String(b.endpoint));
      if (u.protocol !== "https:" || !/(^|\.)(googleapis\.com|mozilla\.com|windows\.com|apple\.com)$/.test(u.hostname)) throw new Recusa("Navegador não aceito para avisos.");
      await sql`insert into conecta.aparelhos (endpoint, email, p256dh, auth) values (${u.href}, ${p.email}, ${String(b.p256dh)}, ${String(b.auth)}) on conflict (endpoint) do update set email = excluded.email, p256dh = excluded.p256dh, auth = excluded.auth`;
    },
  };
  async function agir(email: string, b: Linha) {
    const f = Object.hasOwn(ACOES, b.acao) ? ACOES[b.acao] : null;
    if (!f) throw new Recusa("Pedido desconhecido.");
    return f(await pessoa(email), b);
  }
  return { guardar, processar, enviarFila, rodar, agir };
}
