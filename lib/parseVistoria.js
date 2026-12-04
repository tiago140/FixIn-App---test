/* ======================================================================
   LEITOR DE VISTORIAS / ORÇAMENTOS EM PDF  (núcleo compartilhado)
   - Reconhece 6 formatos, roda TODOS e escolhe o que aproveita mais o texto.
   - Independe da ordem em que o leitor de PDF entrega as linhas quebradas.
   - "Contabilidade de linhas": toda linha relevante do PDF precisa virar item
     ou ser reconhecida como cabeçalho/rodapé. O que sobrar é reportado em
     itens.diagnostico.naoLidas — nunca é descartado em silêncio.
   Escrito em ES5 de propósito (roda igual no navegador e no servidor).
   ====================================================================== */

var VT_RE_PAGINA = /^(P[aá]gina|Pag\.|\d+\s*\/\s*\d+$)/i;
var VT_RE_RODAPE_GERAL = /^(Observa[cç][aã]o|TOTAL|Total|Soma|Assinatura)/;
var VT_RE_META = /^(Cliente|Data |Data:|Endere[cç]o|Im[oó]vel|Validade|Prazo|Observa|Foram removidos|Consolida|Itens separados|Total|TOTAL|Soma|M[aã]o de obra|Nota|Vistoriador|Ambientes:|LISTA|OR[CÇ]AMENTO|SERVI[CÇ]O\s+MO|Local\s*\/|Item$|It$|Vistoria|A soma|Rua |Avenida |Av\. )/i;

function vtNormalizar(texto){
  var t = String(texto || '').replace(/\u00a0/g, ' ');
  // emendas comuns da extração de PDF: "...Gourmet29. Substituir" e "...R$ 216,0021, Móveis"
  t = t.replace(/([a-zà-ÿ])(\d+\.\s)/g, '$1\n$2');
  t = t.replace(/(,\d{2})(\d+,\s)/g, '$1\n$2');
  // título de seção colado no fim da linha anterior: "...Fazer limpeza 7. Escadaria Apresenta Manchas..." (ORC-0047).
  // Sem isto o título virava texto do item anterior e os itens da escadaria ficavam no ambiente errado (Cozinha).
  t = t.replace(/([a-zà-ÿ])[ \t]+(\d{1,2})\.[ \t]+(?=[A-ZÀ-Ý][a-zà-ÿ]{3,})/g, '$1\n$2. ');
  return t.split(/\r?\n/).map(function(l){ return l.replace(/[ \t]+/g, ' ').trim(); }).filter(Boolean);
}
function vtSoMaiusculas(l){
  var letras = l.replace(/[^A-Za-zÀ-ÿ]/g, '');
  return letras.length > 0 && letras === letras.toUpperCase();
}
function vtNumeroBRL(s){
  s = String(s).trim();
  if (s === '' || s === '—' || s === '-') return 0;
  return parseFloat(s.replace(/^R\$\s*/, '').replace(/\./g, '').replace(',', '.')) || 0;
}
function vtSemAcento(s){ return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s; }
function vtTokens(s){ return vtSemAcento(String(s).toLowerCase()).match(/[a-z]{4,}/g) || []; }
// Uma linha "N.N - texto:" tem a cara de item do Formato 1 (dois níveis + dois pontos) — se o Formato 3
// (lista numerada de UM nível só) tentar engolir essa linha como continuação, ele acaba colando
// várias seções inteiras numa só. Melhor recusar e deixar sobrar, pra o Formato 1 vencer a comparação.
var VT_RE_PARECE_ITEM_2NIVEIS = /^\d+\.\d+\s*[-–—].*:/;
function vtContinuacaoValida(l){ return !vtSoMaiusculas(l) && !VT_RE_PAGINA.test(l) && !VT_RE_RODAPE_GERAL.test(l) && !VT_RE_PARECE_ITEM_2NIVEIS.test(l); }

/* ---------- Formato 1: "N. Ambiente" + "N.N - Componente: descrição" ----------
   Alguns laudos (ex.: AE Patrimônio) têm uma seção geral que usa mais um nível:
   "N. Imóvel" -> "N.N - Ambientes" (só um rótulo, sem dois pontos) -> "N.N.N - Observação: texto".
   Esses dois casos extras viram itens também, em vez de serem descartados em silêncio. */
