// Regras puras, sem dependências: usadas pelo servidor (nucleo.ts) e pela tela (lib/conecta/regras.js).
export type Setor = "Orçamentos" | "Obras" | "Financeiro" | "Comercial";
export const SETORES: Setor[] = ["Orçamentos", "Obras", "Financeiro", "Comercial"];
export const ACESSOS = ["atendente", "gestor", "admin"];
export const JANELA_H = 24;
export const LIMITE_TEXTO = 4096;
export const digitos = (t: string) => { const d = String(t ?? "").replace(/\D/g, ""); return d.length > 11 && d.startsWith("55") ? d.slice(2) : d; };
const limpo = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export interface Triagem { setor: Setor; urgente?: boolean; claro: boolean; motivo: string }
/** shortcut: separa por palavras-chave e nunca tira ninguém da fila sozinha; trocar pela IA quando ela for ligada. */
export function triar(texto: string): Triagem {
  const t = limpo(texto);
  const setor: Setor = /boleto|segunda via|nota fiscal|fatura|\bpix\b|cobranca|cobraram|pagamento|parcela|estorno|reembols/.test(t) ? "Financeiro"
    : !/orcament|cotacao/.test(t) && /\bobras?\b|pedreiro|pintor|eletricista|encanador|prestador|equipe|garantia|refazer|refeito|mal ?feito|ficou (muito |bem )?(pessim|ruim|horriv|fei|tort|mal\b)|acabamento|andamento|nao (terminaram|terminou|apareceu|vieram|veio)|quando (termina|comeca|fica pronto)/.test(t) ? "Obras" : "Orçamentos";
  if (/advogad|proco[nm]\b|reclame? aqui|processar|processo (contra|judicial)|\bjustica|juizado|dano(s)? mora|reclama|absurdo|golpe|pessim|vergonha|boletim de ocorr|delegacia|policia|ninguem (me )?(responde|atende)|descaso|dinheiro de volta|enganad/.test(t)) return { setor, urgente: true, claro: true, motivo: "reclamação ou assunto jurídico" };
  if (/vazando|estour(ou|ado|ada)|alagad|alagando|inundad|inundando|curto.?circuito|cheiro de (gas|queimado)|sem (luz|energia|agua)\b|(teto|forro|telhado|muro|parede).{0,20}(caiu|caindo|cedeu|cedendo)|desab|risco de (cair|queda)/.test(t)) return { setor, urgente: true, claro: true, motivo: "emergência no imóvel" };
  if (/(sou|somos) (um |uma )?(pedreiro|pintor|eletricista|encanador|gesseiro|marceneiro|serralheiro|prestador|empreiteir)|quero trabalhar|(vaga|cadastr\w*) .{0,15}prestador/.test(t)) return { setor: "Obras", claro: true, motivo: "quer ser prestador" };
  const oferta = /emprestimo|energia solar|maquininha|consorcio|seguro de vida|para (a )?(sua|vossa) (empresa|equipe)|posso (te |lhe )?(apresentar|oferecer)|\bnao (quero|tenho interesse)/.test(t);
  // pedir orçamento é o dia a dia da FixIn; Comercial é só a imobiliária que quer virar cliente
  if (!oferta && /parceria|(ser|virar) cliente|conhecer (a fixin|o (servico|sistema|trabalho))|contratar (a fixin|voces)|credenciar/.test(t)) return { setor: "Comercial", claro: true, motivo: "interesse em virar cliente" };
  if (setor !== "Orçamentos" || /orcament|cotacao|quanto (custa|fica|sai)|visita|vistoria|repar|reform|consert|pint(ura|ar)|vazament|infiltra|eletric|hidraul|telhado|\bpiso|porta|janela|imove(l|is)|apartamento|\bapto?\b|\bcasa\b|aprov/.test(t)) return { setor, claro: true, motivo: `pedido de ${setor}` };
  return { setor, claro: false, motivo: "assunto não identificado" };
}

/** Canal do prestador: do que ele está falando. shortcut: por palavras; na dúvida, Ordem de serviço. */
export const ASSUNTOS_PREST = ["Ordem de serviço", "Visitas", "Fotos", "Pagamento"] as const;
export type AssuntoPrest = (typeof ASSUNTOS_PREST)[number];
export function assuntoPrest(texto: string): AssuntoPrest {
  const t = limpo(texto);
  if (/pagament|pagar|\bpix\b|receber|recebi|nota fiscal|comprovante/.test(t)) return "Pagamento";
  if (/\bfotos?\b|imagens|antes e depois|\blink\b/.test(t)) return "Fotos";
  if (/visita|agenda|horario|que horas|remarc|reagend/.test(t)) return "Visitas";
  return "Ordem de serviço";
}
export function triarPrest(texto: string): Triagem {
  const a = assuntoPrest(texto);
  return { setor: a === "Pagamento" ? "Financeiro" : "Obras", urgente: triar(texto).urgente, claro: true, motivo: `prestador, ${a.toLowerCase()}` };
}

export function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
const mascara = (c: string) => `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`;
/** CPF escrito na conversa não é guardado. */
export const esconderCpf = (texto: string) => texto
  .replace(/(?<!\d)\d{3}[. ]\d{3}[. ]\d{3}[- ]?\d{2}(?!\d)/g, (x) => mascara(x.replace(/\D/g, "")))
  .replace(/(?<!\d)\d{9}-?\d{2}(?!\d)/g, (x) => { const d = x.replace(/\D/g, ""); return cpfValido(d) || d[2] !== "9" ? mascara(d) : x; });

export const pediuParar = (texto: string) => /^(parar|pare|sair|cancelar mensagens|stop)$/.test(limpo(texto).trim().replace(/[.!]+$/, ""));

export interface Dados { semana?: ({ abre: string; fecha: string } | null)[]; feriados?: string[]; avisoFora?: string; devolverHoras?: number | null; assinar?: boolean; [k: string]: unknown }
const RELOGIO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
/** Horário de atendimento sempre no relógio de São Paulo (o servidor roda em UTC). Sem horário salvo = aberto. */
export function aberto(cfg: Dados, d: Date): boolean {
  if (!cfg.semana?.length) return true;
  const p = Object.fromEntries(RELOGIO.formatToParts(d).map((x) => [x.type, x.value]));
  if (cfg.feriados?.includes(`${p.year}-${p.month}-${p.day}`)) return false;
  const h = cfg.semana[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday)], hora = `${p.hour}:${p.minute}`;
  return !!h && hora >= h.abre && hora < h.fecha;
}

/** {nome}, {codigo}... viram {{1}}, {{2}}... na Meta, na ordem em que aparecem. */
export const camposDe = (texto: string) => [...texto.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]);
export const textoMeta = (texto: string) => { let i = 0; return texto.replace(/\{([a-z]+)\}/g, () => `{{${++i}}}`); };
export const preencher = (texto: string, v: string[]) => { let i = 0; return texto.replace(/\{([a-z]+)\}/g, () => v[i++] ?? ""); };
/** Horas de atendimento entre dois momentos, de 15 em 15 minutos; para de contar em "ate" horas. Olha no máximo 14 dias para trás. */
export function horasUteis(cfg: Dados, de: Date, fim: Date, ate: number): number {
  const passo = 15 * 60_000;
  let n = 0;
  for (let t = Math.max(+de, +fim - 14 * 86_400_000); t < +fim && n < ate * 4; t += passo) if (aberto(cfg, new Date(t))) n++;
  return n / 4;
}
