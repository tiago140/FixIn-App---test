// Registra erros que antes eram engolidos. Aparece nos logs da Vercel como [erro:contexto].
export function logErro(contexto, erro, extra) {
  try {
    console.error(`[erro:${contexto}]`, erro?.message || erro, extra ? JSON.stringify(extra) : '');
  } catch (_) {
    /* o log nunca pode quebrar o fluxo */
  }
}
