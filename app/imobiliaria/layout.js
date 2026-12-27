import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/getProfile';
import PopupNovidades from '@/components/PopupNovidades';

// Só a imobiliária com login ativo; prestador e equipe voltam para a área deles. A imobiliária recebe pop-up de obra iniciada e finalizada.
export default async function ImobiliariaLayout({ children }) {
  const { profile } = await getProfile();
  if (!profile) redirect('/login');
  if (profile.role === 'prestador') redirect('/prestador/dashboard');
  return (
    <>
      {children}
      {profile.role !== 'master' && profile.cliente_id ? <PopupNovidades endpoint="/api/imobiliaria/novidades" chave="fixin_vistos_imob" /> : null}
    </>
  );
}