var VT_RE_AMBIENTE1 = /^(\d+)\.\s+([A-Za-zÀ-ÿ0-9 \/\-.]+)$/;
var VT_RE_ITEM1 = /^(\d+)\.(\d+)\s*-\s*([^:]+):\s*(.+)$/;
var VT_RE_SUBROTULO1 = /^(\d+)\.(\d+)\s*-\s*([A-Za-zÀ-ÿ0-9 \/\-.]+)$/;
var VT_RE_SUBITEM1 = /^(\d+)\.(\d+)\.(\d+)\s*-\s*([^:]+):\s*(.+)$/;
function vtFormato1(linhas, ctx){
  var itens = [], ambiente = null, ultimo = null;
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    var msi = l.match(VT_RE_SUBITEM1);                       // "N.N.N - Rótulo: texto" (3 níveis, com dois pontos)
    if (msi){ ultimo = {ambiente: ambiente || 'Geral', servico: msi[4].trim(), descricao: msi[5].trim(), mo: 0, ma: 0}; itens.push(ultimo); ctx.i(i); continue; }
    var mi = l.match(VT_RE_ITEM1);
    if (mi){ ultimo = {ambiente: ambiente || 'Geral', servico: mi[3].trim(), descricao: mi[4].trim(), mo: 0, ma: 0}; itens.push(ultimo); ctx.i(i); continue; }
    var mm = l.match(VT_RE_AMBIENTE1);
    if (mm){
      ambiente = mm[2].trim();
      // título com a observação colada ("Escadaria Apresenta Manchas de Tinta..."): o ambiente é só o nome; a observação
      // já aparece nos itens N.N logo abaixo, então não vira item de novo (senão seria cobrada em dobro).
      var mt = ambiente.match(/^(.{3,40}?)\s+(?:Apresenta|Possui|Com|Sem)\s+.+$/);
      if (mt && ambiente.split(' ').length > 3) ambiente = mt[1].trim();
      ultimo = null; ctx.u(i); continue;
    }
    var msr = l.match(VT_RE_SUBROTULO1);                     // "N.N - Rótulo" (2 níveis, sem dois pontos) — só um sub-título, não gera item
    if (msr){ ultimo = null; ctx.u(i); continue; }
    if (ultimo && vtContinuacaoValida(l)){ ultimo.descricao += ' ' + l; ctx.i(i); continue; }   // texto que quebrou de linha
    ultimo = null;
  }
  return itens;
}

/* ---------- Formato 2: "N.N Ambiente – Componente: descrição  R$ valor" ---------- */
var VT_RE_ITEM2 = /^(\d+)\.(\d+)\s+(.+)$/;
var VT_RE_VALOR2 = /R\$\s*[\d.,]+/g;
function vtFormato2(linhas, ctx){
  var itens = [], i = 0;
  while (i < linhas.length){
    var m = linhas[i].match(VT_RE_ITEM2);
    if (!m){ i++; continue; }
    var resto = m[3], usados = [i], j = i + 1;
    while (j < linhas.length && !VT_RE_ITEM2.test(linhas[j]) && !VT_RE_RODAPE_GERAL.test(linhas[j]) && !vtSoMaiusculas(linhas[j])){
      resto += ' ' + linhas[j]; usados.push(j); j++;
    }
    var limpo = resto.replace(VT_RE_VALOR2, '').replace(/\s+/g, ' ').trim();
    var partes = limpo.split(/\s+[–—-]\s+/);
    if (partes.length >= 2){
      var resto2 = partes.slice(1).join(' - ');
      var m2 = resto2.match(/^([^:]+):\s*(.+)$/);
      itens.push({ambiente: partes[0].trim(), servico: m2 ? m2[1].trim() : resto2.trim(), descricao: m2 ? m2[2].trim() : '', mo: 0, ma: 0});
      usados.forEach(function(x){ ctx.i(x); });
    }
    i = j;
  }
  return itens;
}

/* ---------- Formato 3: ambiente "N. Nome" (sem ponto final) + itens "N. Componente — descrição." ---------- */
var VT_RE_NUM = /^(\d+)\.\s+(.+)$/;
function vtFormato3(linhas, ctx){
  var itens = [], ambiente = null, reg = null, ultimoN = null;
  function fechar(){
    if (!reg) return;
    var t = reg.partes.join(' ').replace(/\s+/g, ' ').trim();
    var completo = /\.$/.test(t);
    if (completo || reg.idx.length > 1){
      var sp = completo ? t.slice(0, -1).trim() : t;
      var ps = sp.split(/\s+[—–]\s+/);
      itens.push({ambiente: ambiente || 'Geral', servico: ps.length >= 2 ? ps[0].trim() : sp, descricao: ps.length >= 2 ? ps.slice(1).join(' - ').trim() : '', mo: 0, ma: 0, _n: reg.n});
      ultimoN = reg.n;
    } else {
      ambiente = t;
    }
    var ehItem = completo || reg.idx.length > 1;
    var suspeito = !ehItem && ultimoN !== null && reg.n === ultimoN + 1;   // parece o PRÓXIMO item, mas sem ponto final
    reg.idx.forEach(function(x){ if (ehItem) ctx.i(x); else if (!suspeito) ctx.u(x); });
    reg = null;
  }
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    var m = l.match(VT_RE_NUM);
    if (m){ fechar(); reg = {n: parseInt(m[1], 10), partes: [m[2]], idx: [i]}; continue; }
    if (reg && !/\.$/.test(reg.partes.join(' ').trim()) && vtContinuacaoValida(l)){ reg.partes.push(l); reg.idx.push(i); continue; }
    fechar();
  }
  fechar();
  return itens;
}

