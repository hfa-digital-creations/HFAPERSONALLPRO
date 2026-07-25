/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--color-background)',
        surface: {
          DEFAULT: 'var(--color-surface-default)',
          raised: 'var(--color-surface-raised)',
          border: 'var(--color-surface-border)',
        },
        accent: {
          DEFAULT: '#f97316',
          hover: '#ea580c',
        },
        slate: {
          100: 'var(--color-text-slate-100)',
          200: 'var(--color-text-slate-200)',
          300: 'var(--color-text-slate-300)',
          400: 'var(--color-text-slate-400)',
          500: 'var(--color-text-slate-500)',
          600: 'var(--color-text-slate-600)',
        },
      },
    },
  },
  plugins: [],
};
