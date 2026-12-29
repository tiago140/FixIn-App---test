import { ROTULO_AREA, normalizarResponsavel, ordenarPorArea, temAreas, responsavelUnico } from './areasResponsavel';
import { rgb, PDFString } from 'pdf-lib';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { urlPagamento, tikpagCheckoutBase, MAX_PARCELAS_TIKPAG, MAX_CARTOES_TIKPAG } from './pagamentoOrcamento';
import { EMPRESA } from './empresaConfig';
import { organizarSeguroFianca } from './seguroFianca';
import { createAdminClient } from './supabase/admin';
import { pixEstaticoDoOrcamento } from './pixEstatico';
import { fmtBRL, fmtDate, precosFinais } from './format';
import { PAGE_W, PAGE_H, TOPO, RODAPE, wrapText, criarDocumentoPadrao } from './pdfPadrao';

const L = 28; // margens do layout (estreitas: a página aproveita quase toda a largura)
const R = 28;

// Quebra o texto do item: a PRIMEIRA linha é mais curta (divide a linha com o prefixo do ambiente e os valores à direita);
// as seguintes usam a largura toda, para a descrição não ficar espremida numa coluna estreita.
function quebrarItem(texto, font, size, largura1, larguraResto) {
  const palavras = String(texto || '').split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const palavra of palavras) {
    const limite = linhas.length === 0 ? largura1 : larguraResto;
    const teste = atual ? atual + ' ' + palavra : palavra;
    if (font.widthOfTextAtSize(teste, size) > limite && atual) { linhas.push(atual); atual = palavra; } else { atual = teste; }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [''];
}