/* ---------- Formato 4: "N, Componente: descrição, MO: R$ x | MA: R$ y | Total: R$ z" ---------- */
var VT_RE_ITEM4_START = /^(\d+),\s*[A-Za-zÀ-ÿ]/;
var VT_RE_ITEM4_COMPLETO = /^(\d+),\s*([^:]+):\s*(.+?),\s*MO:\s*R\$\s*([\d.]+,\d{2})\s*\|\s*MA:\s*R\$\s*([\d.]+,\d{2})\s*\|\s*Total:\s*R\$\s*([\d.]+,\d{2})/;
var VT_RE_RODAPE4 = /^(TOTAL|M[aã]o de obra|Total original|Foram removidos|OR[CÇ]AMENTO|Cliente:)/i;
function vtFormato4(linhas, ctx){
  var itens = [], ambiente = null, i = 0;
  while (i < linhas.length){
    var l = linhas[i];
    if (VT_RE_RODAPE4.test(l)){ ctx.u(i); i++; continue; }
    if (!VT_RE_ITEM4_START.test(l)){
      if (l.indexOf(':') === -1 && l.length < 60){ ambiente = l; ctx.u(i); }
      i++; continue;
    }
    var acc = l, idx = [i], j = i + 1;
    while (!VT_RE_ITEM4_COMPLETO.test(acc) && j < linhas.length && !VT_RE_ITEM4_START.test(linhas[j])){ acc += ' ' + linhas[j]; idx.push(j); j++; }
    var m = acc.match(VT_RE_ITEM4_COMPLETO);
    if (m){
      itens.push({ambiente: ambiente || 'Geral', servico: m[2].trim(), descricao: m[3].trim(), mo: vtNumeroBRL(m[4]), ma: vtNumeroBRL(m[5]), _n: parseInt(m[1], 10)});
      idx.forEach(function(x){ ctx.i(x); });
      i = j;
    } else { i++; }
  }
  return itens;
}

/* ---------- Formato 5: tabela "SERVIÇO | MO | MATERIAL | TOTAL | ORIGEM" (ambiente em MAIÚSCULAS) ----------
   Uma linha da tabela pode chegar em qualquer ordem, dependendo do leitor:
     (a) descrição, valores, origem    (b) descrição (1ª parte) + valores + origem, e o resto DEPOIS
   A regra é: os 3 valores FECHAM a linha. Texto antes dos valores = descrição em andamento.
   Texto depois dos valores que começa em minúscula = fim da descrição (se ainda não acabou em ponto)
   ou continuação da coluna "origem" (ignorada). */
var VT_TOK5 = '(?:R\\$\\s*[\\d.]+(?:,\\d{1,2})?|—)';
var VT_RE_TRIPLA5 = new RegExp('^(.*?)\\s*(' + VT_TOK5 + ')\\s+(' + VT_TOK5 + ')\\s+(' + VT_TOK5 + ')\\s*(.*)$');
var VT_RE_CABECALHO5 = /^SERVI[CÇ]O MO MATERIAL TOTAL/i;
function vtFormato5(linhas, ctx){
  var itens = [], ambiente = null, buffer = [], bufIdx = [], ultimo = null, fim = false;
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    if (fim) break;
    if (VT_RE_CABECALHO5.test(l)){ ctx.u(i); buffer = []; bufIdx = []; ultimo = null; continue; }
    if (/^OBSERVA[CÇ][AÃ]O/i.test(l) && vtSoMaiusculas(l)){ for (var k = i; k < linhas.length; k++) ctx.u(k); fim = true; continue; }   // observações finais
    var m = l.match(VT_RE_TRIPLA5);
    if (m){
      var desc = (buffer.join(' ') + ' ' + m[1]).replace(/\s+/g, ' ').trim();
      if (desc){
        ultimo = {ambiente: ambiente || 'Geral', servico: desc, descricao: '', mo: vtNumeroBRL(m[2]), ma: vtNumeroBRL(m[3]), _completo: /[.!?]$/.test(desc)};
        itens.push(ultimo);
        bufIdx.forEach(function(x){ ctx.i(x); }); ctx.i(i);
      }
      buffer = []; bufIdx = [];
      continue;
    }
    if (vtSoMaiusculas(l)){ ambiente = l; ctx.u(i); buffer = []; bufIdx = []; ultimo = null; continue; }
    if (ambiente === null) continue;                       // título/endereço antes da 1ª seção
    var minuscula = /^[a-zà-ÿ(]/.test(l);
    if (buffer.length){ buffer.push(l); bufIdx.push(i); continue; }            // continua descrição em andamento
    if (ultimo && minuscula){                                                   // sobra DEPOIS dos valores
      if (!ultimo._completo){
        var p = l.indexOf('.');
        if (p >= 0){ ultimo.servico += ' ' + l.slice(0, p + 1); ultimo._completo = true; }
        else { ultimo.servico += ' ' + l; }
      }
      ctx.i(i); continue;                                                       // (senão: coluna origem — ignorada)
    }
    buffer.push(l); bufIdx.push(i);                                             // começo de nova descrição
  }
  itens.forEach(function(it){ delete it._completo; });
  return itens;
}

