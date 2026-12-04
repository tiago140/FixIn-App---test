import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVistoriaTexto, extrairEnderecoVistoria } from '../lib/parseVistoria.js';

const RUIDO = `[[rubrica:1:rubrica]] [[rubrica:2:rubrica]]
Esta página é parte integrante do auto de vistoria do imóvel localizado na Rua X, 1.
Campolim, 18048-130, Sorocaba, SP.
Gerado por KSI Vistoriais
02/12/2026 07:59:48
3 de 9`;
const TEXTO = `TERMO DE VISTORIA DE SAÍDA
2.1 - VISTORIA DE SAÍDA
Imóvel Rua Augusto Lippel, 1812, Bloco D, apartamento
132, Parque Campolim, 18048-130, Sorocaba, SP
Área Informada 115,48 m²
Ambientes
1     Hall de Entrada
1.1   Reparos
Paredes : pintar ( está com manchas de sujeira).
Parede de trás: pintar porta e batente (está com marcas de uso)
Rodapé : reparar (está com um ponto solto).
1.2   Fotos
2     Cozinha
2.1   Reparos
Parede da direita: limpar geladeira
Reparar ou trocar micro-ondas Brastemp não está sem funcionar e sujo (não liga, não
acende).
instalar o manual da maquina de lavar
Teto : realizar a pintura;
Piso limpar.
2.2   Fotos
${RUIDO}
3     Dormitório 02 Suíte
${RUIDO}
3.1   Reparos
Reparar maçaneta está solta
3.2   Fotos
Considerações
Após execução dos reparos, realizar faxina geral do imóvel.
`;

test('KSI: lê ambientes, reparos, frases quebradas e ignora cabeçalho de página', () => {
  const r = parseVistoriaTexto(TEXTO);
  assert.equal(r.diagnostico.formato, 'Termo de Vistoria de Saída (KSI)');
  const por = (a) => r.filter((i) => i.ambiente === a).map((i) => i.servico);
  assert.deepEqual(por('Hall de Entrada'), ['Paredes: Pintar (está com manchas de sujeira)', 'Pintar porta e batente (está com marcas de uso)', 'Rodapé: Reparar (está com um ponto solto)']);
  const coz = por('Cozinha');
  assert.ok(coz.includes('Limpar geladeira'));
  assert.ok(coz.some((s) => /^Reparar ou trocar micro-ondas.*\(não liga, não acende\)$/.test(s)));
  assert.ok(coz.includes('Instalar o manual da maquina de lavar'));
  assert.ok(coz.includes('Teto: Realizar a pintura'));
  assert.ok(coz.includes('Piso: Limpar'));
  assert.deepEqual(por('Dormitório 02 Suíte'), ['Reparar maçaneta está solta']);
  assert.ok(r.every((i) => !/rubrica|KSI|Campolim/.test(i.servico)));
});

test('KSI: faxina geral das considerações vira item do imóvel e endereço sai completo', () => {
  const r = parseVistoriaTexto(TEXTO);
  assert.ok(r.some((i) => i.ambiente === 'Imóvel' && /Faxina geral/.test(i.servico)));
  assert.equal(extrairEnderecoVistoria(TEXTO), 'Rua Augusto Lippel, 1812, Bloco D, apartamento 132, Parque Campolim, 18048-130, Sorocaba, SP');
});
