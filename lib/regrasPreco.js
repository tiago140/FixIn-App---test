// REGRAS DE PREÇO DEFINIDAS PELO DONO (aplicadas depois da IA/base). Para mudar um valor, é só editar aqui.
// Métricas (itens de orçamentos aprovados/executados): pintura MO p50 156 / p75 250, MA p50 100 / p75 200;
// esquadria MO p50 100 / p75 168; gabinete MO p50 80 / p75 140. A calibração "para cima" usa o p50 como piso.

const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const AUMENTO_ESQUADRIA = 0.45; // janelas, portas, esquadrias, balcão: +45% sobre o valor atual
export const PISO_GABINETE = { mo: 250, ma: 350 }; // gabinete planejado: mínimo
export const AUMENTO_PINTURA_MO = 0.2; // pintura: +20% só na mão de obra (material não muda)
export const PISO_CATEGORIA = { pintura: { mo: 156, ma: 100 } }; // balizar para cima: nunca abaixo da mediana

// Maior preço comum de mercado (internet) do aparelho NOVO + MO de entrega/instalação. Revisar de tempos em tempos.
// Fonte: Magalu/Buscapé/Madeira Madeira (dez/2026) para fogão, cooktop, coifa e ar-condicionado; demais = referência aproximada.
export const TABELA_ELETRO = [
  { re: /ar.?condicionado|split/, nome: 'Ar-condicionado split 12.000 BTUs inverter', ma: 3100, mo: 600 },
  { re: /cooktop/, nome: 'Cooktop 5 bocas', ma: 900, mo: 150 },
  { re: /fogao|fogão/, nome: 'Fogão 5 bocas', ma: 3200, mo: 120 },
  { re: /coifa|depurador|exaustor/, nome: 'Coifa de parede', ma: 1400, mo: 200 },
  { re: /geladeira|refrigerador/, nome: 'Geladeira frost free', ma: 4500, mo: 100 },
  { re: /lava.?loucas?/, nome: 'Lava-louças', ma: 4200, mo: 250 },
  { re: /maquina de lavar|lavadora|lava e seca/, nome: 'Máquina de lavar', ma: 3200, mo: 150 },
  { re: /secadora/, nome: 'Secadora', ma: 3500, mo: 150 },
  { re: /micro.?ondas/, nome: 'Micro-ondas', ma: 1100, mo: 60 },
  { re: /forno/, nome: 'Forno elétrico de embutir', ma: 2800, mo: 200 },
  { re: /freezer/, nome: 'Freezer', ma: 3500, mo: 100 },
  { re: /aquecedor/, nome: 'Aquecedor a gás', ma: 1800, mo: 350 },
  { re: /chuveiro/, nome: 'Chuveiro elétrico', ma: 300, mo: 100 },
];
// PEÇAS PEQUENAS: puxador, trilho, dobradiça, maçaneta etc. não podem custar como reparo grande. Teto de mão de obra / material (base).
export const PECAS_PEQUENAS = [
  { re: /puxador/, nome: 'puxador', mo: 40, ma: 30 },
  { re: /trilho|roldana|corredica/, nome: 'trilho/roldana', mo: 70, ma: 60 },
  { re: /dobradica/, nome: 'dobradiça', mo: 50, ma: 30 },
  { re: /fechadura|macaneta|trinco|tranca\b|fecho|ferragem/, nome: 'fechadura/maçaneta', mo: 70, ma: 90 },
];
const RE_ELETRO = new RegExp(TABELA_ELETRO.map((t) => t.re.source).join('|') + '|eletrodomestic|adega|lavadora');
const RE_NAO_PRECO = /limpeza|faxina|pintur|verificar|vistoria|higieniza/;
const RE_GABINETE = /gabinete|planejad|armario embutido|marcenaria|modulad|bancada de cozinha/;
// peça solta ou ajuste do móvel NÃO é troca de gabinete: fica fora do piso
const RE_GAB_FORA = /puxador|dobradica|macaneta|fechadura|trilho|corredica|gaveta|prateleira|tampa|rodape|ajust|regular|solto|soltando|folga|limpeza|faxina|pintur|verificar|vistoria|silicone/;
const RE_ESQUADRIA = /janela|\bportas?\b|esquadria|balcao|portao|veneziana|basculante|porta.?balcao/;
const RE_ESQ_FORA = /fechadura|macaneta|dobradica|puxador|trinco|limpeza|faxina|pintur|verificar|vistoria|vedacao|silicone|roldana|trilho/;