/* ---------- Formato 6: lista de pendências — "Nº Local – Serviço Descrição R$ ____ R$ ____ R$ ____" ----------
   Seções "1. PINTURA / 2. REPAROS / 3. LIMPEZA"; a numeração dos itens recomeça em 1 a cada seção.
   O item começa no número esperado e vai até o próximo número — não importa onde os "R$ ____" caiam. */
var VT_RE_SECAO6 = /^(\d+)\.\s+([A-ZÀ-Ý][A-ZÀ-Ý ]*)$/;
var VT_RE_HEADER6 = /^(It\s+)?Local\s*\/\s*Servi[cç]o\s+Descri[cç][aã]o/i;
var VT_RE_VERBO6 = /^(.*?)\s+(Pintura|Reparo|Reposi[cç][aã]o|Recoloca[cç][aã]o|Regulariza[cç][aã]o|Instala[cç][aã]o|Realizar|Substitui[cç][aã]o|Fornecer|Providenciar|Retirar|Limpeza)\b(.*)$/;
function vtSepararLocalServico(t){
  var mm = t.match(/^(.+?)\s+[–—-]\s+(.+)$/);
  var ambiente = mm ? mm[1].trim() : 'Geral';
  var resto = mm ? mm[2].trim() : t;
  var toks = resto.split(' '), k = -1;
  for (var q = 1; q < toks.length; q++){ if (/^[A-ZÀ-Ý]/.test(toks[q])){ k = q; break; } }   // descrição começa em maiúscula
  if (k < 0){
    var mv = resto.match(VT_RE_VERBO6);
    if (mv) return {ambiente: ambiente, servico: mv[1].trim(), descricao: (mv[2] + mv[3]).trim()};
    return {ambiente: ambiente, servico: resto, descricao: ''};
  }
  return {ambiente: ambiente, servico: toks.slice(0, k).join(' '), descricao: toks.slice(k).join(' ')};
}
function vtFormato6(linhas, ctx){
  var itens = [], secao = null, viuHeader = false, esperado = 1, reg = null, lacunas = [];
  function fechar(){
    if (!reg) return;
    var t = reg.partes.join(' ').replace(/(R\$\s*_+)\s*It\b/g, '$1').replace(/R\$\s*_+/g, ' ').replace(/\s+/g, ' ').trim();
    var s = vtSepararLocalServico(t);
    itens.push({ambiente: s.ambiente, servico: s.servico, descricao: s.descricao, mo: 0, ma: 0, _n: reg.n, _secao: secao || ''});
    reg.idx.forEach(function(x){ ctx.i(x); });
    reg = null;
  }
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    if (VT_RE_HEADER6.test(l)){ viuHeader = true; ctx.u(i); continue; }
    if (/^(It|e|m|Item)$/i.test(l)){ ctx.u(i); continue; }                       // "Item" escrito na vertical
    var ms = l.match(VT_RE_SECAO6);
    if (ms){ fechar(); secao = ms[2].trim(); esperado = 1; ctx.u(i); continue; }
    if (/^Observa[cç][aã]o/i.test(l)){ fechar(); ctx.u(i); reg = null; continue; }
    var ma = l.match(/^(\d+)\s+(\S.*)$/);
    if (ma && (secao !== null || viuHeader)){
      var n = parseInt(ma[1], 10);
      if (n === esperado){ fechar(); reg = {n: n, partes: [ma[2]], idx: [i]}; esperado++; continue; }
      if (n > esperado && n <= esperado + 3 && /[–—]/.test(l)){                  // numeração pulou: aceita e avisa
        for (var g = esperado; g < n; g++) lacunas.push((secao ? secao + ' ' : '') + 'nº ' + g);
        fechar(); reg = {n: n, partes: [ma[2]], idx: [i]}; esperado = n + 1; continue;
      }
    }
    if (reg){ reg.partes.push(l); reg.idx.push(i); }
  }
  fechar();
  itens._lacunas = lacunas;
  return itens;
}


