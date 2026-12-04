// CONSOLIDAÇÃO DE ITENS (antes de precificar). Regras do dono — para mudar um valor, é só editar as constantes abaixo.
//  1) FAXINA vira UM item do imóvel inteiro, com preço por tipo de imóvel e nível (pouco ambiente/limpo x muitos ambientes/sujo).
//  2) FECHADURA (e maçaneta/trinco) entra no item da PORTA do mesmo ambiente: um reparo só.
//  3) TAMPAR FUROS/BURACOS e PINTURA da parede são UM item só (o furo é feito antes de pintar).
// Só mexe em itens ainda sem valor (mo+ma = 0), para nunca desfazer um preço que alguém já definiu.

const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const preco = (it) => (Number(it?.mo) || 0) + (Number(it?.ma) || 0);
const texto = (it) => norm(`${it?.servico || ''} ${it?.descricao || ''}`);

// valores-base de faxina (mão de obra; antes da margem), por tipo de imóvel
export const FAXINA = {
  apartamento: { baixo: 250, alto: 500, nome: 'apartamento' },
  casa_medio: { baixo: 500, alto: 950, nome: 'casa de padrão médio' },
  casa_alto: { baixo: 950, alto: 1200, nome: 'casa de alto padrão' },
};
export const FAXINA_MUITOS_AMBIENTES = 4; // a partir de 4 ambientes com limpeza/faxina conta como "muitos ambientes"

const RE_FAXINA = /faxina|limpeza|\blimp(ar|a|e|em)\b/;
const RE_NAO_FAXINA = /pintur|pintar|repint|ajust|repar|troc|substitu|instal|fixar|higieniz/;
// limpeza pesada ou específica: continua item próprio, precificado à parte
const RE_LIMPEZA_ESPECIAL = /churrasqueira|piscina|caixa d.?agua|entupid|dedetiz|chamine|mofo|bolor|ferrugem|entulho|mato\b|calha|fachada|telhado/;
const RE_SUJO = /muito sujo|sujeira|sujidade|\bsuj[oa]s?\b|barro|gordura|encardid|pesad|abandon/;

const RE_APTO = /\b(apto|ap|apartamento|bloco|torre|edificio|edif|cobertura|flat|kitnet|kitinete|studio|residencial)\b|\bap\s?\d|\bapt\b/;
const RE_ALTO = /alto padrao|alto luxo|luxo|mansao|condominio fechado|chacara|sobrado de alto/;

export function tipoDoImovel(...partes) {
  const t = norm(partes.filter(Boolean).join(' '));
  if (RE_ALTO.test(t)) return 'casa_alto';
  if (RE_APTO.test(t)) return 'apartamento';
  return 'casa_medio'; // sem informação: casa de padrão médio (na dúvida, o valor mais alto entre apto e casa média)
}

const ehFaxina = (it) => { const t = texto(it); return RE_FAXINA.test(t) && !RE_NAO_FAXINA.test(t) && !RE_LIMPEZA_ESPECIAL.test(t) && preco(it) === 0; };

// itens iguais em ambientes diferentes não devem virar duplicados: o nome do cômodo fica no texto
const local = (it) => { const m = String(it?.servico || '').match(/^([^:]{2,40}):\s/); return m ? norm(m[1]) : ''; };
const respDe = (it) => (/^locat/.test(norm(it?.responsavel)) ? 'locatario' : /^locad/.test(norm(it?.responsavel)) ? 'locador' : '');
// itens só se juntam quando são do MESMO responsável (locatário e locador não se misturam)
const ambienteDe = (it) => `${norm(it?.ambiente || '') || local(it) || 'geral'}|${respDe(it)}`;

const RE_PORTA = /\bporta\b/;
const RE_PORTA_FORA = /balcao|vidro|box|geladeira|forno|microondas|armario|gabinete/;
const RE_FECHADURA = /fechadura|macaneta|trinco|tranca\b|cilindro|miolo|chave\b/;
const RE_PUXADOR_SOZINHO = /puxador|dobradica|trilho|roldana/;

