/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        marinho: '#182F50',
        'marinho-escuro': '#0F1F36',
        verde: '#1B6B45',
        'verde-escuro': '#14532F',
        'verde-claro': '#E6F4EC',
        papel: 'var(--papel)',
        linha: 'var(--linha)',
        'linha-forte': '#7B8AA0',
        ink: '#0F172A',
        alerta: '#8A5A00',
        sucesso: '#17704A',
        erro: '#B42318',
        info: '#1D5FA8',
        accent: '#182F50',
      },
      boxShadow: {
        sm: '0 1px 2px rgba(15,23,42,.06)',
        DEFAULT: '0 1px 2px rgba(15,23,42,.06), 0 1px 3px rgba(15,23,42,.08)',
        md: '0 2px 4px rgba(15,23,42,.06), 0 4px 12px rgba(15,23,42,.08)',
        lg: '0 8px 24px rgba(15,23,42,.12)',
      },
      borderRadius: { xl: '0.75rem' },
      fontFamily: {
        slab: ['"Poppins"', 'sans-serif'],
        sans: ['"Poppins"', '-apple-system', 'sans-serif'],
        mono: ['"Poppins"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
