import CadastroImobiliariaForm from '@/components/imobiliarias/CadastroImobiliariaForm';

export const metadata = { title: 'Cadastro de imobiliária · FixIn Reformas', robots: { index: false } };

export default function Page() {
  return (
    <main className="min-h-screen bg-papel py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <img src="/logo-fixin.png" alt="FixIn Reformas" className="h-14 mb-5" />
        <h1 className="text-2xl font-bold text-marinho">Cadastro de imobiliária parceira</h1>
        <p className="text-sm text-marinho/75 mt-1 mb-6">Preencha os dados da imobiliária. A equipe da FixIn confere e envia o acesso ao sistema por e-mail.</p>
        <CadastroImobiliariaForm />
      </div>
    </main>
  );
}