const RE_FURO = /\bfuros?\b|\bburacos?\b|tamponar|tampar|remendo|rachadura|trinca|fissura|reboco|massa corrida/;
const RE_FURO_FORA = /porta|gabinete|azulej|ceramic|piso|vidro|bancada|granito|movel|armario|janela|box|espelho|rodape/;
const RE_PINT = /pintur|pintar|repint/;
const RE_PINT_FORA = /porta|janela|portao|grade|rodape|moldura|esquadria|armario|gabinete|piso|cerami|azulej|tinta (no|na|em)|mancha de tinta|respingo/;

const novoId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `m-${Math.random().toString(36).slice(2)}-${Date.now()}`);
const juntar = (...ts) => ts.map((x) => String(x || '').trim()).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ');

// item de PINTURA da porta (sem reparo junto): a fechadura não entra nele, vai com o reparo da porta
const soPintura = (it) => RE_PINT.test(texto(it)) && !/repar|troc|ajust|lasca|fixar|consert/.test(texto(it));

// tipo_imovel ('apartamento' | 'casa') e padrao ('baixo' | 'medio' | 'alto') vindos da Renova valem mais que o palpite pelo endereço
export function tipoExplicito(tipoImovel, padrao) {
  const t = norm(tipoImovel), p = norm(padrao);
  if (!t && !p) return null;
  if (/apart|apto|kit|flat|cobertura|studio/.test(t)) return 'apartamento';
  if (/alto|luxo|premium/.test(p)) return 'casa_alto';
  if (/casa|sobrado|chacara|condominio/.test(t) || /medio|baixo|popular|simples|normal/.test(p)) return 'casa_medio';
  return null;
}

