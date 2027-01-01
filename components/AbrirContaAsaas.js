'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TIPOS_EMPRESA } from '@/lib/contaAsaas';

const ent = 'block w-full border border-linha-forte rounded-lg px-3 py-2.5 bg-white text-base text-marinho mt-1';

export default function AbrirContaAsaas({ pj }) {
  const router = useRouter();
  const [f, setF] = useState({ nascimento: '', empresa: 'MEI', cep: '', rua: '', numero: '', complemento: '', bairro: '', renda: '' });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const campo = (c, rotulo, resto = {}) => <label className="block text-xs text-marinho/75">{rotulo}<input value={f[c]} onChange={(e) => setF((x) => ({ ...x, [c]: e.target.value }))} required className={ent} {...resto} /></label>;
  async function abrir(e) {
    e.preventDefault();
    setOcupado(true); setErro('');
    try {
      const r = await fetch('/api/prestador/conta-asaas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      if (r.ok) router.refresh(); else setErro((await r.json().catch(() => ({}))).error || 'Não foi possível abrir a conta.');
    } catch { setErro('Sem conexão. Tente de novo.'); }
    setOcupado(false);
  }
  return (
    <form onSubmit={abrir} className="rounded-xl border border-linha bg-white p-4 space-y-3">
      {pj ? <label className="block text-xs text-marinho/75">Tipo da empresa<select value={f.empresa} onChange={(e) => setF((x) => ({ ...x, empresa: e.target.value }))} className={ent}>{Object.entries(TIPOS_EMPRESA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        : campo('nascimento', 'Data de nascimento', { type: 'date', autoComplete: 'bday' })}
      <div className="grid grid-cols-2 gap-3">{campo('cep', 'CEP', { inputMode: 'numeric', autoComplete: 'postal-code' })}{campo('numero', 'Número')}</div>
      {campo('rua', 'Rua', { autoComplete: 'address-line1' })}
      <div className="grid grid-cols-2 gap-3">{campo('bairro', 'Bairro')}{campo('complemento', 'Complemento (opcional)', { required: false })}</div>
      {campo('renda', pj ? 'Faturamento por mês, em média (R$)' : 'Quanto você ganha por mês, em média (R$)', { inputMode: 'decimal', placeholder: '4.000,00' })}
      <p className="text-xs text-marinho/75">Ao tocar no botão, a FixIn envia estes dados e os do seu cadastro ao Asaas para abrir a conta. Só você terá a senha.</p>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      <button disabled={ocupado} className="btn btn-primario !flex justify-center w-full !py-3.5 !text-base disabled:opacity-50">{ocupado ? 'Abrindo…' : 'Abrir minha conta'}</button>
    </form>
  );
}