const texto = (it) => norm(`${it?.servico || ''} ${it?.descricao || ''}`);

// mantém o nome do cômodo do item original ("Banheiro suíte: ...") para itens iguais em locais diferentes não virarem duplicados
function comLocal(it, texto) {
  const m = String(it?.servico || '').match(/^([^:]{2,40}):\s/);
  return m ? `${m[1]}: ${texto}` : texto;
}

export function categoriaRegra(it) {
  const t = texto(it);
  if (RE_NAO_PRECO.test(t)) return RE_ELETRO.test(t) && /\btrocar|substitu|novo/.test(t) ? 'eletro' : null;
  if (RE_ELETRO.test(t)) return 'eletro';
  if (pecaPequena(it)) return 'peca';
  if (RE_GABINETE.test(t) && !RE_GAB_FORA.test(t)) return 'gabinete';
  // "porta e fechadura" continua sendo a porta (esquadria); a fechadura sozinha é peça pequena
  const tEsq = /\bporta\b/.test(norm(it?.servico)) && / e (a )?(fechadura|macaneta|trinco)/.test(norm(it?.servico)) ? t.replace(/\b(fechadura|macaneta|trinco)\w*/g, ' ') : t;
  if (RE_ESQUADRIA.test(tEsq) && !RE_ESQ_FORA.test(tEsq)) return 'esquadria';
  return null;
}

export function pecaPequena(it) {
  const t = texto(it);
  if (RE_NAO_PRECO.test(t) || RE_ELETRO.test(t)) return null;
  // item que é a PORTA/JANELA inteira (com a peça junto, ex.: "porta e fechadura") não é peça pequena
  if (/\b(porta|janela|esquadria|portao)\b/.test(norm(it?.servico)) && /\be\b|\+|incluid/.test(norm(it?.servico)) ) return null;
  return PECAS_PEQUENAS.find((p) => p.re.test(t)) || null;
}

export function eletroDoItem(it) {
  const t = texto(it);
  return TABELA_ELETRO.find((e) => e.re.test(t)) || null;
}

