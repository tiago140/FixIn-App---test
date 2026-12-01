// REGRAS DE PREÇO DEFINIDAS PELO DONO (aplicadas depois da IA/base). Para mudar um valor, é só editar aqui.
// Métricas (itens de orçamentos aprovados/executados): pintura MO p50 156 / p75 250, MA p50 100 / p75 200;
// esquadria MO p50 100 / p75 168; gabinete MO p50 80 / p75 140. A calibração "para cima" usa o p50 como piso.

const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const AUMENTO_ESQUADRIA = 0.45; // janelas, portas, esquadrias, balcão: +45% sobre o valor atual
export const PISO_GABINETE = { mo: 250, ma: 350 }; // gabinete planejado: mínimo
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
  if (RE_GABINETE.test(t) && !RE_GAB_FORA.test(t)) return 'gabinete';
  if (RE_ESQUADRIA.test(t) && !RE_ESQ_FORA.test(t)) return 'esquadria';
  return null;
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
  const regras = { eletro: 0, gabinete: 0, esquadria: 0, piso: 0 };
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
      const mo = Math.max(Number(n.mo) || 0, p.mo);
      const ma = Math.max(Number(n.ma) || 0, p.ma);
      if (mo !== n.mo || ma !== n.ma) { regras.piso++; n = { ...n, mo, ma, regra: 'piso' }; }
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
  return { valores: out, intervencao, regras };
}
