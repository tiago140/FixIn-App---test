import test from 'node:test';
import assert from 'node:assert/strict';
import { acaoPrestador, paraFazer } from '../lib/etapasObra.js';

test('início do prestador: só o que depende dele, atrasado primeiro', () => {
  const o = (id, status, prazo_em = null, temNota = false) => ({ id, status, prazo_em, temNota });
  const l = paraFazer([o('fixin', 'orcada'), o('nota', 'aprovada'), o('pronta', 'paga', null, true), o('obra', 'em_execucao', '2099-01-02'), o('obraAntes', 'em_execucao', '2099-01-01'), o('nova', 'enviada'), o('atrasada', 'em_execucao', '2020-01-01'), o('refazer', 'reprovada')]);
  assert.deepEqual(l.map((x) => x.id), ['atrasada', 'refazer', 'nova', 'obraAntes', 'obra', 'nota']);
  assert.deepEqual(acaoPrestador('em_execucao'), ['Enviar fotos', '#fotos']);
  assert.equal(acaoPrestador('conclusao_pendente'), null);
});

test('conta Asaas: confere os dados antes de enviar', async () => {
  const { montarConta } = await import('../lib/contaAsaas.js');
  const p = { nome: 'João', email: 'j@x.com', telefone: '+55 (15) 99999-0000', tipo_pessoa: 'pf', cpf: '111.444.777-35' };
  const f = { nascimento: '1990-05-01', cep: '18000-000', rua: 'Rua A', numero: '10', bairro: 'Centro', renda: '4.000,00' };
  const hoje = new Date('2027-01-01T12:00:00Z');
  const { corpo } = montarConta(p, f, hoje);
  assert.deepEqual([corpo.cpfCnpj, corpo.mobilePhone, corpo.incomeValue, corpo.birthDate, corpo.companyType], ['11144477735', '15999990000', 4000, '1990-05-01', undefined]);
  for (const x of [{ nascimento: '2015-01-01' }, { nascimento: '1990-02-31' }, { nascimento: '' }, { cep: '180' }, { rua: ' ' }, { renda: '0' }]) assert.ok(montarConta(p, { ...f, ...x }, hoje).erro, JSON.stringify(x));
  for (const x of [{ cpf: '' }, { email: '' }, { telefone: '3232-0000' }]) assert.ok(montarConta({ ...p, ...x }, f, hoje).erro, JSON.stringify(x));
  const pj = montarConta({ ...p, tipo_pessoa: 'pj', cnpj: '66.625.514/0001-40' }, { ...f, empresa: 'MEI' }, hoje).corpo;
  assert.deepEqual([pj.companyType, pj.birthDate], ['MEI', undefined]);
});