const VERDE = rgb(31 / 255, 122 / 255, 77 / 255);
const TINTA = rgb(0.106, 0.141, 0.188);
const MUDO = rgb(0.29, 0.34, 0.41);
const VALOR = rgb(0.04, 0.07, 0.12); // mão de obra e material: tom mais escuro, lê melhor no papel
const LINHA = rgb(0.835, 0.859, 0.89);
const AZUL_CLARO = rgb(0.79, 0.84, 0.92);
const NUM = (n) => String(n).padStart(2, '0');
// Ícones de obra do cabeçalho (traço fino, caixa 24x24): telhado, colher de pedreiro, pá, trena, rolo, tijolos, escudo.
const ICONES = [
  ['M2.5 12L12 4l9.5 8', 'M5 10.5V20h14v-9.5', 'M10 20v-5h4v5'],
  ['M4 20l3-9 6 6z', 'M10 14l8-8', 'M16.5 4.5l3 3'],
  ['M10 12l2 2c0 3-3 6-7 6 0-4 3-7 5-8z', 'M12 14l7-7', 'M17 5l3 3'],
  ['M3 8h18v8H3z', 'M7 8v3M11 8v4M15 8v3M19 8v4'],
  ['M4 4h14v6H4z', 'M18 7h2v5H11v3', 'M9.5 15h3v6h-3z'],
  ['M3 5h18v14H3z', 'M3 10h18M3 15h18M9 5v5M15 10v5M9 15v4'],
  ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M8.5 12l2.5 2.5 4.5-5'],
];
const ALTURA_CAB = 92;
// Retângulo com cantos arredondados (pdf-lib não tem raio): caminho SVG desenhado a partir do canto superior esquerdo.
function rrect(page, x, yBase, w, h, r, opts) {
  const d = `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  page.drawSvgPath(d, { x, y: yBase + h, ...opts });
}

// Cabeçalho: faixa marinho com o logo FixIn (branco), ícones de obra e o número do orçamento. Devolve o "y" onde o conteúdo começa.
async function cabecalhoA(page, doc) {
  const { pdfDoc, font, fontBold, cores } = doc;
  const topo = PAGE_H;
  page.drawRectangle({ x: 0, y: topo - ALTURA_CAB, width: PAGE_W, height: ALTURA_CAB, color: cores.marinho });
  // fundo em grade (papel de planta), 18pt, branco a 7%
  for (let gx = 0; gx <= PAGE_W; gx += 18) page.drawLine({ start: { x: gx, y: topo - ALTURA_CAB }, end: { x: gx, y: topo }, thickness: 0.4, color: rgb(1, 1, 1), opacity: 0.07 });
  for (let gy = topo; gy >= topo - ALTURA_CAB; gy -= 18) page.drawLine({ start: { x: 0, y: gy }, end: { x: PAGE_W, y: gy }, thickness: 0.4, color: rgb(1, 1, 1), opacity: 0.07 });
  page.drawRectangle({ x: 0, y: topo - ALTURA_CAB - 4, width: PAGE_W, height: 4, color: VERDE });
  try {
    const logo = await pdfDoc.embedPng(fs.readFileSync(path.join(process.cwd(), 'public', 'logo-fixin-horizontal-branco-sem-texto.png')));
    const h = 46; const w = h * logo.width / logo.height;
    page.drawImage(logo, { x: L, y: topo - 18 - h, width: w, height: h });
    page.drawText('R E F O R M A S   E   M A N U T E N Ç Ã O', { x: L, y: topo - 18 - h - 13, size: 7, font, color: AZUL_CLARO });
  } catch (e) {
    page.drawText('FixIn Reformas', { x: L, y: topo - 50, size: 20, font: fontBold, color: rgb(1, 1, 1) });
  }
  // ícones centralizados entre o logo e o número
  const tam = 18, gap = 8, pad = 9;
  const larg = ICONES.length * tam + (ICONES.length - 1) * gap + pad * 2;
  const x0 = 190 + ((PAGE_W - R - 150) - 190 - larg) / 2;
  const yBox = topo - ALTURA_CAB / 2 - (tam + pad) / 2;
  rrect(page, x0, yBox, larg, tam + pad, 8, { borderColor: rgb(1, 1, 1), borderOpacity: 0.3, borderWidth: 0.8, color: rgb(1, 1, 1), opacity: 0.07 });
  ICONES.forEach((paths, i) => {
    const ix = x0 + pad + i * (tam + gap);
    for (const d of paths) {
      try { page.drawSvgPath(d, { x: ix, y: yBox + (tam + pad) / 2 + tam / 2, scale: tam / 24, borderColor: rgb(1, 1, 1), borderWidth: 1 }); } catch (e) { /* ícone opcional */ }
    }
  });
  if (doc.referencia?.numero) {
    const { rotulo = '', numero } = doc.referencia;
    const wNum = doc.monoBold.widthOfTextAtSize(numero, 19);
    page.drawText(numero, { x: PAGE_W - R - wNum, y: topo - 52, size: 19, font: doc.monoBold, color: rgb(1, 1, 1) });
    const rot = doc.referencia.faixa || 'P R O P O S T A   T É C N I C A';
    const wRot = font.widthOfTextAtSize(rot, 7);
    page.drawText(rot, { x: PAGE_W - R - wRot, y: topo - 34, size: 7, font, color: AZUL_CLARO });
  }
  return topo - ALTURA_CAB - 4 - 20;
}

// Rodapé em todas as páginas: faixa marinho com CNPJ/endereço e a numeração.
function rodapeA(doc) {
  const paginas = doc.pdfDoc.getPages();
  paginas.forEach((pg, i) => {
    pg.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: 26, color: doc.cores.marinho });
    pg.drawText(`${EMPRESA.nome} · CNPJ ${EMPRESA.cnpj}`, { x: L, y: 10, size: 8, font: doc.font, color: AZUL_CLARO });
    const t = paginas.length > 1 ? `app.fixinreformas.com  ·  ${i + 1}/${paginas.length}` : 'app.fixinreformas.com';
    pg.drawText(t, { x: PAGE_W - R - doc.font.widthOfTextAtSize(t, 8), y: 10, size: 8, font: doc.font, color: AZUL_CLARO });
  });
}
// ordem: preenchido só pela ordem de serviço do prestador (lib/gerarPdfPrestador), que usa este mesmo desenho com os custos DELE,
// ao centavo e sem margem: { faixa, titulo, celulas: [[rotulo, valor, peso]], linhas: [[rotulo, valor]], rotuloTotal, nota }
export async function gerarPdfOrcamento(orcamento, cliente, itensOriginais, ordem = null) {
  const itens = ordenarPorArea(orcamento.seguro_fianca ? organizarSeguroFianca(itensOriginais) : itensOriginais);
  const comAreas = temAreas(itens);
  const doc = await criarDocumentoPadrao();
  doc.referencia = { rotulo: orcamento.tipo === 'manutencao' ? 'ORÇAMENTO · MANUTENÇÃO' : 'ORÇAMENTO', numero: orcamento.numero, faixa: ordem?.faixa };
  const { pdfDoc, font, fontBold } = doc;
  if (ordem) { pdfDoc.setTitle(ordem.titulo, { showInWindowTitleBar: true }); pdfDoc.setAuthor(EMPRESA.nome); }
  const mono = await pdfDoc.embedFont(fs.readFileSync(path.join(process.cwd(), 'public', 'jetbrains-mono-medium.ttf')), { subset: false });
  const monoBold = await pdfDoc.embedFont(fs.readFileSync(path.join(process.cwd(), 'public', 'jetbrains-mono-bold.ttf')), { subset: false });
  doc.mono = mono; doc.monoBold = monoBold;
  const med = await pdfDoc.embedFont(fs.readFileSync(path.join(process.cwd(), 'public', 'poppins-500.ttf')), { subset: true });
  const semi = await pdfDoc.embedFont(fs.readFileSync(path.join(process.cwd(), 'public', 'poppins-600.ttf')), { subset: true });
  doc.med = med; doc.semi = semi;
  const { marinho, cinza, cinzaClaro, fundoAmbiente, preto } = doc.cores;

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = TOPO;

  function novaPagina() {
    page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    y = TOPO;
  }
  function garantir(altura) {
    if (y - altura < RODAPE) novaPagina();
  }

  y = await cabecalhoA(page, doc);

  const margem = Number(orcamento.margem_percentual) || 0;
  const precos = ordem ? itens.map((it) => ({ mo: Number(it.mo) || 0, ma: Number(it.ma) || 0 })) : precosFinais(itens, margem, orcamento.acrescimo);
  const precoDe = new Map(itens.map((it, i) => [it, precos[i]]));

  // Grade de dados (cliente, data, validade, prazo) e faixa clara com obra, garantia e responsável.
  {
    const larguraTotal = PAGE_W - L - R;
    const cel = ordem?.celulas || [
      ['CLIENTE', cliente?.nome_empresa || '—', 1.4],
      ['DATA', fmtDate(orcamento.data_orcamento), 0.9],
      ['VALIDADE', `${orcamento.validade_dias} dias`, 0.9],
      ['PRAZO / GARANTIA', [orcamento.prazo_execucao_dias ? `${orcamento.prazo_execucao_dias} dias` : null, orcamento.garantia || null].filter(Boolean).join(' · ') || '—', 1.3],
    ];
    const soma = cel.reduce((t, c) => t + c[2], 0);
    let x = L; let altura = 0;
    const colunas = cel.map(([rot, val, peso], i) => {
      const w = larguraTotal * peso / soma;
      const linhas = wrapText(String(val), doc.semi, 10.5, w - 14);
      altura = Math.max(altura, linhas.length);
      const c = { rot, linhas, x, w, i }; x += w; return c;
    });
    for (const c of colunas) {
      const cx = c.x + (c.i ? 10 : 0);
      if (c.i) page.drawLine({ start: { x: c.x, y: y + 6 }, end: { x: c.x, y: y - 8 - altura * 13 }, thickness: 0.6, color: LINHA });
      page.drawText(c.rot, { x: cx, y, size: 8, font, color: MUDO });
      c.linhas.forEach((l, k) => page.drawText(l, { x: cx, y: y - 15 - k * 13, size: 10.5, font: doc.semi, color: TINTA }));
    }
    y -= 15 + altura * 13 + 6;
    page.drawLine({ start: { x: L, y }, end: { x: PAGE_W - R, y }, thickness: 0.6, color: LINHA });
    y -= 10;
    const faixa = [['OBRA', orcamento.endereco || ''], ...(ordem?.linhas || [])];
    const linhasFaixa = faixa.map(([rot, val]) => ({ rot, linhas: wrapText(String(val), font, 10.5, larguraTotal - 100) }));
    const hFaixa = linhasFaixa.reduce((t, f) => t + Math.max(1, f.linhas.length) * 13 + 3, 0) + 10;
    page.drawRectangle({ x: L, y: y - hFaixa + 8, width: larguraTotal, height: hFaixa, color: rgb(0.965, 0.973, 0.984) });
    let yy = y - 6;
    for (const f of linhasFaixa) {
      page.drawText(f.rot, { x: L + 10, y: yy, size: 8, font, color: MUDO });
      f.linhas.forEach((l, k) => page.drawText(l, { x: L + 90, y: yy - k * 13, size: 10.5, font: doc.med, color: TINTA }));
      yy -= Math.max(1, f.linhas.length) * 13 + 3;
    }
    y -= hFaixa + 8;
  }
  const grupos = [];
  for (const it of itens) {
    const resp = comAreas ? normalizarResponsavel(it.responsavel) : null;
    let grupo = grupos.find((g) => g.ambiente === it.ambiente && g.resp === resp);
    if (!grupo) {
      grupo = { ambiente: it.ambiente, resp, itens: [] };
      grupos.push(grupo);
    }
    grupo.itens.push(it);
  }

  let totalGeral = 0;
  let totalMO = 0;
  let totalMA = 0;

  // Colunas de valores (alinhadas à direita): mão de obra, material, total.
  const X_TOTAL = PAGE_W - R;
  const X_MA = X_TOTAL - 84;
  const X_MO = X_MA - 78;
  const W_TEXTO = X_MO - 70 - (L + 22);
  let numeroItem = 0;
  let numeroSecao = 0;
  const respUnico = comAreas ? null : responsavelUnico(itens, orcamento.responsavel);
  // calcula a altura (em pontos) que um item vai ocupar, pra decidir a quebra de página
  function medirItem(it) {
    const { mo, ma } = precoDe.get(it);
    const titulo = wrapText(String(it.servico || ''), doc.med, 10, W_TEXTO);
    const desc = it.descricao ? wrapText(String(it.descricao), font, 9, W_TEXTO) : [];
    return { mo, ma, titulo, desc, h: titulo.length * 12.5 + desc.length * 11 + 14 };
  }
  const alturaItem = (it) => medirItem(it).h;
  const dir = (txt, xDir, yy, size, f, cor) => page.drawText(txt, { x: xDir - f.widthOfTextAtSize(txt, size), y: yy, size, font: f, color: cor });
  function cabecalhoColunas() {
    // cabeçalho das colunas: mais respiro e texto em verde escuro, em destaque
    const VERDE_ESCURO = rgb(0.078, 0.325, 0.176);
    y -= 9;
    page.drawText('SERVIÇO', { x: L, y, size: 8.5, font: doc.semi, color: VERDE_ESCURO });
    dir('M. OBRA', X_MO, y, 8.5, doc.semi, VERDE_ESCURO);
    dir('MATERIAL', X_MA, y, 8.5, doc.semi, VERDE_ESCURO);
    dir('TOTAL', X_TOTAL, y, 8.5, doc.semi, VERDE_ESCURO);
    y -= 17;
  }

  // áreas por responsável (Renova): faixa de título + total de cada área
  let areaAtual, totalArea = 0;
  function fecharArea() {
    if (!comAreas || areaAtual === undefined) return;
    garantir(26);
    const txt = `Total ${areaAtual ? ROTULO_AREA[areaAtual].replace('Responsabilidade do', 'do') : 'geral'}: ${fmtBRL(totalArea)}`;
    const w = fontBold.widthOfTextAtSize(txt, 11);
    page.drawText(txt, { x: PAGE_W - R - w, y: y - 2, size: 11, font: fontBold, color: marinho });
    y -= 22;
  }
  function abrirArea(resp) {
    garantir(110);
    page.drawRectangle({ x: L, y: y - 8, width: PAGE_W - L - R, height: 24, color: marinho });
    page.drawText((resp ? ROTULO_AREA[resp] : 'Demais itens').toUpperCase(), { x: L + 8, y: y - 1, size: 11, font: fontBold, color: rgb(1, 1, 1) });
    y -= 30;
  }

  for (const grupo of grupos) {
    if (comAreas && grupo.resp !== areaAtual) { fecharArea(); areaAtual = grupo.resp; totalArea = 0; abrirArea(grupo.resp); }
    // regra: o título do ambiente nunca fica sozinho no fim da página — reserva espaço pro título + cabeçalho + primeiro item
    garantir(76 + alturaItem(grupo.itens[0]));
    numeroSecao += 1;
    page.drawText(`${numeroSecao} · ${String(grupo.ambiente || 'Geral').toUpperCase()}`, { x: L, y, size: 11, font: doc.semi, color: marinho });
    { const rr = respUnico || (!comAreas ? null : null); if (rr) dir(rr === 'locatario' ? 'Locatário' : 'Locador', PAGE_W - R, y, 8.5, font, MUDO); }
    y -= 7;
    page.drawLine({ start: { x: L, y }, end: { x: PAGE_W - R, y }, thickness: 1.6, color: marinho });
    y -= 14;
    cabecalhoColunas();
    let subtotalGrupo = 0;

    for (let idx = 0; idx < grupo.itens.length; idx++) {
      const it = grupo.itens[idx];
      const m = medirItem(it);
      const itemTotal = m.mo + m.ma;
      totalGeral += itemTotal;
      subtotalGrupo += itemTotal;
      totalMO += m.mo;
      totalMA += m.ma;
      garantir(m.h);

      numeroItem += 1;
      y -= 5;
      if (idx > 0) page.drawLine({ start: { x: L, y: y + 11 }, end: { x: PAGE_W - R, y: y + 11 }, thickness: 0.4, color: LINHA }); // sem linha logo abaixo do cabeçalho das colunas
      y -= 5;
      page.drawText(NUM(numeroItem), { x: L, y, size: 8.5, font: mono, color: MUDO });
      m.titulo.forEach((l, i) => page.drawText(l, { x: L + 22, y: y - i * 12.5, size: 10, font: doc.med, color: TINTA }));
      m.desc.forEach((l, i) => page.drawText(l, { x: L + 22, y: y - m.titulo.length * 12.5 - i * 11 + 1, size: 9, font, color: MUDO }));
      dir(fmtBRL(m.mo), X_MO, y, 8.5, mono, VALOR);
      dir(fmtBRL(m.ma), X_MA, y, 8.5, mono, VALOR);
      dir(fmtBRL(itemTotal), X_TOTAL, y, 9, doc.monoBold, TINTA);
      y -= m.titulo.length * 12.5 + m.desc.length * 11 + 2;
    }
    // subtotal do ambiente: mesmo valor que aparece no sistema
    garantir(26);
    {
      y -= 4;
      page.drawLine({ start: { x: L, y: y + 8 }, end: { x: PAGE_W - R, y: y + 8 }, thickness: 0.6, color: LINHA });
      const v = fmtBRL(subtotalGrupo);
      dir(v, X_TOTAL, y - 6, 10, doc.monoBold, marinho);
      dir('Subtotal', X_TOTAL - doc.monoBold.widthOfTextAtSize(v, 10) - 10, y - 6, 8.5, font, MUDO);
      y -= 20;
    }
    totalArea += subtotalGrupo;
    y -= 8;
  }
  fecharArea();

  const obs = String(orcamento.observacoes || '').split('\n').map((l) => l.trim()).filter(Boolean);
  let obsPrep = null;
  if (obs.length) {
    // Observações: texto pequeno e simples, sem caixa (uma linha fina à esquerda).
    const larg = PAGE_W - L - R - 14;
    const blocos = obs.map((l) => {
      const topico = /^[•\-\*]\s*/.test(l);
      const titulo = !topico && l.endsWith(':');
      const texto = topico ? l.replace(/^[•\-\*]\s*/, '') : l;
      // negrito até o primeiro ponto final em tópicos ("Andaimes ... altura. Se forem...")
      const corte = topico ? texto.indexOf('. ') : -1;
      const destaque = corte > 0 ? texto.slice(0, corte + 1) : '';
      const resto = corte > 0 ? texto.slice(corte + 2) : texto;
      const linhas = wrapText(texto, titulo ? doc.semi : font, 8, larg - (topico ? 10 : 0));
      return { topico, titulo, destaque, resto, linhas };
    });
    const altura = 4 + blocos.reduce((s, b) => s + b.linhas.length * 10 + (b.titulo ? 3 : 2), 0);
    obsPrep = { blocos, altura };
  }
  // ---- Cartão de pagamento (QR + como pagar) e caixa do total: medidas antes de desenhar, para o bloco final ficar colado ao rodapé.
  const wTotal = 190; const gapC = 12;
  const wCartao = PAGE_W - L - R - wTotal - gapC;
  let pixCopiaECola = null; let imgQr = null;
  const falta = Math.round((totalGeral - (Number(orcamento.valor_pago) || 0)) * 100) / 100; // com entrada paga, o Pix cobra só o resto
  if (orcamento.pagar_token) {
    try {
      // Pix de verdade (QR estático do Asaas) quando der; senão o QR do link de pagamento, que a pessoa lê com a câmera.
      if (orcamento.id && falta > 0 && orcamento.pagamento_cliente_status !== 'pago_total') {
        pixCopiaECola = await pixEstaticoDoOrcamento(createAdminClient(), { id: orcamento.id, numero: orcamento.numero, endereco: orcamento.endereco, imobiliaria: cliente?.nome_empresa || '' }, falta);
      }
      const png = await QRCode.toBuffer(pixCopiaECola || urlPagamento(orcamento.pagar_token), { margin: 1, width: 300, errorCorrectionLevel: 'M' });
      imgQr = await pdfDoc.embedPng(png);
    } catch (e) { console.error('[erro:pdf-orcamento]', e && e.message); }
  }
  const QR = 78;
  const xTextoC = imgQr ? L + 12 + QR + 14 : L + 14;
  const wTextoC = L + wCartao - 12 - xTextoC;
  const infinite = cliente?.pagamento_provedor === 'infinitepay';
  const mostraTik = tikpagCheckoutBase() && cliente?.tikpag_habilitado !== false;
  const links = [];
  if (imgQr) {
    if (infinite) links.push({ logo: 'infinitepay-logo.png', logoW: 62, txt: mostraTik ? 'Cartão em até 12x  >  clique aqui' : 'Em até 12x  >  clique aqui', url: urlPagamento(orcamento.pagar_token) });
    if (mostraTik) links.push({ logo: 'tikpag-logo.png', logoW: 42, txt: `Em até ${MAX_PARCELAS_TIKPAG}x em até ${MAX_CARTOES_TIKPAG} cartões  >  clique aqui`, url: urlPagamento(orcamento.pagar_token) });
    if (!infinite && !mostraTik) links.push({ logo: null, logoW: 0, txt: 'Boleto e Pix copia e cola  >  clique aqui', url: urlPagamento(orcamento.pagar_token) });
  }
  const textoPix = pixCopiaECola ? 'Abra o app do seu banco, escolha Pix > Pagar com QR code e leia o QR code ao lado.' : 'Aponte a câmera do celular para o QR code ao lado.';
  const linhasPix = imgQr ? wrapText(textoPix, font, 8, wTextoC) : [];
  const notaPix = imgQr ? wrapText(pixCopiaECola ? `Pix no valor ${falta < totalGeral ? 'que falta pagar' : 'total'} do orçamento; o pagamento é identificado pelo nº do orçamento.` : 'O pagamento é liberado após a aprovação do orçamento.', font, 7, wTextoC) : [];
  // altura do conteúdo à direita do QR
  const hConteudo = imgQr ? 12 + linhasPix.length * 10 + 8 + 12 + links.length * 17 + notaPix.length * 9 + 4 : 0;
  const hCartao = Math.max(ordem ? 66 : 96, imgQr ? Math.max(QR + 22, hConteudo + 24) : 0);
  const hFinal = hCartao + 16 + (obsPrep ? obsPrep.altura + 12 : 0) + 22;
  const RESERVA = hFinal;
  if (y > RODAPE + RESERVA) {
    y = RODAPE + RESERVA;
  } else if (y < RODAPE + RESERVA) {  // não cabe o bloco do total: vai para a página seguinte (antes invadia o rodapé)
    novaPagina();
    y = RODAPE + RESERVA;
  }

  {
    const topoC = y;
    if (imgQr) {
      rrect(page, L, topoC - hCartao, wCartao, hCartao, 6, { color: rgb(1, 1, 1), borderColor: LINHA, borderWidth: 0.8 });
      page.drawImage(imgQr, { x: L + 12, y: topoC - hCartao / 2 - QR / 2, width: QR, height: QR });
      const X0 = xTextoC; const azul = rgb(0.1, 0.3, 0.75);
      let yy = topoC - 16 - (hCartao - 24 - hConteudo) / 2;
      page.drawText('PAGAMENTO VIA PIX', { x: X0, y: yy, size: 8.5, font: doc.semi, color: marinho });
      linhasPix.forEach((l, i) => page.drawText(l, { x: X0, y: yy - 12 - i * 10, size: 8, font, color: TINTA }));
      yy -= 12 + linhasPix.length * 10 + 8;
      page.drawText(infinite || mostraTik ? 'PAGAMENTO NO CARTÃO' : 'BOLETO', { x: X0, y: yy, size: 8.5, font: doc.semi, color: marinho });
      yy -= 15;
      for (const lk of links) {
        let logoW = 0;
        if (lk.logo) {
          try {
            const lg = await pdfDoc.embedPng(fs.readFileSync(path.join(process.cwd(), 'public', lk.logo)));
            const logoH = lk.logoW * lg.height / lg.width;
            page.drawImage(lg, { x: X0, y: yy - 3, width: lk.logoW, height: logoH });
            logoW = lk.logoW + 6;
          } catch (e) { /* sem logo: só o texto */ }
        }
        const xt = X0 + logoW;
        let size = 8.5;
        while (size > 6.5 && doc.semi.widthOfTextAtSize(lk.txt, size) > wTextoC - logoW) size -= 0.5;
        const w = doc.semi.widthOfTextAtSize(lk.txt, size);
        page.drawText(lk.txt, { x: xt, y: yy, size, font: doc.semi, color: azul });
        page.drawLine({ start: { x: xt, y: yy - 2 }, end: { x: xt + w, y: yy - 2 }, thickness: 0.5, color: azul });
        const ctx = pdfDoc.context;
        const link = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [X0, yy - 6, xt + w, yy + 12], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(lk.url) } });
        page.node.addAnnot(ctx.register(link));
        yy -= 17;
      }
      notaPix.forEach((l, i) => page.drawText(l, { x: X0, y: yy + 4 - i * 9, size: 7, font, color: MUDO }));
    }
    if (ordem) {
      rrect(page, L, topoC - hCartao, wCartao, hCartao, 6, { color: rgb(1, 1, 1), borderColor: LINHA, borderWidth: 0.8 });
      const linhas = wrapText(ordem.nota, font, 9, wCartao - 28);
      linhas.forEach((l, i) => page.drawText(l, { x: L + 14, y: topoC - hCartao / 2 + (linhas.length - 1) * 6.5 - 3 - i * 13, size: 9, font, color: MUDO }));
    }
    // caixa do total (à direita; sem QR ocupa só o lado direito)
    const xT = L + wCartao + gapC;
    rrect(page, xT, topoC - hCartao, wTotal, hCartao, 6, { color: rgb(1, 1, 1), borderColor: VERDE, borderWidth: 1.6 });
    const cy = topoC - hCartao / 2;
    page.drawText(ordem?.rotuloTotal || 'TOTAL', { x: xT + 14, y: cy + 14, size: 8, font: doc.semi, color: MUDO });
    dir(fmtBRL(totalGeral), xT + wTotal - 14, cy + 11, 15, doc.monoBold, VERDE);
    page.drawLine({ start: { x: xT + 14, y: cy - 2 }, end: { x: xT + wTotal - 14, y: cy - 2 }, thickness: 0.6, color: LINHA });
    const nm = (n) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    page.drawText(`M. obra ${nm(totalMO)}`, { x: xT + 14, y: cy - 16, size: 8.5, font, color: MUDO });
    dir(`Material ${nm(totalMA)}`, xT + wTotal - 14, cy - 16, 8.5, font, MUDO);
    y = topoC - hCartao - 16;
  }

  // Observações / o que não está incluído: linha com "•" vira tópico; linha terminada em ":" vira título.
  if (obsPrep) {
    const { blocos, altura } = obsPrep;
    const larg = PAGE_W - L - R - 14;
    garantir(altura + 8);
    y -= 2;
    page.drawLine({ start: { x: L + 1, y: y + 6 }, end: { x: L + 1, y: y - altura + 6 }, thickness: 1.4, color: marinho });
    let yy = y - 4;
    for (const b of blocos) {
      if (b.titulo) {
        page.drawText(b.linhas[0], { x: L + 9, y: yy, size: 8.5, font: doc.semi, color: marinho });
        yy -= 10 + 3;
        continue;
      }
      page.drawText('•', { x: L + 9, y: yy, size: 8, font: fontBold, color: MUDO });
      if (b.destaque) {
        const todas = wrapText(`${b.destaque} ${b.resto}`, font, 8, larg - 10);
        todas.forEach((l, i) => {
          if (i === 0 && l.startsWith(b.destaque)) {
            page.drawText(b.destaque, { x: L + 19, y: yy, size: 8, font: doc.semi, color: TINTA });
            page.drawText(l.slice(b.destaque.length), { x: L + 19 + doc.semi.widthOfTextAtSize(b.destaque, 8), y: yy, size: 8, font, color: MUDO });
          } else page.drawText(l, { x: L + 19, y: yy - i * 10, size: 8, font, color: MUDO });
        });
        yy -= todas.length * 10 + 2;
      } else {
        b.linhas.forEach((l, i) => page.drawText(l, { x: L + 19, y: yy - i * 10, size: 8, font, color: MUDO }));
        yy -= b.linhas.length * 10 + 2;
      }
    }
    y -= altura + 10;
  }

  { const t1 = 'Para dúvidas entre em contato: '; page.drawText(t1, { x: L, y, size: 8.5, font, color: MUDO }); page.drawText(EMPRESA.telefone, { x: L + font.widthOfTextAtSize(t1, 8.5), y, size: 8.5, font: doc.semi, color: TINTA }); }
  rodapeA(doc);

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
