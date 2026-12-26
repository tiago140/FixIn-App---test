'use client';

import { useEffect, useState } from 'react';
import { Sun, Moon, SunMoon } from 'lucide-react';

const CHAVE = 'fixin-tema';
const ORDEM = ['claro', 'escuro', 'auto'];
const INFO = {
  claro: { Icone: Sun, rotulo: 'Tema: claro' },
  escuro: { Icone: Moon, rotulo: 'Tema: escuro' },
  auto: { Icone: SunMoon, rotulo: 'Tema: automático (segue o aparelho)' },
};

// Aplica o tema no <html>. "auto" segue a preferência do aparelho.
export function aplicarTema(escolha) {
  const escuro = escolha === 'escuro' || (escolha === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (escuro) document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
}

// Botão da barra superior: alterna claro → escuro → automático. A escolha fica guardada neste navegador.
export default function AlternarTema() {
  const [tema, setTema] = useState('claro');

  useEffect(() => {
    let salvo = 'claro';
    try { salvo = localStorage.getItem(CHAVE) || 'claro'; } catch {}
    if (!ORDEM.includes(salvo)) salvo = 'claro';
    setTema(salvo);
  }, []);

  // No automático, acompanha a mudança do aparelho (ex.: escurece ao anoitecer).
  useEffect(() => {
    if (tema !== 'auto') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const aoMudar = () => aplicarTema('auto');
    mq.addEventListener('change', aoMudar);
    return () => mq.removeEventListener('change', aoMudar);
  }, [tema]);

  const trocar = () => {
    const proximo = ORDEM[(ORDEM.indexOf(tema) + 1) % ORDEM.length];
    setTema(proximo);
    try { localStorage.setItem(CHAVE, proximo); } catch {}
    aplicarTema(proximo);
  };

  const { Icone, rotulo } = INFO[tema];
  return (
    <button type="button" onClick={trocar} className="btn btn-secundario !px-2.5 !py-2" title={`${rotulo} — clique para trocar`} aria-label={rotulo}>
      <Icone size={18} />
    </button>
  );
}
