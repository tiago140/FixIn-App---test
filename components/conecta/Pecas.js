'use client';
// Peças pequenas usadas em toda a central.
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const iniciais = (n) => n.replace(/[^\p{L} ]/gu, '').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export function Avatar({ nome, foto, pequeno }) {
  const classe = `cx-av${pequeno ? ' cx-av-p' : ''}`;
  return foto ? <img className={classe} src={foto} alt="" /> : <span className={classe} aria-hidden="true">{iniciais(nome)}</span>;
}

/** Janela nativa do navegador: Esc fecha, o foco fica dentro e volta para quem abriu. */
export function Modal({ titulo, aoFechar, children, rodape }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className="cx-modal" aria-label={titulo} onCancel={(e) => { e.preventDefault(); aoFechar(); }}>
      <div className="cx-entre"><h2>{titulo}</h2><button type="button" className="btn btn-secundario cx-ic" aria-label="Fechar" onClick={aoFechar}><X size={18} /></button></div>
      <div className="cx-pilha">{children}</div>
      {rodape && <div className="cx-rodape">{rodape}</div>}
    </dialog>
  );
}

export function useMidia(consulta) {
  const [bate, setBate] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(consulta), f = () => setBate(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return bate;
}

/** Lê ao abrir e quando a chave muda; resposta velha não passa por cima da nova. */
export function useLeitura(fn, chave) {
  const [r, setR] = useState({ lendo: true });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    setR({ lendo: true });
    fn().then((dados) => { if (vivo) setR({ dados }); }, (e) => { if (vivo) setR({ erro: e.message }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, vez]);
  return { ...r, reler: useCallback(() => setVez((v) => v + 1), []) };
}
