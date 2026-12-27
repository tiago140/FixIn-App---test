import test from 'node:test';
import assert from 'node:assert/strict';
import { abaDe, emOrdem, esperaMin, impedimento, somarPor, textoEspera, problemasConfig } from '../lib/conecta/regras.js';
import { novidade } from '../lib/conecta/som.js';

const H = 3_600_000, T = 1_800_000_000_000;
const c = (m = {}) => ({ id: 'a', cliente: 'Ana', papel: 'Número novo', telefone: '', setor: 'Orçamentos', dono: 'Você', resolvida: false, naoLidas: 0, consentimento: null, msgs: [{ id: '1', de: 'cliente', texto: 'oi', em: T }], ...m });

test('conecta: cada conversa cai em uma aba só', () => {
  const abas = [[{}, 'minhas'], [{ dono: null }, 'semdono'], [{ dono: 'Bia' }, 'equipe'], [{ papel: 'Prestador' }, 'prestador'], [{ setor: 'Comercial' }, 'comercial'], [{ fora: true }, 'fora'], [{ resolvida: true, papel: 'Prestador' }, 'resolvidas']];
  for (const [m, aba] of abas) assert.equal(abaDe(c(m)), aba);
});
test('conecta: texto livre só até 24 horas depois da última mensagem do cliente', () => {
  assert.equal(impedimento(c(), T + 24 * H - 1), null);
  assert.match(impedimento(c(), T + 24 * H), /24 horas/);
  assert.match(impedimento(c({ dono: null }), T), /Assuma/);
  assert.match(impedimento(c(), T, true), /autorizou/);
});
test('conecta: espera para com a resposta da equipe, não com a automática nem com a que falhou', () => {
  const m = (x) => c({ msgs: [...c().msgs, { id: '2', de: 'equipe', em: T + 60_000, ...x }] });
  assert.equal(esperaMin(m({}), T + H), null);
  assert.equal(esperaMin(m({ auto: true }), T + H), 60);
  assert.equal(esperaMin(m({ estado: 'falhou' }), T + H), 60);
  assert.deepEqual([0, 59, 60, 90, 1440].map(textoEspera), ['agora', '59 min', '1 h', '1 h 30 min', '1 d']);
});
test('conecta: urgente vem antes de quem espera há mais tempo', () => {
  const l = emOrdem([c({ id: 'velha', msgs: [{ id: '1', de: 'cliente', texto: '', em: T - 5 * H }] }), c({ id: 'urgente', urgente: true })], T + 1);
  assert.deepEqual(l.map((x) => x.id), ['urgente', 'velha']);
});
test('conecta: som só para conversa minha ou sem dono, e nunca na primeira leitura', () => {
  const { marcas, som } = novidade(null, [c()]);
  assert.equal(som, null);
  const nova = (m) => novidade(marcas, [c({ msgs: [...c().msgs, { id: '2', de: 'cliente', em: T + 1 }], ...m })]).som;
  assert.deepEqual([nova({}), nova({ dono: null, urgente: true }), nova({ dono: 'Bia' })], ['mensagem', 'urgente', null]);
});
test('conecta: média de resposta pesa o número de conversas; horário invertido não salva', () => {
  assert.deepEqual(somarPor([{ setor: 'Obras', conversas: 1, respostaMin: 10 }, { setor: 'Obras', conversas: 3, respostaMin: 2 }], 'setor'), [{ nome: 'Obras', conversas: 4, respostaMin: 4 }]);
  assert.equal(problemasConfig({ semana: [{ abre: '18:00', fecha: '08:00' }], alertaMin: 30, devolverHoras: null, avisoFora: 'x', assinar: false, meuNome: '' }).length, 1);
});
