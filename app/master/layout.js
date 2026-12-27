import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';

// Só a equipe FixIn com login ativo. Prestador e imobiliária voltam para a área deles.
// Cada página confere de novo: o navegador pode pedir só a página, sem passar por aqui.
export default async function MasterLayout({ children }) {
  const { profile } = await getProfile();
  if (!profile) redirect('/login');
  if (profile.role === 'prestador') redirect('/prestador/dashboard');
  if (profile.role !== 'master') redirect('/imobiliaria/dashboard');
  return children;
}
