'use client';
import { useState } from 'react';
import { Printer } from 'lucide-react';
import { imprimirPdf } from '@/lib/imprimirPdf';

// Imprime a ordem com os valores do prestador. O PDF sai do que está salvo; por isso espera salvar.
export default function ImprimirOS({ osId, endereco, salvarAntes = false }) {
  const [ocupado, setOcupado] = useState(false);
  async function imprimir() { setOcupado(true); await imprimirPdf(`/api/ordens/${osId}/pdf`, endereco); setOcupado(false); }
  return (
    <button type="button" onClick={imprimir} disabled={ocupado || salvarAntes} title={salvarAntes ? 'Salve os valores antes de imprimir' : undefined} className="btn btn-secundario disabled:opacity-50">
      <Printer size={16} aria-hidden="true" /> {ocupado ? 'Preparando…' : 'Imprimir ordem de serviço'}
    </button>
  );
}
