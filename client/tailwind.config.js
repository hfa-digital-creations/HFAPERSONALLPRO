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
        // rgb(var(...) / <alpha-value>) — not a plain var(...) — is
        // required for Tailwind's opacity modifiers (bg-accent/15,
        // border-accent/30, used all over this app) to keep working once
        // the color is runtime-changeable instead of a literal hex.
        accent: {
          DEFAULT: 'rgb(var(--color-accent-rgb) / <alpha-value>)',
          hover: 'rgb(var(--color-accent-hover-rgb) / <alpha-value>)',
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
