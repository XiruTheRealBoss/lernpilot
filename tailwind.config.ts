import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        fundo: '#F4F7FC',
        primaria: '#071A44', // azul-marinho da marca, para botões e seleções
        secundaria: '#8FB3FF',
        urgente: '#BF3A30', // vermelho contido, só atrasado/hoje
        atencao: '#B07A14',
        ok: '#2F7D5B',
        texto: '#04102B',
        'texto-suave': '#5B6B88',
        card: '#FFFFFF',
        borda: '#DFE6F2',
      },
      fontFamily: {
        display: ['"Schibsted Grotesk"', '"Public Sans"', 'sans-serif'],
        sans: ['"Public Sans"', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        card: '0 0 0 1px #DFE6F2',
      },
      borderRadius: {
        card: '12px',
      },
    },
  },
  plugins: [],
} satisfies Config;
