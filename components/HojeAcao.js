import { Grupo, Linha, Vazio } from '@/components/Lista';

// "O que pede ação hoje": só aparece o que tem número, cada item leva direto à lista certa.
export default function HojeAcao({ itens }) {
  const ativos = (itens || []).filter((i) => i.n > 0);
  if (!ativos.length) return <Vazio>Tudo em dia. Nada esperando por você.</Vazio>;
  return (
    <Grupo titulo="Para resolver hoje" qtd={ativos.reduce((a, i) => a + i.n, 0)}>
      {ativos.map((i) => <Linha key={i.rotulo} href={i.href} titulo={i.rotulo[0].toUpperCase() + i.rotulo.slice(1)} valor={<span className={i.tom === 'erro' ? 'text-erro' : ''}>{i.n}</span>} />)}
    </Grupo>
  );
}