// Aplica as regras sobre os valores já calculados (IA/base). `alvos` = itens enviados; `valores` = [{id, mo, ma, origem}].
// Devolve { valores, intervencao: [{id, motivo}], regras: {...contadores} }.
export function aplicarRegrasPreco(alvos, valores) {
  const porId = new Map((alvos || []).map((a) => [String(a.id), a]));
  const out = [];
  const intervencao = [];
  const regras = { eletro: 0, gabinete: 0, esquadria: 0, piso: 0, pintura: 0 };
  const vistos = new Set();
  for (const v of valores || []) {
    const it = porId.get(String(v.id));
    vistos.add(String(v.id));
    if (!it) { out.push(v); continue; }
    const cat = categoriaRegra(it);
    let n = { ...v };
    if (cat === 'eletro') {
      const e = eletroDoItem(it);
      if (e) {
        n = { ...n, mo: e.mo, ma: e.ma, origem: 'regra', regra: 'eletro', servico_sugerido: comLocal(it, `Trocar ${String(e.nome).toLowerCase()}`) };
        regras.eletro++;
      } else {
        intervencao.push({ id: it.id, motivo: 'Eletrodoméstico sem preço de referência: precisa de intervenção manual.' });
        continue;
      }
    } else if (cat === 'peca') {
      const p = pecaPequena(it);
      const mo = Math.min(Number(n.mo) || 0, p.mo), ma = Math.min(Number(n.ma) || 0, p.ma);
      if (mo !== n.mo || ma !== n.ma) regras.peca = (regras.peca || 0) + 1;
      n = { ...n, mo, ma, regra: 'peca' };
    } else if (cat === 'gabinete') {
      const mo = Math.max(Number(n.mo) || 0, PISO_GABINETE.mo);
      const ma = Math.max(Number(n.ma) || 0, PISO_GABINETE.ma);
      if (mo !== n.mo || ma !== n.ma) regras.gabinete++;
      n = { ...n, mo, ma, regra: 'gabinete' };
    } else if (cat === 'esquadria') {
      n = { ...n, mo: Math.round((Number(n.mo) || 0) * (1 + AUMENTO_ESQUADRIA)), ma: Math.round((Number(n.ma) || 0) * (1 + AUMENTO_ESQUADRIA)), regra: 'esquadria' };
      regras.esquadria++;
    } else if (/pintur/.test(texto(it)) && !RE_ELETRO.test(texto(it))) {
      const p = PISO_CATEGORIA.pintura;
      const mo = Math.round(Math.max(Number(n.mo) || 0, p.mo) * (1 + AUMENTO_PINTURA_MO));
      const ma = Math.max(Number(n.ma) || 0, p.ma);
      regras.pintura++;
      n = { ...n, mo, ma, regra: 'pintura' };
    }
    out.push(n);
  }
  // eletrodoméstico que a IA nem respondeu também precisa de atenção
  for (const a of alvos || []) {
    if (!vistos.has(String(a.id)) && categoriaRegra(a) === 'eletro') {
      const e = eletroDoItem(a);
      if (e) { out.push({ id: a.id, mo: e.mo, ma: e.ma, origem: 'regra', regra: 'eletro', servico_sugerido: comLocal(it, `Trocar ${e.nome.toLowerCase()}`) }); regras.eletro++; }
      else intervencao.push({ id: a.id, motivo: 'Eletrodoméstico sem preço de referência: precisa de intervenção manual.' });
    }
  }
  const padr = padronizarIguais(out, alvos);
  regras.padronizados = padr.alterados;
  return { valores: padr.valores, intervencao, regras };
}

// PADRONIZAR: itens iguais (mesmo serviço, só muda o cômodo ou o número, ex.: "porta do dormitório 1/2/3") ficam com o MESMO valor
// (o mais alto do grupo). Pintura, limpeza e eletrodoméstico ficam de fora: dependem do tamanho/modelo.
const RE_COMODO = /\b(quarto|dormitorio|suite|sala|cozinha|banheiro|lavabo|varanda|sacada|corredor|escritorio|hall|garagem|closet|lavanderia|area de servico|area|despensa|externa|interna|social|casal|solteiro|hospede|visita)\b/g;
export function chaveIgual(it) {
  const s = norm(it?.servico || '').replace(/^[^:]{2,40}:\s*/, '').replace(/ e (a )?(fechadura|macaneta|trinco)\w*/g, ' ').replace(RE_COMODO, ' ').replace(/\d+/g, ' ').replace(/\b(do|da|de|no|na|em|o|a|os|as|n|nº|numero)\b/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}
export function padronizarIguais(valores, alvos = []) {
  const porId = new Map((alvos || []).map((a) => [String(a.id), a]));
  const grupos = new Map();
  for (const v of valores || []) {
    const it = porId.get(String(v.id)) || v;
    const t = texto(it);
    if (RE_NAO_PRECO.test(t) || RE_ELETRO.test(t)) continue;
    if ((Number(v.mo) || 0) + (Number(v.ma) || 0) <= 0) continue;
    const k = chaveIgual(it);
    if (k.length < 4) continue;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(v);
  }
  const alvoPorId = new Map();
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const top = g.reduce((a, b) => ((Number(b.mo) || 0) + (Number(b.ma) || 0) > (Number(a.mo) || 0) + (Number(a.ma) || 0) ? b : a));
    for (const v of g) if (v.mo !== top.mo || v.ma !== top.ma) alvoPorId.set(String(v.id), { mo: top.mo, ma: top.ma });
  }
  return { valores: (valores || []).map((v) => (alvoPorId.has(String(v.id)) ? { ...v, ...alvoPorId.get(String(v.id)), padronizado: true } : v)), alterados: alvoPorId.size };
}