/* ---------- Formato 7: Laudo de Vistoria Final da MOV (revisado pela LAG) ----------
   O laudo tem duas partes que NÃO são pendência de reparo no mesmo sentido:
     - "ALTERAÇÃO SUJEITA A APROVAÇÃO DO PROPRIETÁRIO": o que o inquilino mudou (cor de pintura, gancho, lustre…).
       Não vira item: volta só como aviso, para o proprietário decidir.
     - "DETALHAMENTO DAS DIVERGÊNCIAS COM FOTOS": o que está diferente da vistoria inicial. SÓ isto vira item.
   Cada divergência é "Ambiente: descrição". Várias ações na mesma linha, separadas por ";", viram itens separados.
   O bloco "Geral" traz linhas soltas, sem "Ambiente:". Fotos, links e rodapé da MOV são ignorados. */
var VT_RE_ASSINATURA_MOV = /LAUDO DE VISTORIA FINAL/i;
var VT_RE_ASSINATURA_MOV2 = /DETALHAMENTO DAS DIVERG[EÊ]NCIAS/i;
var VT_RE_RUIDO_MOV = /^(INICIAL|FINAL|CONFER[EÊ]NCIA)\b|^https?:\/\/|^MOV SERVI[CÇ]OS IMOBILI|^Vistorias\s*\||^Padre Luiz\b|^Observa[cç][aã]o\s*:\s*Consulte|^LINK DE ACESSO/i;
var VT_RE_PREFIXO_MOV = /^([A-ZÀ-Ý][^:]{1,55}):\s*(.+)$/;
function vtMaiuscula(t){ return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
function vtEhLaudoMov(texto){ return VT_RE_ASSINATURA_MOV.test(texto) && VT_RE_ASSINATURA_MOV2.test(texto); }

function vtLerLaudoMov(texto){
  var linhas = vtNormalizar(texto);
  var secao = null, geral = false, reg = null;
  var regs = [], naoLidas = [], alteracoes = [], altReg = null;
  function fecharAlt(){ if (altReg){ alteracoes.push(altReg.texto.replace(/\s+/g, ' ').trim()); altReg = null; } }
  function fechar(){ if (reg){ regs.push(reg); reg = null; } }
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    if (/^ALTERA[CÇ][AÃ]O SUJEITA/i.test(l)){ fechar(); fecharAlt(); secao = 'alteracao'; continue; }
    if (VT_RE_ASSINATURA_MOV2.test(l)){ fechar(); fecharAlt(); secao = 'divergencia'; geral = false; continue; }
    if (/^CONSIDERA[CÇ][OÕ]ES FINAIS/i.test(l)){ fechar(); fecharAlt(); secao = 'fim'; continue; }
    if (VT_RE_RUIDO_MOV.test(l) || /^(INICIAL|FINAL|CONFERENCIA)+$/i.test(vtSemAcento(l).replace(/\s/g, ''))) continue;
    if (secao === 'alteracao'){
      var ma = l.match(VT_RE_PREFIXO_MOV);
      if (ma){ fecharAlt(); altReg = {texto: ma[1] + ': ' + ma[2]}; }
      else if (altReg && /^[a-zà-ÿ]/.test(l)) altReg.texto += ' ' + l;
      continue;
    }
    if (secao !== 'divergencia') continue;
    if (/^Geral$/i.test(l)){ fechar(); geral = true; continue; }
    var m = l.match(VT_RE_PREFIXO_MOV);
    if (m){ fechar(); geral = false; reg = {ambiente: m[1].trim(), texto: m[2].trim()}; continue; }
    if (reg && /^[a-zà-ÿ(]/.test(l)){ reg.texto += ' ' + l; continue; }       // linha quebrada pelo PDF
    if (geral){ fechar(); reg = {ambiente: 'Geral', texto: l}; continue; }    // linhas soltas do bloco "Geral"
    fechar();
    if (l.length > 3 && !/^\d+$/.test(l)) naoLidas.push(l);
  }
  fechar(); fecharAlt();
  var itens = [];
  regs.forEach(function(r){
    r.texto.split(/\s*;\s*/).forEach(function(parte){
      var p = parte.replace(/\s+/g, ' ').replace(/[.,;]+$/, '').trim();
      if (p) itens.push({ambiente: r.ambiente, servico: vtMaiuscula(p), descricao: '', mo: 0, ma: 0});
    });
  });
  return {itens: itens, naoLidas: naoLidas, alteracoes: alteracoes};
}


/* ---------- Formato KSI: "Termo de Vistoria de Saída" (KSI Vistoriais / Habi) ----------
   Estrutura: "N  Ambiente" -> "N.1  Reparos" -> linhas de reparo -> "N.2  Fotos".
   Dentro de "Reparos" há rótulos de superfície ("Paredes :", "Parede de trás:", "Teto :", "Piso :", "Rodapé:"…).
   A linha pode trazer o rótulo + o primeiro reparo; as linhas seguintes herdam o rótulo. Cada linha é UM reparo
   (uma linha que quebra no meio de parênteses, ou continua em minúscula, é a mesma frase).
   "Considerações" no fim: "faxina geral" / "limpeza geral" viram um item do imóvel inteiro (a consolidação junta tudo). */
var VT_RE_KSI = /Gerado por KSI Vistoriais|^\d{1,2}\.1\s+Reparos\s*$/m;
var VT_RE_RUIDO_KSI = /^\[\[(rubrica|assDig):|^Esta p[aá]gina [eé] parte integrante|^Campolim,|^Gerado por KSI|^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}(:\d{2})?$|^\d+ de \d+$|^https?:\/\//i;
var VT_RE_SUPERFICIE_KSI = /^(Paredes?(?:\s+d[aeo]s?\s+[A-Za-zÀ-ÿ]+)?|Teto|Piso|Rodap[eé]|Janelas?|Portas?|Fachada|Bancada|Arm[aá]rios?)\s*:\s*(.*)$/i;
function vtEhKsi(texto){ return VT_RE_KSI.test(texto) && /^\d{1,2}\.2\s+Fotos\s*$/m.test(texto); }
function vtLerKsi(texto){
  var linhas = vtNormalizar(texto), itens = [], naoLidas = [];
  var ambiente = null, emReparos = false, superficie = '', atual = null, faxina = false;
  function fechar(){
    if (!atual) return;
    var t = atual.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+([.;,])/g, '$1').replace(/[;.,\s]+$/, '').trim();
    if (t.length >= 3) itens.push({ambiente: ambiente, servico: (superficie ? superficie + ': ' : '') + vtMaiuscula(t), descricao: '', mo: 0, ma: 0});
    atual = null;
  }
  function abertos(t){ return (t.match(/\(/g) || []).length > (t.match(/\)/g) || []).length; }
  for (var i = 0; i < linhas.length; i++){
    var l = linhas[i];
    if (VT_RE_RUIDO_KSI.test(l)) continue;
    if (/^Considera[cç][oõ]es\s*$/i.test(l)){ fechar(); emReparos = false; ambiente = null; var resto = linhas.slice(i + 1).join(' '); if (/faxina\s+geral|limpeza\s+geral/i.test(resto)) faxina = true; break; }
    var amb = l.match(/^(\d{1,2})\s+(\S.*)$/);
    var prox = i + 1; while (linhas[prox] && VT_RE_RUIDO_KSI.test(linhas[prox])) prox++;
    if (amb && linhas[prox] && /^\d{1,2}\.1\s+Reparos\s*:?\s*$/i.test(linhas[prox])){ fechar(); ambiente = vtMaiuscula(amb[2].trim()); emReparos = false; superficie = ''; continue; }
    if (/^\d{1,2}\.1\s+Reparos\s*:?\s*$/i.test(l)){ fechar(); emReparos = true; superficie = ''; continue; }
    if (/^\d{1,2}\.2\s+Fotos\s*$/i.test(l)){ fechar(); emReparos = false; continue; }
    if (!emReparos || !ambiente) continue;
    var sf = l.match(VT_RE_SUPERFICIE_KSI) || l.match(/^(Piso|Teto|Rodap[eé])\s+()([a-zà-ÿ].*)$/i);
    if (sf){
      if (sf.length > 3 && sf[3] !== undefined) sf = [sf[0], sf[1], sf[3]];
      fechar();
      var rot = sf[1].replace(/\s+/g, ' ').trim();
      // "Parede de trás / da esquerda / da direita / da frente" só diz ONDE fica no cômodo: não é o que será feito.
      superficie = /^Parede\s+d[aeo]s?\s/i.test(rot) ? '' : vtMaiuscula(rot);
      l = sf[2].trim(); if (!l) continue;
    }
    // continuação da frase anterior: parênteses abertos, ou frase sem pontuação final seguida de minúscula
    if (atual && (abertos(atual) || (!/[.;)]\s*$/.test(atual) && /^[a-zà-ÿ]/.test(l)))){ atual += ' ' + l; continue; }
    fechar(); atual = l;
  }
  fechar();
  if (faxina) itens.push({ambiente: 'Imóvel', servico: 'Faxina geral do imóvel', descricao: 'Indicada nas considerações da vistoria.', mo: 0, ma: 0});
  return {itens: itens, naoLidas: naoLidas, faxina: faxina};
}

