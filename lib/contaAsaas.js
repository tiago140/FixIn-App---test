import { soDigitos } from './cnpj.js';
import { lerValor } from './valor.js';

// Abrir conta Asaas pelo app do prestador. Liga com ASAAS_CONTA_PRESTADOR=ativo, depois de testar no sandbox.
export const contaPrestadorAtiva = () => process.env.ASAAS_CONTA_PRESTADOR === 'ativo';
export const TIPOS_EMPRESA = { MEI: 'MEI', INDIVIDUAL: 'Empresário individual', LIMITED: 'Limitada (LTDA)' };

// Confere o cadastro e o formulário e monta o pedido para o Asaas: { corpo } ou { erro }.
export function montarConta(p, f, hoje = new Date()) {
  const t = (v) => String(v ?? '').trim().slice(0, 120);
  const pj = p.tipo_pessoa === 'pj', doc = soDigitos(pj ? p.cnpj : p.cpf), cep = soDigitos(f.cep), renda = lerValor(f.renda);
  let cel = soDigitos(p.telefone);
  if (cel.length > 11 && cel.startsWith('55')) cel = cel.slice(2);
  if (doc.length !== (pj ? 14 : 11)) return { erro: `Preencha o ${pj ? 'CNPJ' : 'CPF'} no seu Cadastro antes de abrir a conta.` };
  if (!t(p.email)) return { erro: 'Preencha o e-mail no seu Cadastro: o Asaas envia por ele o link da senha.' };
  if (cel.length !== 11) return { erro: 'Preencha o celular com DDD no seu Cadastro.' };
  if (pj && !TIPOS_EMPRESA[f.empresa]) return { erro: 'Escolha o tipo da empresa.' };
  if (!pj) {
    const maior = new Date(hoje); maior.setFullYear(maior.getFullYear() - 18);
    const d = new Date(`${f.nascimento}T12:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f.nascimento || d > maior || d.getUTCFullYear() < 1900) return { erro: 'Confira a data de nascimento. É preciso ter 18 anos ou mais.' };
  }
  if (cep.length !== 8) return { erro: 'Digite o CEP com 8 números.' };
  if (!t(f.rua) || !t(f.numero) || !t(f.bairro)) return { erro: 'Preencha rua, número e bairro.' };
  if (!(renda > 0)) return { erro: 'Digite quanto você ganha por mês, por exemplo 4.000,00.' };
  return { corpo: { name: t(pj ? p.razao_social || p.nome : p.nome), email: t(p.email), cpfCnpj: doc, mobilePhone: cel, incomeValue: renda, address: t(f.rua), addressNumber: t(f.numero), complement: t(f.complemento) || undefined, province: t(f.bairro), postalCode: cep, ...(pj ? { companyType: f.empresa } : { birthDate: f.nascimento }) } };
}
