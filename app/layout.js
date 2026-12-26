import './globals.css';

export const metadata = {
  title: 'FixIn Reformas — Orçamentos',
  description: 'Sistema interno de orçamentos da FixIn Reformas',
};

// Aplica o tema guardado antes da primeira pintura, para a tela não piscar clara.
const SCRIPT_TEMA = "try{var t=localStorage.getItem('fixin-tema');if(t==='escuro'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.setAttribute('data-theme','dark')}catch(e){}";

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} /></head>
      <body className="font-sans min-h-screen">{children}</body>
    </html>
  );
}