/* ---------- Escolha do formato + diagnóstico ---------- */
var VT_FORMATOS = [
  {nome: 'Vistoria (ambiente + itens 1.1, 1.2…)', fn: vtFormato1},
  {nome: 'Tabela 1.1 Ambiente – Componente', fn: vtFormato2},
  {nome: 'Lista numerada sequencial', fn: vtFormato3},
  {nome: 'Itens com MO/MA/Total', fn: vtFormato4},
  {nome: 'Tabela Serviço/MO/Material/Total', fn: vtFormato5},
  {nome: 'Lista de pendências (Local/Serviço)', fn: vtFormato6}
];

function vtNaoLidas(linhas, usadas, primeiro, ultimo){
  var i, lista = [];
  for (i = 0; i < linhas.length; i++){
    if (usadas[i]) continue;
    var l = linhas[i];
    if (vtSoMaiusculas(l) || VT_RE_META.test(l) || VT_RE_PAGINA.test(l)) continue;
    var tk = vtTokens(l.replace(/R\$\s*[\d._,]+/g, ' '));
    var ancora = (/^\d+([.,]\d+)?[.,]?\s+\S/.test(l) && tk.length >= 1) || ((l.match(/R\$/g) || []).length >= 2);
    var dentro = i > primeiro && i < ultimo;
    if ((dentro && tk.length >= 3) || ancora) lista.push(l);
  }
  return lista;
}

