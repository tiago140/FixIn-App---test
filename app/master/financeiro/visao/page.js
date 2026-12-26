import { redirect } from 'next/navigation';

// A visão por orçamento agora é a própria tela do Financeiro; o endereço continua valendo para links antigos.
export default function VisaoPage({ searchParams }) {
  redirect(`/master/financeiro?f=${encodeURIComponent(searchParams?.f || 'todos')}`);
}
