// Sons da central: feitos na hora pelo navegador (sem arquivo). Desligar vale para este computador.
import { EU } from './regras.js';

/** [frequência, começo em segundos, volume] */
const NOTAS = {
  mensagem: [[783.99, 0, .5], [1174.66, .1, .6]],
  urgente: [[1046.5, 0, .7], [783.99, .15, .7], [1046.5, .3, .7], [783.99, .45, .7]],
  enviada: [[587.33, 0, .22], [880, .06, .28]],
  resolvida: [[523.25, 0, .4], [659.25, .09, .4], [783.99, .18, .4], [1046.5, .27, .5]],
};
const CHAVE = 'conecta-som';
let ctx = null;
export const somLigado = () => { try { return localStorage.getItem(CHAVE) !== '0'; } catch (e) { return true; } };
export const guardarSom = (sim) => { try { localStorage.setItem(CHAVE, sim ? '1' : '0'); } catch (e) { /* sem armazenamento: vale até fechar */ } };
/** O navegador só deixa tocar depois do primeiro clique ou tecla na página. */
export function liberarSom() {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* sem áudio neste aparelho */ }
}
export function tocar(som) {
  if (!somLigado() || ctx?.state !== 'running') return;
  for (const [f, t, v] of NOTAS[som]) {
    // a segunda voz, uma oitava acima e bem baixa, dá o timbre de sino
    for (const [mult, peso] of [[1, 1], [2, .25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), i = ctx.currentTime + t;
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(.0001, i);
      g.gain.exponentialRampToValueAtTime(v * peso * .5, i + .012);
      g.gain.exponentialRampToValueAtTime(.0001, i + .45);
      o.connect(g).connect(ctx.destination);
      o.start(i); o.stop(i + .5);
    }
  }
}

/** Compara duas leituras: chegou mensagem de cliente que é minha ou de ninguém? A primeira leitura nunca toca. */
export function novidade(antes, conversas) {
  const marcas = new Map(conversas.map((c) => [c.id, c.msgs.reduce((n, m) => (m.de === 'cliente' && m.em > n ? m.em : n), 0)]));
  if (!antes) return { marcas, som: null };
  const novas = conversas.filter((c) => !c.resolvida && !c.fora && (!c.dono || c.dono === EU) && marcas.get(c.id) > (antes.get(c.id) ?? 0));
  return { marcas, som: novas.some((c) => c.urgente) ? 'urgente' : novas.length ? 'mensagem' : null };
}