function vtLacunasNumeracao(itens){
  var grupos = {}, out = [];
  itens.forEach(function(it){ if (it._n){ var k = it._secao || ''; (grupos[k] = grupos[k] || []).push(it._n); } });
  Object.keys(grupos).forEach(function(k){
    var nums = grupos[k], max = Math.max.apply(null, nums), set = {};
    nums.forEach(function(n){ set[n] = 1; });
    if (max > 1000) return;
    for (var n = 1; n <= max; n++){ if (!set[n]) out.push((k ? k + ' ' : '') + 'nº ' + n); }
  });
  return out;
}

/* Anotações de "vídeo teste" (ex.: "Observação: vídeo teste torneira pia cozinha e sifão") são o registro de que o vistoriador
   testou algo — não são serviço de reparo e viravam linha de orçamento sem preço. Só saem se a descrição COMEÇA com "vídeo teste"
   e não pede nenhum reparo; "vídeo teste ... fazer reparo necessário" continua sendo item. */
var VT_RE_VIDEO_TESTE = /^\s*v[ií]deo\s+teste\b/i;
var VT_RE_PEDE_REPARO = /(fazer|trocar|troca\b|substitu|repar|pintur|limp|faxin|retirar|conserto|consertar|desentup|necess[aá]rio|manuten[cç][aã]o|instalar|colocar|ajustar|verificar)/i;
function vtEhAnotacaoDeTeste(it){
  var d = it.descricao || '';
  return VT_RE_VIDEO_TESTE.test(d) && !VT_RE_PEDE_REPARO.test(d);
}

function parseVistoriaTexto(texto){
  if (vtEhKsi(texto)){
    var ksi = vtLerKsi(texto);
    if (ksi.itens.length){
      var rKsi = ksi.itens;
      rKsi.diagnostico = {formato: 'Termo de Vistoria de Saída (KSI)', naoLidas: ksi.naoLidas, lacunas: [], avisos: ksi.faxina ? ['Faxina geral do imóvel incluída (consta nas considerações da vistoria).'] : [], descartados: []};
      return rKsi;
    }
  }
  if (vtEhLaudoMov(texto)){
    var mov = vtLerLaudoMov(texto);
    var resultado = mov.itens;
    var av = [];
    if (mov.naoLidas.length) av.push(mov.naoLidas.length + ' linha(s) do PDF não viraram item — conferir.');
    if (mov.alteracoes.length) av.push(mov.alteracoes.length + ' alteração(ões) feita(s) pelo inquilino, sujeita(s) à aprovação do proprietário, NÃO foram importadas.');
    resultado.diagnostico = {formato: 'Laudo de vistoria final MOV/LAG (divergências)', naoLidas: mov.naoLidas, lacunas: [], avisos: av, descartados: [], alteracoes: mov.alteracoes};
    return resultado;
  }
  var linhas = vtNormalizar(texto);
  var melhor = null;
  VT_FORMATOS.forEach(function(f, idx){
    var ctx = {usadas: {}, min: 1e9, max: -1,
      u: function(i){ this.usadas[i] = true; },                                           // cabeçalho/rodapé/ruído reconhecido
      i: function(i){ this.usadas[i] = true; if (i < this.min) this.min = i; if (i > this.max) this.max = i; }};  // linha de item
    var itens;
    try { itens = f.fn(linhas, ctx); } catch (e) { itens = []; }
    if (!itens.length) return;
    var naoLidas = vtNaoLidas(linhas, ctx.usadas, ctx.min, ctx.max);
    if (!melhor || naoLidas.length < melhor.naoLidas.length || (naoLidas.length === melhor.naoLidas.length && itens.length > melhor.itens.length)){
      melhor = {itens: itens, naoLidas: naoLidas, formato: f.nome, idx: idx};
    }
  });
  if (!melhor){
    var vazio = [];
    vazio.diagnostico = {formato: null, naoLidas: [], lacunas: [], avisos: ['Não reconheci itens neste PDF.']};
    return vazio;
  }
  var itens = melhor.itens;
  var lacunas = [];
  (itens._lacunas || []).concat(vtLacunasNumeracao(itens)).forEach(function(x){ if (lacunas.indexOf(x) < 0) lacunas.push(x); });
  var avisos = [];
  if (melhor.naoLidas.length) avisos.push(melhor.naoLidas.length + ' linha(s) do PDF não viraram item — conferir.');
  if (lacunas.length) avisos.push('A numeração do PDF pula: ' + lacunas.slice(0, 12).join(', ') + '.');
  itens.forEach(function(it){ delete it._n; delete it._secao; });
  delete itens._lacunas;
  var descartados = [];
  var servicos = itens.filter(function(it){
    if (vtEhAnotacaoDeTeste(it)){ descartados.push({ambiente: it.ambiente, texto: it.descricao}); return false; }
    return true;
  });
  servicos.diagnostico = {formato: melhor.formato, naoLidas: melhor.naoLidas, lacunas: lacunas, avisos: avisos, descartados: descartados};
  return servicos;
}

