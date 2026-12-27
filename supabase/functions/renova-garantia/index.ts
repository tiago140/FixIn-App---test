// App Fixin · API "renova-garantia": o painel Renova pede orçamento (garantia, rescisão), consulta o andamento e APROVA.
// Autenticação: cabeçalho x-renova-token igual ao token de renova_integracao (só service role lê).
// 01/12/2026 — PRÉ-ORÇAMENTOS RV-ORC: pedido de RESCISÃO com itens não vira orçamento FixIn: fica em rv_orcamentos (código RV-ORC-0000,
// fora do caixa e da lista, some em 15 dias). A FixIn precifica sozinha (/api/renova/precificar). A consulta devolve SEMPRE os dois
// orçamentos juntos (pdf_url = oficial FixIn com QR/links de pagamento, pdf2_url = Orçamento 2), links abertos por 7 dias. Quando o painel Renova clica em
// "Aprovado" (acao "aprovar"), o RV-ORC vira orçamento FixIn definitivo e entra no fluxo (caixa etc.); o pagar_url/QR não muda.
// CLIENTE: identifica a imobiliária (id/slug/nome) em clientes; se não identificar, o cliente é a própria FixIn ("FixIn - Reformas").
// 04/12/2026 — cada item pode trazer `responsavel` ("locatario" | "locador"). Com os DOIS responsáveis no mesmo pedido, a FixIn cria DOIS orçamentos
// separados (um do locatário e um do locador), cada um com seus 2 PDFs, seu total e seu link de pagamento. A resposta traz `orcamentos` (lista) e
// `orcamento` (o do locatário, por compatibilidade). Item sem responsável, junto com itens de responsável, vai para o locatário.
// A ocorrência pode trazer `tipo_imovel` ("apartamento" | "casa") e `padrao` ("baixo" | "medio" | "alto"): definem o valor da faxina geral.
// Aprovar com `ocorrencia_id` só vale quando o pedido gerou UM orçamento; com dois, aprove pelo `id` de cada um.
// Ações: criar | status | aprovar. Garantia e pedidos sem itens seguem como orçamento FixIn comum.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-renova-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const STATUS = { pendente: "Recebido pela Fixin", em_preparacao: "Fixin montando o orçamento", enviado: "Orçamento pronto", aprovado: "Aprovado", rejeitado: "Recusado", em_execucao: "Reparo em execução", finalizado: "Reparo concluído" } as Record<string, string>;
const PRONTO = ["enviado", "aprovado", "em_execucao", "finalizado"];
const APP = "https://app.fixinreformas.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const semAcento = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const responsavelDe = (v: unknown): string | null => { const t = semAcento(v); if (/^locat|inquilino/.test(t)) return "locatario"; if (/^locad|proprietari/.test(t)) return "locador"; return null; };
const ROT = { locatario: "Locatário", locador: "Locador" } as Record<string, string>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, motivo: "use POST" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: integ } = await db.from("renova_integracao").select("*").eq("id", 1).maybeSingle();
  if (!integ?.token || req.headers.get("x-renova-token") !== integ.token) return json({ ok: false, motivo: "não autorizado" }, 401);
  let b: any = {}; try { b = await req.json(); } catch { /* vazio */ }

  // Cliente do pedido: a imobiliária (id/slug do portal ou nome); sem identificar -> a própria FixIn
  const clienteDoPedido = async (g: any) => {
    const ref = String(g.imobiliaria_id || g.imobiliaria_slug || g.imobiliaria || "").trim();
    if (ref) {
      const slug = ref.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const { data: a } = await db.from("clientes").select("id").in("renova_imobiliaria_id", [ref, slug]).limit(1);
      if (a?.[0]) return a[0].id;
      const limpo = ref.replace(/[%,()_]/g, "").trim();
      if (limpo.length >= 3) {
        const { data: n } = await db.from("clientes").select("id").ilike("nome", `%${limpo}%`).limit(1);
        if (n?.[0]) return n[0].id;
      }
    }
    const { data: fx } = await db.from("clientes").select("id").ilike("nome", "FixIn - Reformas").limit(1);
    if (fx?.[0]) return fx[0].id;
    throw new Error("cliente FixIn não encontrado");
  };
  // link que abre FORA da FixIn (o caminho /api/arquivo/... é relativo e exige login: dava 404 no portal da Renova)
  const linkPath = async (path: string | null) => {
    if (!path) return null;
    const { data } = await db.storage.from("orcamentos-pdfs").createSignedUrl(path, 60 * 60 * 24 * 7);
    return data?.signedUrl || null;
  };
  const linkPdf = async (u: unknown) => {
    if (!u) return null;
    const m = String(u).match(/\/api\/arquivo\/orcamentos-pdfs\/([^?]+)/);
    if (!m) return String(u).startsWith("/") ? APP + String(u) : String(u);
    return await linkPath(m[1].split("/").map(decodeURIComponent).join("/"));
  };
  const resumo = async (o: any) => {
    const pronto = PRONTO.includes(o.status);
    let itens: unknown = undefined;
    if (pronto) { const r = await db.rpc("renova_itens_orcamento", { p_id: o.id }); if (!r.error && Array.isArray(r.data)) itens = r.data; }
    return { id: o.id, numero: o.numero, status: o.status, status_txt: STATUS[o.status] || o.status, total: pronto ? Number((await db.rpc("total_orcamento_interno", { p_id: o.id })).data || 0) : null, aprovado_em: o.aprovado_em, atualizado_em: o.atualizado_em, pdf_url: pronto ? await linkPdf(o.pdf_url) : null, pdf2_url: pronto ? await linkPdf(o.pdf2_url) : null, prazo_dias: o.prazo_execucao_dias, ...(o.pagar_token && pronto ? { pagar_url: `${APP}/pagar/${o.pagar_token}` } : {}), ...(itens ? { itens } : {}) };
  };
  // pré-orçamento RV-ORC: aparece para a Renova como "Recebido" até ficar pronto; depois de aprovado devolve o orçamento FixIn definitivo
  const resumoRv = async (rv: any) => {
    const resp = rv.responsavel ? { responsavel: rv.responsavel } : {};
    if (rv.orcamento_id) {
      const { data: o } = await db.from("orcamentos").select("*").eq("id", rv.orcamento_id).maybeSingle();
      if (o) return { ...(await resumo(o)), id: rv.id, rv_codigo: rv.codigo, ...resp };
    }
    const pronto = rv.status === "pronto";
    const f = 1 + (Number(rv.margem_percentual) || 0) / 100;
    const itens = (rv.itens || []) as any[];
    // mesma conta de precosFinais() em lib/format.js: o acréscimo entra no primeiro item com mão de obra (ou com material)
    const linhas = itens.map((i) => ({ mo: Math.ceil(Math.round((Number(i.mo) || 0) * f * 100) / 100), ma: Math.ceil(Math.round((Number(i.ma) || 0) * f * 100) / 100) }));
    const comMo = linhas.find((l) => l.mo > 0), comMa = linhas.find((l) => l.ma > 0);
    if (comMo) comMo.mo += Number(rv.acrescimo) || 0; else if (comMa) comMa.ma += Number(rv.acrescimo) || 0;
    const valores = linhas.map((l) => l.mo + l.ma);
    const status = pronto ? "enviado" : "pendente";
    return { id: rv.id, numero: rv.codigo, rv_codigo: rv.codigo, ...resp, status, status_txt: pronto ? "Orçamento pronto" : STATUS.pendente, total: pronto ? valores.reduce((s, v) => s + v, 0) : null, aprovado_em: null, atualizado_em: rv.atualizado_em, pdf_url: pronto ? await linkPath(rv.pdf_path) : null, pdf2_url: pronto ? await linkPath(rv.pdf2_path) : null, expira_em: rv.expira_em, prazo_dias: null, ...(pronto && rv.pagar_token ? { pagar_url: `${APP}/pagar/${rv.pagar_token}` } : {}), ...(pronto ? { itens: itens.map((i, k) => ({ ambiente: i.ambiente, servico: i.servico, descricao: i.descricao, valor: valores[k] })) } : {}) };
  };
  // devolve o pedido: `orcamento` (o primeiro / do locatário) e `orcamentos` (todos)
  const respostaRv = async (rvs: any[], extra: Record<string, unknown> = {}) => {
    const ordem = (r: any) => (r.responsavel === "locatario" ? 0 : r.responsavel === "locador" ? 1 : 2);
    const lista = await Promise.all([...rvs].sort((a, c) => ordem(a) - ordem(c)).map(resumoRv));
    return json({ ok: true, orcamento: lista[0], orcamentos: lista, ...extra });
  };

  try {
    if (b.acao === "criar") {
      const g = b.ocorrencia || {};
      if (!g.id || !g.imovel) return json({ ok: false, motivo: "faltam dados da ocorrência (id e imóvel)" }, 400);
      const oid = String(g.id);
      const { data: jaRvs } = await db.from("rv_orcamentos").select("*").in("ocorrencia_id", [oid, `${oid}#locatario`, `${oid}#locador`]);
      if (jaRvs?.length) return respostaRv(jaRvs, { ja_existia: true });
      const { data: ja } = await db.from("orcamentos").select("*").eq("origem_renova->>ocorrencia_id", oid).maybeSingle();
      if (ja) return json({ ok: true, ja_existia: true, orcamento: await resumo(ja) });
      const cliente_id = await clienteDoPedido(g);
      const fotos = Array.isArray(g.fotos) ? g.fotos.slice(0, 20) : [];
      const resc = g.tipo === "rescisao";
      const descBase = (extra = "") => [resc ? `RESCISÃO — orçamento de reparo antes da entrega do imóvel (pedido pelo Portal Renova).` : `GARANTIA RENOVA — reparo por falha na vistoria.`, extra, g.descricao ? (resc ? g.descricao : `Problema: ${g.descricao}`) : "", g.imobiliaria ? `Imobiliária: ${g.imobiliaria}` : "", g.laudo ? `${resc ? "Contrato" : "Laudo/código"}: ${g.laudo}` : "", g.orcamento_ref ? `Orçamento de referência: R$ ${g.orcamento_ref}` : "", `Solicitado por ${b.solicitante || "Renova"} pelo Portal de Gestão Renova.`].filter(Boolean).join("\n");
      const desc = descBase();
      const texto = [g.relato || "", fotos.length ? "\nFotos:\n" + fotos.join("\n") : ""].join("");
      const itensIn = (Array.isArray(g.itens) ? g.itens : []).slice(0, 200)
        .map((i: any) => { const responsavel = responsavelDe(i?.responsavel); return { id: crypto.randomUUID(), ambiente: String(i?.ambiente || "Imóvel").slice(0, 120), servico: String(i?.servico || "Reparo").slice(0, 200), descricao: i?.descricao ? String(i.descricao).slice(0, 1000) : "", mo: 0, ma: 0, ...(responsavel ? { responsavel } : {}) }; });
      const tipo_imovel = g.tipo_imovel ? String(g.tipo_imovel).slice(0, 40) : null;
      const padrao = g.padrao ? String(g.padrao).slice(0, 40) : null;

      // RESCISÃO com itens -> pré-orçamento RV-ORC (não polui a lista de orçamentos nem o caixa)
      if (resc && itensIn.length) {
        // um orçamento por responsável: item sem responsável vai com o locatário quando há os dois
        const temLocador = itensIn.some((i: any) => i.responsavel === "locador");
        const temLocatario = itensIn.some((i: any) => i.responsavel === "locatario");
        const dividir = temLocador && temLocatario;
        const grupos: { resp: string | null; itens: any[] }[] = dividir
          ? [{ resp: "locatario", itens: itensIn.filter((i: any) => i.responsavel !== "locador").map((i: any) => ({ ...i, responsavel: "locatario" })) }, { resp: "locador", itens: itensIn.filter((i: any) => i.responsavel === "locador") }]
          : [{ resp: temLocador ? "locador" : temLocatario ? "locatario" : null, itens: itensIn }];
        const criados: any[] = [];
        for (const gr of grupos) {
          const { data: rv, error } = await db.from("rv_orcamentos").insert({ ocorrencia_id: dividir ? `${oid}#${gr.resp}` : oid, tipo: "rescisao", cliente_id, endereco: String(g.imovel).slice(0, 500), descricao_solicitacao: gr.resp ? descBase(`Responsável pelo pagamento: ${ROT[gr.resp]}.`) : desc, solicitado_por: (b.solicitante || "Renova Vistorias").slice(0, 120), margem_percentual: 0, itens: gr.itens, tipo_imovel, padrao, responsavel: gr.resp, status: "recebido" }).select("*").single();
          if (error) throw error;
          criados.push(rv);
          const p = fetch(`${APP}/api/renova/precificar`, { method: "POST", headers: { "content-type": "application/json", "x-renova-token": integ.token }, body: JSON.stringify({ rv_id: rv.id }) })
            .catch((e) => console.error("renova-garantia: precificar", String(e).slice(0, 120)));
          // deno-lint-ignore no-explicit-any
          const er = (globalThis as any).EdgeRuntime; if (er?.waitUntil) er.waitUntil(p);
        }
        return respostaRv(criados, { itens_criados: itensIn.length, dividido: dividir });
      }

      // garantia e pedidos sem itens: orçamento FixIn comum, como antes
      const { data, error } = await db.from("orcamentos").insert({ cliente_id, tipo: "manutencao", status: "pendente", endereco: String(g.imovel).slice(0, 500), descricao_solicitacao: desc, solicitado_por: (b.solicitante || "Renova Vistorias").slice(0, 120), vistoria_texto_bruto: texto || null, margem_percentual: 0, origem_renova: { ocorrencia_id: oid, tipo: resc ? "rescisao" : "garantia", portal: "gestao-renova", em: new Date().toISOString() } }).select("*").single();
      if (error) throw error;
      await db.from("auditoria").insert({ acao: resc ? "orcamento_renova_rescisao" : "orcamento_renova_garantia", detalhe: `Orçamento ${data.numero} pedido pela Renova (${resc ? "rescisão" : "garantia"})`, alvo_tipo: "orcamento", alvo_id: data.id, autor_nome: b.solicitante || "Renova", autor_role: "integracao" });
      return json({ ok: true, orcamento: await resumo(data), itens_criados: 0 });
    }
    if (b.acao === "status") {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x: string) => UUID.test(x)).slice(0, 200);
      if (!ids.length) return json({ ok: true, orcamentos: [] });
      const [{ data: rvs }, { data, error }] = await Promise.all([db.from("rv_orcamentos").select("*").in("id", ids), db.from("orcamentos").select("*").in("id", ids)]);
      if (error) throw error;
      const lista = [...await Promise.all((rvs || []).map(resumoRv)), ...await Promise.all((data || []).map(resumo))];
      return json({ ok: true, orcamentos: lista });
    }
    if (b.acao === "aprovar") {
      // o botão "Aprovado" do painel Renova: id (do orçamento) ou ocorrencia_id (só quando o pedido gerou um orçamento)
      let rv: any = null;
      if (b.id) {
        const { data } = await db.from("rv_orcamentos").select("*").eq("id", String(b.id)).maybeSingle();
        rv = data;
      } else {
        const oid = String(b.ocorrencia_id || "");
        const { data } = await db.from("rv_orcamentos").select("*").in("ocorrencia_id", [oid, `${oid}#locatario`, `${oid}#locador`]);
        if ((data || []).length > 1) return json({ ok: false, motivo: "este pedido tem dois orçamentos (locatário e locador): aprove pelo id de cada um", ids: data!.map((r: any) => ({ id: r.id, responsavel: r.responsavel })) }, 409);
        rv = data?.[0] || null;
      }
      if (!rv) {
        // pedido antigo (já é orçamento FixIn): aprovar é só devolver o estado
        const { data: o } = await db.from("orcamentos").select("*").or(`id.eq.${UUID.test(String(b.id || "")) ? b.id : "00000000-0000-0000-0000-000000000000"},origem_renova->>ocorrencia_id.eq.${String(b.ocorrencia_id || "-")}`).maybeSingle();
        if (!o) return json({ ok: false, motivo: "pedido não encontrado" }, 404);
        return json({ ok: true, orcamento: await resumo(o) });
      }
      if (!rv.orcamento_id) {
        const r = await fetch(`${APP}/api/renova/aprovar`, { method: "POST", headers: { "content-type": "application/json", "x-renova-token": integ.token }, body: JSON.stringify({ rv_id: rv.id }) });
        const j = await r.json().catch(() => ({ ok: false, erro: "resposta inválida da FixIn" }));
        if (!j.ok) return json({ ok: false, motivo: j.erro || j.error || "não foi possível aprovar" }, 409);
      }
      const { data: atual } = await db.from("rv_orcamentos").select("*").eq("id", rv.id).single();
      return json({ ok: true, orcamento: await resumoRv(atual) });
    }
    return json({ ok: false, motivo: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ ok: false, motivo: String((e as any)?.message || e).slice(0, 300) }, 500);
  }
});
