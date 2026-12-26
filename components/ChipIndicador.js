import AlvoRolagem from '@/components/AlvoRolagem';

const TONS = { info: '#1D5FA8', alerta: '#8A5A00', erro: '#B42318', ok: '#17704A' };
const TONS_ESCURO = { info: '#60A5FA', alerta: '#FBBF24', erro: '#FB7185', ok: '#34D399' };

// Indicador rápido do cabeçalho, ex.: "2 aguardando você". Não aparece quando n = 0.
export default function ChipIndicador({ n, texto, tom = 'info', alvo, escuro = false }) {
  if (!n) return null;
  const cor = (escuro ? TONS_ESCURO : TONS)[tom] || TONS.info;
  const chip = (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-full px-3 py-1 border" style={{ color: cor, borderColor: `${cor}55`, background: `${cor}1A` }}>
      <span className="font-bold">{n}</span> {texto}
    </span>
  );
  return alvo ? <AlvoRolagem alvo={alvo} n={n} dica={false} rotulo={`Ver ${texto} na lista abaixo`} className="inline-block rounded-full">{chip}</AlvoRolagem> : chip;
}
