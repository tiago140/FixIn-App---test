// Aviso em vermelho que só libera a ação quando a pessoa digita o número do orçamento.
export const numeroConfere = (digitado, numero) => digitado.trim().toUpperCase() === String(numero).toUpperCase();

export default function ConfirmarNumero({ numero, valor, onChange, children }) {
  return (
    <div className="bg-erro/10 border border-erro text-erro text-xs rounded px-3 py-2">
      {children} Para confirmar, digite o número <b>{numero}</b> abaixo.
      <input
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={numero}
        aria-label="Digite o número do orçamento para confirmar"
        className="mt-2 block w-full max-w-xs border border-erro/50 rounded px-2 py-1.5 bg-white text-marinho text-sm"
      />
    </div>
  );
}
