import { carregarBase, promptPrecos, chamarClaudeDetalhado, extrairJson, aplicarPrecos, semPreco } from '@/lib/iaOrcamento';
import { separarPrecosSeguroFianca, elevarDemais, AUMENTO_DEMAIS_SEGURO_FIANCA } from '@/lib/precoSeguroFianca';
import { aplicarRegrasPreco } from '@/lib/regrasPreco';

// Precifica itens (base + IA + regras do dono). Usado pela tela "Gerar valores com IA" e pela entrada automática da Renova.
export async function precificarItens(supabase, { itens, alvos, soSemPreco = true, seguro = false, instrucao = '', endereco = '' }) {
  const { fixos, demais } = seguro ? separarPrecosSeguroFianca(alvos) : { fixos: [], demais: alvos };
  let valores = [];
  let extra = {};
  let aplicadas = { valores: [], intervencao: [], regras: {} };
  if (demais.length > 0) {
    const base = await carregarBase(supabase);
    const jaPrecificados = itens.filter((i) => !semPreco(i)).slice(0, 60).map((i) => ({ ambiente: i.ambiente, servico: i.servico, mo: i.mo, ma: i.ma }));
    const prompt = promptPrecos({ base, alvos: demais, jaPrecificados: soSemPreco ? jaPrecificados : [], instrucao: String(instrucao || '').slice(0, 600), endereco: String(endereco || '').slice(0, 200) });
    const { texto, cortada } = await chamarClaudeDetalhado({ prompt, maxTokens: 16000, timeoutMs: 270000 });
    const resposta = extrairJson(texto, { tolerante: true });
    const r = aplicarPrecos(demais, resposta);
    valores = seguro ? elevarDemais(r.valores) : r.valores;
    extra = { ignorados: r.ignorados, sem_resposta: r.sem_resposta, aviso_cortada: cortada ? 'A resposta da IA veio incompleta: rode de novo para os itens restantes (deixe marcado "só os sem preço").' : undefined };
  }
  aplicadas = aplicarRegrasPreco(alvos, valores);
  valores = aplicadas.valores;
  const origens = { catalogo: 0, historico: 0, estimativa: 0, regra: fixos.length };
  for (const v of valores) origens[v.origem_base || v.origem] = (origens[v.origem_base || v.origem] || 0) + 1;
  return { fixos, valores, todos: [...fixos, ...valores], intervencao: aplicadas.intervencao, regras: aplicadas.regras, origens, extra, seguro_info: seguro ? { tabela: fixos.length, elevados: valores.length, aumento_percentual: Math.round(AUMENTO_DEMAIS_SEGURO_FIANCA * 100) } : undefined };
}