export function consolidarItens(itens, { endereco = '', instrucao = '', tipoImovel = '', padrao = '', faxina = true } = {}) {
  let lista = (itens || []).map((i) => ({ ...i }));
  const notas = [];

  // 2) fechadura -> porta do mesmo ambiente
  {
    const remover = new Set();
    for (const f of lista) {
      if (remover.has(f.id) || preco(f) > 0) continue;
      const tf = texto(f);
      if (!RE_FECHADURA.test(tf) || RE_PORTA.test(tf) && !/fechadura|macaneta|trinco/.test(tf)) continue;
      if (RE_PUXADOR_SOZINHO.test(tf) && !/fechadura|macaneta|trinco|tranca/.test(tf)) continue;
      const amb = ambienteDe(f);
      const porta = lista.find((p) => p !== f && !remover.has(p.id) && ambienteDe(p) === amb && RE_PORTA.test(texto(p)) && !RE_PORTA_FORA.test(texto(p)) && !RE_FECHADURA.test(norm(p.servico)) && !soPintura(p));
      if (!porta) continue;
      if (!/fechadura|macaneta|trinco|tranca/.test(norm(porta.servico))) porta.servico = `${porta.servico} e fechadura`;
      porta.descricao = juntar(porta.descricao, `Fechadura incluída no mesmo reparo da porta. ${f.descricao || f.servico}`);
      remover.add(f.id);
      notas.push(`fechadura junto da porta (${f.ambiente || amb})`);
    }
    // sobrou fechadura/maçaneta sem reparo de porta no ambiente: vários itens dela viram um só ("Porta: fechadura e maçaneta")
    const porAmb = new Map();
    for (const f of lista) {
      if (remover.has(f.id) || preco(f) > 0) continue;
      const tf = texto(f);
      if (!/fechadura|macaneta|trinco|tranca\b|cilindro|miolo|chave\b/.test(tf) || RE_PORTA_FORA.test(tf) || RE_PINT.test(tf)) continue;
      const k = ambienteDe(f);
      if (!porAmb.has(k)) porAmb.set(k, []);
      porAmb.get(k).push(f);
    }
    for (const g of porAmb.values()) {
      if (g.length < 2) continue;
      const [base, ...resto] = g;
      base.servico = 'Porta: reparo da fechadura e maçaneta';
      base.descricao = juntar(...g.map((x) => x.servico.replace(/^[^:]{2,40}:\s*/, '')));
      for (const x of resto) remover.add(x.id);
      notas.push(`fechadura/maçaneta num item só (${base.ambiente || ambienteDe(base)})`);
    }
    lista = lista.filter((i) => !remover.has(i.id));
  }

  // 3) furos/buracos + pintura da parede = um item (o furo vem antes)
  {
    const remover = new Set();
    for (const f of lista) {
      if (remover.has(f.id) || preco(f) > 0) continue;
      const tf = texto(f);
      if (!RE_FURO.test(tf) || RE_FURO_FORA.test(tf) || RE_PINT.test(tf)) continue;
      const amb = ambienteDe(f);
      const pint = lista.find((p) => p !== f && !remover.has(p.id) && ambienteDe(p) === amb && RE_PINT.test(texto(p)) && !RE_PINT_FORA.test(texto(p)));
      if (pint) {
        if (!/furo|buraco|tampar/.test(norm(pint.servico))) pint.servico = `${pint.servico} (tampar furos antes de pintar)`;
        pint.descricao = juntar('Primeiro tampar os furos e buracos (massa e lixa), depois pintar.', pint.descricao, f.descricao || f.servico);
        remover.add(f.id);
      } else {
        // furo sozinho: o trecho remendado precisa de pintura depois, então é um item de pintura só
        const loc = String(f.servico || '').match(/^([^:]{2,40}):\s/);
        const local = loc && !/^(reparo|pintura|limpeza|reposicao|reposição|verificar)$/i.test(norm(loc[1]).trim()) ? loc[1] + ': ' : '';
        f.servico = `${local}Pintura: tampar furos e pintar parede`;
        f.descricao = juntar('Tampar os furos e buracos antes, depois pintar o trecho.', f.descricao);
      }
      notas.push(`furos e pintura no mesmo item (${f.ambiente || amb})`);
    }
    lista = lista.filter((i) => !remover.has(i.id));
  }

  // 1) faxina -> um item só, no fim da lista
  {
    const fax = faxina ? lista.filter(ehFaxina) : [];
    if (fax.length) {
      const ambientes = [...new Set(fax.map((i) => String(i.ambiente || '').trim()).filter((a) => a && norm(a) !== 'geral' && norm(a) !== 'imovel'))];
      const tipo = tipoExplicito(tipoImovel, padrao) || tipoDoImovel(endereco, instrucao, ...lista.map((i) => i.ambiente).slice(0, 40));
      const sujo = fax.some((i) => RE_SUJO.test(texto(i)));
      const muitos = ambientes.length >= FAXINA_MUITOS_AMBIENTES || fax.length >= FAXINA_MUITOS_AMBIENTES * 2;
      const alto = sujo || muitos;
      const t = FAXINA[tipo];
      const valor = alto ? t.alto : t.baixo;
      const item = {
        id: novoId(), ambiente: 'Imóvel inteiro', responsavel: fax.some((i) => respDe(i) === 'locatario') ? 'locatario' : (respDe(fax[0]) || undefined),
        servico: `Faxina geral do imóvel (${t.nome})`,
        descricao: `Faxina completa${ambientes.length ? ': ' + ambientes.join(', ') : ''}. Imóvel ${alto ? 'sujo / com muitos ambientes' : 'sem sujeira pesada / poucos ambientes'}.`,
        mo: valor, ma: 0,
      };
      const ids = new Set(fax.map((i) => i.id));
      lista = [...lista.filter((i) => !ids.has(i.id)), item];
      notas.push(`${fax.length} item(ns) de limpeza viraram uma faxina geral (${t.nome}, ${alto ? 'alto' : 'baixo'}: R$ ${valor})`);
    }
  }
  return { itens: lista.map((i, k) => ({ ...i, ordem: k })), notas };
}
