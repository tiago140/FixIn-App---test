import { ROTULO_AREA, normalizarResponsavel, ordenarPorArea, temAreas, responsavelUnico } from './areasResponsavel';
import { rgb, PDFString } from 'pdf-lib';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { urlPagamento, urlTikpagDoOrcamento, tikpagCheckoutBase, MAX_PARCELAS_TIKPAG } from './pagamentoOrcamento';
import { EMPRESA } from './empresaConfig';
import { organizarSeguroFianca } from './seguroFianca';
import { createAdminClient } from './supabase/admin';
import { pixEstaticoDoOrcamento } from './pixEstatico';
import { fmtBRL, fmtDate, arredondarParaCima } from './format';
import { PAGE_W, PAGE_H, ML, MR, TOPO, RODAPE, wrapText, criarDocumentoPadrao, desenharCabecalho, desenharRodapeEmpresa } from './pdfPadrao';

const RESERVA_EXTRA = 215; // espaço para o total + pagamento + caixa de observações na mesma página
const ALTURA_BLOCO_FINAL = 190 + 132; // + bloco de pagamento (QR code) // reserva maior por causa da linha extra de MO/MA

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

export async function gerarPdfOrcamento(orcamento, cliente, itensOriginais) {
  const itens = ordenarPorArea(orcamento.seguro_fianca ? organizarSeguroFianca(itensOriginais) : itensOriginais);
  const comAreas = temAreas(itens);
  const doc = await criarDocumentoPadrao();
  doc.referencia = { rotulo: orcamento.tipo === 'manutencao' ? 'ORÇAMENTO · MANUTENÇÃO' : 'ORÇAMENTO', numero: orcamento.numero };
  const { pdfDoc, font, fontBold } = doc;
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

  y = desenharCabecalho(page, doc, y);

  const margem = Number(orcamento.margem_percentual) || 0;
  const fatorMargem = 1 + margem / 100;

  function campo(label, valor, larguraLabel) {
    page.drawText(label, { x: ML, y, size: 10.5, font: fontBold, color: preto });
    const linhas = wrapText(String(valor || ''), font, 10.5, PAGE_W - ML - MR - larguraLabel);
    linhas.forEach((l, i) => page.drawText(l, { x: ML + larguraLabel, y: y - i * 13, size: 10.5, font, color: preto }));
    y -= Math.max(14, linhas.length * 13);
  }

  campo('Data do orçamento:', fmtDate(orcamento.data_orcamento), 130);
  campo('Validade:', `${orcamento.validade_dias} dias`, 130);
  if (cliente?.nome_empresa) campo('Cliente:', cliente.nome_empresa, 130);
  { const ru = responsavelUnico(itens, orcamento.responsavel); if (ru) campo('Responsável:', ru === 'locatario' ? 'Locatário' : 'Locador', 130); }
  campo('Endereço:', orcamento.endereco || '', 130);
  if (orcamento.garantia) campo('Garantia:', orcamento.garantia, 130);
  if (orcamento.prazo_execucao_dias) campo('Prazo de execução:', `${orcamento.prazo_execucao_dias} dias corridos`, 130);
  y -= 10;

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

  // calcula a altura (em pontos) que um item vai ocupar, pra decidir a quebra de página
  function alturaItem(it) {
    const moExibido = arredondarParaCima((Number(it.mo) || 0) * fatorMargem);
    const maExibido = arredondarParaCima((Number(it.ma) || 0) * fatorMargem);
    const valorTexto = `MO ${fmtBRL(moExibido)} | MA ${fmtBRL(maExibido)} | Total ${fmtBRL(moExibido + maExibido)}`;
    const larguraValor = fontBold.widthOfTextAtSize(valorTexto, 9);
    const tituloTexto = `${it.servico}${it.descricao ? ': ' + it.descricao : ''}`;
    const ambientePrefixo = `${it.ambiente || ''}  `;
    const larguraPrefixo = fontBold.widthOfTextAtSize(ambientePrefixo, 10);
    const larguraDisponivel = PAGE_W - ML - MR - 16 - larguraValor - 10;
    const linhas = quebrarItem(tituloTexto, font, 10, Math.max(60, larguraDisponivel - larguraPrefixo), PAGE_W - ML - MR - 12);
    return linhas.length * 13 + 8;
  }

  // áreas por responsável (Renova): faixa de título + total de cada área
  let areaAtual, totalArea = 0;
  function fecharArea() {
    if (!comAreas || areaAtual === undefined) return;
    garantir(26);
    const txt = `Total ${areaAtual ? ROTULO_AREA[areaAtual].replace('Responsabilidade do', 'do') : 'geral'}: ${fmtBRL(totalArea)}`;
    const w = fontBold.widthOfTextAtSize(txt, 11);
    page.drawText(txt, { x: PAGE_W - MR - w, y: y - 2, size: 11, font: fontBold, color: marinho });
    y -= 22;
  }
  function abrirArea(resp) {
    garantir(60);
    page.drawRectangle({ x: ML, y: y - 8, width: PAGE_W - ML - MR, height: 24, color: marinho });
    page.drawText((resp ? ROTULO_AREA[resp] : 'Demais itens').toUpperCase(), { x: ML + 8, y: y - 1, size: 11, font: fontBold, color: rgb(1, 1, 1) });
    y -= 30;
  }

  for (const grupo of grupos) {
    if (comAreas && grupo.resp !== areaAtual) { fecharArea(); areaAtual = grupo.resp; totalArea = 0; abrirArea(grupo.resp); }
    // regra: o título do ambiente nunca fica sozinho no fim da página — reserva espaço pro título + primeiro item juntos
    garantir(28 + alturaItem(grupo.itens[0]));
    page.drawRectangle({ x: ML, y: y - 6, width: PAGE_W - ML - MR, height: 20, color: fundoAmbiente });
    page.drawText(grupo.ambiente.toUpperCase(), { x: ML + 6, y: y - 1, size: 10.5, font: fontBold, color: marinho });
    y -= 24;
    let subtotalGrupo = 0;

    for (let idx = 0; idx < grupo.itens.length; idx++) {
      const it = grupo.itens[idx];
      const moExibido = arredondarParaCima((Number(it.mo) || 0) * fatorMargem);
      const maExibido = arredondarParaCima((Number(it.ma) || 0) * fatorMargem);
      const itemTotal = moExibido + maExibido;
      totalGeral += itemTotal;
      subtotalGrupo += itemTotal;
      totalMO += moExibido;
      totalMA += maExibido;

      const valorTexto = `MO ${fmtBRL(moExibido)} | MA ${fmtBRL(maExibido)} | Total ${fmtBRL(itemTotal)}`;
      const larguraValor = fontBold.widthOfTextAtSize(valorTexto, 9);
      const tituloTexto = `${it.servico}${it.descricao ? ': ' + it.descricao : ''}`;
      const ambientePrefixo = `${it.ambiente || ''}  `;
      const larguraPrefixo = fontBold.widthOfTextAtSize(ambientePrefixo, 10);
      const larguraDisponivel = PAGE_W - ML - MR - 16 - larguraValor - 10;

      const linhas = quebrarItem(tituloTexto, font, 10, Math.max(60, larguraDisponivel - larguraPrefixo), PAGE_W - ML - MR - 12);
      garantir(linhas.length * 13 + 8);

      page.drawText('•', { x: ML + 2, y, size: 10, font, color: cinza });
      page.drawText(ambientePrefixo, { x: ML + 12, y, size: 10, font: fontBold, color: preto });
      page.drawText(linhas[0] || '', { x: ML + 12 + larguraPrefixo, y, size: 10, font, color: preto });
      for (let li = 1; li < linhas.length; li++) {
        page.drawText(linhas[li], { x: ML + 12, y: y - li * 13, size: 10, font, color: preto });
      }
      page.drawText(valorTexto, { x: PAGE_W - MR - larguraValor, y, size: 9, font: fontBold, color: rgb(0.3, 0.3, 0.3) });
      y -= linhas.length * 13 + 6;

      if (idx < grupo.itens.length - 1) {
        page.drawLine({ start: { x: ML + 8, y: y + 11.5 }, end: { x: PAGE_W - MR, y: y + 11.5 }, thickness: 0.4, color: rgb(0.92, 0.92, 0.92) });
      }
    }
    // subtotal do grupo (Pintura geral, Reparos, Faxina e limpeza…): mesmo valor que aparece no sistema
    garantir(24);
    {
      const txtSub = `Subtotal ${grupo.ambiente}: ${fmtBRL(subtotalGrupo)}`;
      const wSub = fontBold.widthOfTextAtSize(txtSub, 10.5);
      page.drawLine({ start: { x: PAGE_W - MR - wSub - 8, y: y + 8 }, end: { x: PAGE_W - MR, y: y + 8 }, thickness: 0.6, color: marinho });
      page.drawText(txtSub, { x: PAGE_W - MR - wSub, y: y - 6, size: 10.5, font: fontBold, color: marinho });
      y -= 18;
    }
    totalArea += subtotalGrupo;
    y -= 8;
  }
  fecharArea();

  const obs = String(orcamento.observacoes || '').split('\n').map((l) => l.trim()).filter(Boolean);
  let obsPrep = null;
  if (obs.length) {
    const larg = PAGE_W - ML - MR - 28;
    const blocos = obs.map((l) => {
      const topico = /^[•\-\*]\s*/.test(l);
      const titulo = !topico && l.endsWith(':');
      const texto = topico ? l.replace(/^[•\-\*]\s*/, '') : l;
      // negrito até o primeiro ponto final em tópicos ("Andaimes ... altura. Se forem...")
      const corte = topico ? texto.indexOf('. ') : -1;
      const destaque = corte > 0 ? texto.slice(0, corte + 1) : '';
      const resto = corte > 0 ? texto.slice(corte + 2) : texto;
      const linhas = wrapText(texto, titulo ? fontBold : font, 9, larg - (topico ? 14 : 0));
      return { topico, titulo, destaque, resto, linhas };
    });
    const altura = 12 + blocos.reduce((s, b) => s + b.linhas.length * 11 + (b.titulo ? 5 : 4), 0) + 4;
    obsPrep = { blocos, altura };
  }
  const RESERVA = obsPrep ? obsPrep.altura + RESERVA_EXTRA : ALTURA_BLOCO_FINAL;
  if (y > RODAPE + RESERVA) {
    y = RODAPE + RESERVA;
  } else if (y < RODAPE + RESERVA) {  // não cabe o bloco do total: vai para a página seguinte (antes invadia o rodapé)
    novaPagina();
    y = RODAPE + RESERVA;
  }

  page.drawLine({ start: { x: ML, y }, end: { x: PAGE_W - MR, y }, thickness: 1, color: rgb(0.75, 0.75, 0.75) });
  y -= 14;
  page.drawText(`Total > ${fmtBRL(totalGeral)} (COM MATERIAL INCLUSO)`, { x: ML, y, size: 15, font: fontBold, color: marinho });
  y -= 15;
  page.drawText(`Mão de obra: ${fmtBRL(totalMO)}    |    Material: ${fmtBRL(totalMA)}`, { x: ML, y, size: 8.5, font: fontBold, color: preto });
  y -= 20;

  page.drawText('Formas de pagamento:', { x: ML, y, size: 10.5, font: fontBold, color: preto });
  y -= 15;
  page.drawText(orcamento.forma_pagamento || '', { x: ML, y, size: 10.5, font, color: preto });
  y -= 16;

  // Pagamento: QR code (Pix e Boleto) e link de parcelamento TikPag. O endereço é fixo: a cobrança nasce quando o link é aberto.
  if (orcamento.pagar_token) {
    y -= 4;
    const qrSize = 78;
    try {
      // Pix de verdade (QR estático do Asaas) quando der; senão o QR do link de pagamento, que a pessoa lê com a câmera.
      let pixCopiaECola = null;
      if (cliente?.pagamento_provedor !== 'infinitepay' && orcamento.id && totalGeral > 0 && orcamento.pagamento_cliente_status !== 'pago_total') {
        pixCopiaECola = await pixEstaticoDoOrcamento(createAdminClient(), { id: orcamento.id, numero: orcamento.numero, endereco: orcamento.endereco, imobiliaria: cliente?.nome_empresa || '' }, Math.round(totalGeral * 100) / 100);
      }
      const png = await QRCode.toBuffer(pixCopiaECola || urlPagamento(orcamento.pagar_token), { margin: 1, width: 300, errorCorrectionLevel: 'M' });
      const img = await pdfDoc.embedPng(png);
      page.drawImage(img, { x: ML, y: y - qrSize + 10, width: qrSize, height: qrSize });
      const X0 = ML + qrSize + 14;
      const azul = rgb(0.1, 0.3, 0.75);
      const infinite = cliente?.pagamento_provedor === 'infinitepay';
      const mostraTik = tikpagCheckoutBase() && cliente?.tikpag_habilitado !== false;
      page.drawText(`Valor: ${fmtBRL(totalGeral)}`, { x: X0, y: y - 8, size: 13, font: fontBold, color: marinho });
      // Opção 1: Pix (QR code). O QR abre a página de pagamento: leia com a CÂMERA do celular, não com o leitor Pix do banco.
      page.drawText('PAGAMENTO VIA PIX', { x: X0, y: y - 25, size: 10, font: fontBold, color: marinho });
      page.drawText(pixCopiaECola ? 'Abra o app do seu banco, escolha Pix > Pagar com QR code e leia o QR code ao lado.' : 'Aponte a câmera do celular para o QR code ao lado (não use o leitor Pix do banco).', { x: X0, y: y - 37, size: 8.5, font, color: preto });
      // Opção 2: cartão (link). Uma linha por link, cada uma com o logo do provedor.
      page.drawText(infinite || mostraTik ? 'PAGAMENTO NO CARTÃO' : 'BOLETO', { x: X0, y: y - 54, size: 10, font: fontBold, color: marinho });
      const links = [];
      if (infinite) links.push({ logo: 'infinitepay-logo.png', logoW: 86, txt: mostraTik ? 'Cartão em até 12x  >  clique aqui' : 'Pagamento em até 12x  >  clique aqui', url: urlPagamento(orcamento.pagar_token) });
      if (mostraTik) links.push({ logo: 'tikpag-logo.png', logoW: 58, txt: `Em até ${MAX_PARCELAS_TIKPAG}x em até 5 cartões  >  clique aqui`, url: urlTikpagDoOrcamento(orcamento.pagar_token) });
      if (!infinite && !mostraTik) links.push({ logo: null, logoW: 0, txt: 'Boleto e Pix copia e cola  >  clique aqui', url: urlPagamento(orcamento.pagar_token) });
      let y0 = y - 76;
      for (const lk of links) {
        const w = fontBold.widthOfTextAtSize(lk.txt, 10.5);
        let logoW = 0;
        if (lk.logo) {
          try {
            const lg = await pdfDoc.embedPng(fs.readFileSync(path.join(process.cwd(), 'public', lk.logo)));
            const logoH = lk.logoW * lg.height / lg.width;
            page.drawImage(lg, { x: X0, y: y0 - 4, width: lk.logoW, height: logoH });
            logoW = lk.logoW + 8;
          } catch (e) { /* sem logo: só o texto */ }
        }
        const xt = X0 + logoW;
        page.drawText(lk.txt, { x: xt, y: y0, size: 10.5, font: fontBold, color: azul });
        page.drawLine({ start: { x: xt, y: y0 - 2 }, end: { x: xt + w, y: y0 - 2 }, thickness: 0.6, color: azul });
        const ctx = pdfDoc.context;
        const link = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [X0, y0 - 6, xt + w, y0 + 14], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(lk.url) } });
        page.node.addAnnot(ctx.register(link));
        y0 -= 18;
      }
      page.drawText(pixCopiaECola ? 'Pix no valor total do orçamento; o pagamento é identificado pelo nº do orçamento.' : 'O pagamento é liberado após a aprovação do orçamento.', { x: X0, y: y0 - 2, size: 8, font, color: cinza });
      y = Math.min(y - qrSize - 14, y0 - 16);
    } catch (e) { /* sem QR o PDF sai normal */ }
  }

  // Observações / o que não está incluído: caixa organizada no fim do orçamento. Linha com "•" vira tópico; linha terminada em ":" vira título.
  if (obsPrep) {
    const { blocos, altura } = obsPrep;
    const larg = PAGE_W - ML - MR - 28;
    garantir(altura + 12);
    y -= 6;
    page.drawRectangle({ x: ML, y: y - altura, width: PAGE_W - ML - MR, height: altura, color: fundoAmbiente, borderColor: cinzaClaro, borderWidth: 0.8 });
    page.drawRectangle({ x: ML, y: y - altura, width: 3, height: altura, color: marinho });
    let yy = y - 13;
    for (const b of blocos) {
      if (b.titulo) {
        page.drawText(b.linhas[0], { x: ML + 14, y: yy, size: 10, font: fontBold, color: marinho });
        yy -= 11 + 4;
        continue;
      }
      page.drawText('•', { x: ML + 14, y: yy, size: 9, font: fontBold, color: marinho });
      if (b.destaque) {
        // 1ª linha: parte em negrito + início do resto; demais linhas normais
        const todas = wrapText(`${b.destaque} ${b.resto}`, font, 9, larg - 14);
        todas.forEach((l, i) => {
          if (i === 0 && l.startsWith(b.destaque)) {
            page.drawText(b.destaque, { x: ML + 28, y: yy, size: 9, font: fontBold, color: preto });
            page.drawText(l.slice(b.destaque.length), { x: ML + 28 + fontBold.widthOfTextAtSize(b.destaque, 9), y: yy, size: 9, font, color: preto });
          } else page.drawText(l, { x: ML + 28, y: yy - i * 11, size: 9, font, color: preto });
        });
        yy -= todas.length * 11 + 4;
      } else {
        b.linhas.forEach((l, i) => page.drawText(l, { x: ML + 28, y: yy - i * 11, size: 9, font, color: preto }));
        yy -= b.linhas.length * 11 + 4;
      }
    }
    y -= altura + 12;
  }

  page.drawText(`Para dúvidas entre em contato: ${EMPRESA.telefone}`, { x: ML, y, size: 10.5, font: fontBold, color: preto });
  desenharRodapeEmpresa(page, doc);

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
