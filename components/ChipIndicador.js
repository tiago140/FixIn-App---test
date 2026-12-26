import AlvoRolagem from '@/components/AlvoRolagem';

// Indicador rápido do cabeçalho, ex.: "2 aguardando você". Clica e leva à lista. Não aparece quando n = 0.
export default function ChipIndicador({ n, texto, tom, alvo }) {
  if (!n) return null;
  return (
    <AlvoRolagem alvo={alvo} n={n} dica={false} rotulo={`Ver ${texto} na lista abaixo`} className="inline-block">
      <span className={`text-sm underline underline-offset-4 decoration-linha-forte ${tom === 'erro' ? 'text-erro' : 'text-marinho'}`}><b className="font-semibold tabular-nums">{n}</b> {texto}</span>
    </AlvoRolagem>
  );
}
