'use client';

import { Children, useState } from 'react';

// Mostra as primeiras linhas e guarda as outras escondidas, já na página.
export default function ListaOrcamentos({ children, limite = 5 }) {
  const itens = Children.toArray(children);
  const [aberto, setAberto] = useState(false);
  const resto = itens.length - limite;
  return (
    <>
      {itens.slice(0, limite)}
      {resto > 0 && <li className={aberto ? '' : 'hidden'}><ul>{itens.slice(limite)}</ul></li>}
      {resto > 0 && (
        <li className="pt-2.5">
          <button type="button" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}
            className="text-xs font-semibold text-marinho/75 hover:text-marinho">
            {aberto ? 'Mostrar menos' : `Mostrar os outros ${resto}`}
          </button>
        </li>
      )}
    </>
  );
}
