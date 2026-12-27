// Ligação da tela com o servidor da central (função "conecta"). Sem o endereço configurado, a central não aparece no menu.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { EU } from './regras.js';

export const NOME_APP = 'FixIn Conecta';
export const URL_CONECTA = process.env.NEXT_PUBLIC_CONECTA_URL || '';
const PAGINA = '/master/atendimento', ICONE = '/icons/foto-192.png';

export async function chamar(acao, dados = {}) {
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new Error('Entre de novo no sistema.');
  let r;
  try {
    r = await fetch(URL_CONECTA, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify({ ...dados, acao }), signal: AbortSignal.timeout(30_000) });
  } catch (e) { throw new Error('Sem conexão com a central. Confira a internet.'); }
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(b?.erro ?? 'A central não respondeu. Tente de novo.');
  return b;
}

/** Lê a central a cada 4 segundos (15 com a janela escondida). shortcut: pergunta de tempos em tempos; trocar por aviso na hora se passar de ~20 pessoas. */
export function useConecta() {
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState(null);
  const marca = useRef(''), vez = useRef(0), dados = useRef({ marca: '', valor: {} });
  const ler = useCallback(async (tudo = false) => {
    if (tudo) marca.current = '';
    const minha = ++vez.current;
    try {
      const e = await chamar('estado', { marca: marca.current, marcaDados: dados.current.marca });
      if (minha !== vez.current) return; // resposta velha não passa por cima da nova
      setErro(null);
      if (e.igual) return;
      // configurações (com as fotos) só viajam quando mudam
      if (e.dados) dados.current = { marca: e.marcaDados, valor: e.dados };
      marca.current = e.marca;
      setEstado({ ...e, dados: dados.current.valor });
    } catch (x) { if (minha === vez.current) setErro(x.message); }
  }, []);
  useEffect(() => {
    let t, vivo = true;
    const volta = async () => { await ler(); if (vivo) t = setTimeout(volta, document.hidden ? 15_000 : 4_000); };
    const voltou = () => { if (!document.hidden) ler(); };
    volta();
    document.addEventListener('visibilitychange', voltou);
    return () => { vivo = false; clearTimeout(t); document.removeEventListener('visibilitychange', voltou); };
  }, [ler]);
  return { estado, erro, ler };
}

/** Configuração do servidor no formato da tela. A foto de quem está usando fica em "Você". */
export function paraConfig(e) {
  const { fotos = {}, ...d } = e.dados, { [e.eu.nome]: minha, ...outras } = fotos;
  return {
    semana: [null, ...Array.from({ length: 5 }, () => ({ abre: '08:00', fecha: '18:00' })), null], feriados: [], alertaMin: 30, devolverHoras: null, assinar: true, passos: [],
    avisoFora: 'Olá! Recebemos a sua mensagem. Nosso atendimento está fechado agora e responderemos no próximo horário de atendimento.',
    ...d, equipe: e.equipe, modelos: e.modelos, meuNome: e.eu.assina, fotos: { ...outras, ...(minha ? { [EU]: minha } : {}) },
  };
}
export function deConfig(c, eu) {
  const { equipe, modelos: _m, meuNome, fotos: { [EU]: minha, ...outras }, ...d } = c;
  return { equipe, assina: meuNome, dados: { ...d, fotos: { ...outras, ...(minha ? { [eu]: minha } : {}) } } };
}
export const lerArquivo = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('Não consegui ler o arquivo.')); r.readAsDataURL(f); });
export async function abrirAnexo(id) {
  const j = window.open('', '_blank'); // abre já no clique: depois da espera o navegador bloqueia
  try { const { link } = await chamar('anexo', { id }); if (j) { j.opener = null; j.location.href = link; } } catch (e) { j?.close(); throw e; }
}

// ---------- aplicativo no computador ----------
let pedido = null; // o navegador oferece a instalação uma vez só
const mudou = new Set();
const avisarMudou = () => mudou.forEach((f) => f());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { if (!location.pathname.startsWith(PAGINA)) return; e.preventDefault(); pedido = e; avisarMudou(); });
  window.addEventListener('appinstalled', () => { pedido = null; avisarMudou(); });
}
export function useInstalar() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); mudou.add(f); return () => { mudou.delete(f); }; }, []);
  useEffect(() => { navigator.serviceWorker?.register('/sw-conecta.js', { scope: PAGINA }).catch(() => { /* sem aviso, mas a central funciona */ }); }, []);
  return pedido ? async () => { const p = pedido; pedido = null; await p.prompt(); avisarMudou(); } : null;
}
export async function ligarAvisos(chave) {
  if (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted') throw new Error('O navegador não deixou avisar. Libere os avisos nas permissões do site.');
  if (!chave) return;
  const sw = await navigator.serviceWorker.ready;
  const bytes = Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
  const a = (await sw.pushManager.getSubscription() ?? await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })).toJSON();
  await chamar('aparelho', { endpoint: a.endpoint, p256dh: a.keys?.p256dh, auth: a.keys?.auth });
}
/** Número no ícone e no título; com a janela escondida, também o aviso no canto da tela (sem nome nem texto do cliente). */
export function useSinal(n) {
  const antes = useRef(null);
  useEffect(() => {
    document.title = n ? `(${n}) ${NOME_APP}` : NOME_APP;
    (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {});
    if (antes.current !== null && n > antes.current && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      navigator.serviceWorker?.getRegistration(PAGINA).then((r) => r?.showNotification(NOME_APP, { body: n === 1 ? '1 mensagem nova' : `${n} mensagens novas`, tag: 'conecta', icon: ICONE, silent: true }));
    }
    antes.current = n;
  }, [n]);
}