/* Itens "A CONFERIR": o que sobrou do PDF vira item visível, para nada ser esquecido. */
function itensParaConferir(itens){
  var d = itens && itens.diagnostico;
  if (!d || !d.naoLidas) return [];
  return d.naoLidas.map(function(l){ return {ambiente: '⚠ A CONFERIR', servico: l.length > 220 ? l.slice(0, 220) + '…' : l, descricao: '', mo: 0, ma: 0}; });
}

function resumoLeituraVistoria(itens){
  var d = itens && itens.diagnostico;
  if (!itens.length && d && d.descartados && d.descartados.length) return 'O PDF só trazia ' + d.descartados.length + ' anotação(ões) de "vídeo teste" (não são serviço de reparo) — adicione os itens manualmente.';
  if (!itens.length) return 'Não reconheci itens automaticamente neste PDF — adicione manualmente.';
  var s = itens.length + ' item(ns) lido(s) do PDF';
  if (d && d.formato) s += ' (formato: ' + d.formato + ')';
  s += '.';
  if (d && d.naoLidas && d.naoLidas.length){
    s += '\n⚠ ' + d.naoLidas.length + ' linha(s) não viraram item e foram adicionadas em "A CONFERIR":';
    d.naoLidas.slice(0, 6).forEach(function(l){ s += '\n • ' + (l.length > 110 ? l.slice(0, 110) + '…' : l); });
    if (d.naoLidas.length > 6) s += '\n • …e mais ' + (d.naoLidas.length - 6);
  }
  if (d && d.porAcao){
    var partes = [];
    Object.keys(d.porAcao).forEach(function(k){ partes.push(d.porAcao[k] + ' ' + k); });
    if (partes.length) s += '\nClassificação: ' + partes.join(', ') + '.';
  }
  if (d && d.alteracoes && d.alteracoes.length) s += '\nℹ ' + d.alteracoes.length + ' alteração(ões) do inquilino sujeita(s) à aprovação do proprietário não foram importadas (pintura de outra cor, ganchos, etc.).';
  if (d && d.descartados && d.descartados.length) s += '\nℹ ' + d.descartados.length + ' anotação(ões) de "vídeo teste" foram ignoradas: não são serviço de reparo.';
  if (d && d.lacunas && d.lacunas.length) s += '\n⚠ A numeração do PDF pula: ' + d.lacunas.slice(0, 12).join(', ') + ' — confira se falta algum item.';
  return s;
}

function extrairEnderecoVistoria(texto){
  var linhas = (texto || '').split(/\r?\n/).map(function(l){ return l.trim(); }).filter(Boolean);
  for (var i = 0; i < linhas.length; i++){
    var m = linhas[i].match(/^Im[oó]vel\s*:\s*(.+)$/i);
    if (m){
      var valor = m[1].trim();
      if (valor.indexOf('|') >= 0){
        var partes = valor.split('|').map(function(p){ return p.trim(); }).filter(Boolean);
        return partes[partes.length - 1];
      }
      return valor.replace(/^[A-Z]{2}\d{3,}\s+/, '');
    }
    var m2 = linhas[i].match(/^Endere[cç]o\s*:\s*(.+)$/i);
    if (m2) return m2[1].trim();
    // Termo KSI: "Imóvel Rua X, 123, Bloco D, apartamento" + próxima linha "132, Parque ..., Sorocaba, SP."
    var m3 = linhas[i].match(/^Im[oó]vel\s+((?:Rua|Avenida|Av\.|Alameda|Estrada|Travessa|Rodovia)\b.+)$/i);
    if (m3){
      var end = m3[1].trim();
      if (linhas[i + 1] && /^\d+\s*,/.test(linhas[i + 1]) && !/^(Área|Area)\b/i.test(linhas[i + 1])) end += ' ' + linhas[i + 1].trim();
      return end.replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
    }
  }
  return '';
}

function ehLaudoMov(texto){ return vtEhLaudoMov(texto); }

export { ehLaudoMov, parseVistoriaTexto, extrairEnderecoVistoria, itensParaConferir, resumoLeituraVistoria };
