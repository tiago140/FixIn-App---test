import { logErro } from '@/lib/logErro';
import { NextResponse } from 'next/server';
import { semNul } from '@/lib/semNul';
import { getProfile } from '@/lib/getProfile';
import { ErroIA, LIMITE_ITENS, normalizarItemEntrada, semPreco } from '@/lib/iaOrcamento';
import { precificarItens } from '@/lib/precificarItens';

export const runtime = 'nodejs';
export const maxDuration = 300; // até 150 itens numa chamada só: a IA pode levar mais de 1 minuto

// "Gerar valores com IA": preenche MO e MA dos itens que já estão na tela. Só devolve sugestões
// (id, mo, ma, origem) — quem decide é o dono, que revisa e salva. Nunca grava nada no banco.
export async function POST(req) {
  const { user, profile, supabase } = await getProfile();
  if (!user || profile?.role !== 'master') return NextResponse.json({ error: 'sem permissão' }, { status: 403 });

  let corpo = {};
  try { corpo = semNul(await req.json()); } catch (e) { logErro('api/orcamentos/valores-ia', e); }
  const entrada = Array.isArray(corpo.itens) ? corpo.itens : [];
  if (entrada.length === 0) return NextResponse.json({ error: 'Não há itens no orçamento para precificar.' }, { status: 400 });
  if (entrada.length > LIMITE_ITENS) return NextResponse.json({ error: `São itens demais para uma vez só (máximo ${LIMITE_ITENS}).` }, { status: 400 });

  const itens = entrada.map(normalizarItemEntrada);
  const soSemPreco = corpo.apenas_sem_preco !== false;
  const alvos = soSemPreco ? itens.filter(semPreco) : itens;
  if (alvos.length === 0) return NextResponse.json({ valores: [], preenchidos: 0, ignorados: 0, total_alvos: 0, aviso: 'Todos os itens já têm preço. Desmarque "só os sem preço" para a IA refazer todos.' });

  // SEGURO FIANÇA: pintura de parede/porta/teto e planejado danificado têm preço de tabela (sem IA);
  // os demais itens saem da base/IA com +20%.
  const seguro = corpo.seguro_fianca === true;

  try {
    const p = await precificarItens(supabase, { itens, alvos, soSemPreco, seguro, instrucao: corpo.instrucao, endereco: corpo.endereco });
    const todos = p.todos;
    return NextResponse.json({
      valores: todos, intervencao: p.intervencao, regras: p.regras, preenchidos: todos.length, total_alvos: alvos.length, origens: p.origens, ...p.extra,
      seguro_fianca: p.seguro_info,
    });
  } catch (e) {
    if (e instanceof ErroIA) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: 'Não foi possível gerar os valores agora.' }, { status: 500 });
  }
}
