import type { Config } from 'tailwindcss';

// Dinar Pay palette taken from the logo: royal blue (#2B4C9B) on a soft warm off-white.
// `white`, `zinc` and `gray` are re-mapped for a light theme: text-white = ink (deep navy), zinc-100 = dark text, etc.
// Use `snow` for true white (text on blue / on coloured chips).
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F0EEEC',
        surface: '#FFFFFF',
        hover: '#F6F5F3',
        pill: '#E8E6E3',
        line: 'rgba(15,27,61,0.10)',
        white: '#0F1B3D',
        snow: '#FFFFFF',
        brand: { DEFAULT: '#2B4C9B', hover: '#223D7D', soft: '#3B66D6', ink: '#FFFFFF' },
        blurple: '#5865F2',
        discord: '#0E7490',
        crimson: '#E11D48',
        emerald: '#047857',
        zinc: { 50: '#09090b', 100: '#18181b', 200: '#27272a', 300: '#3f3f46', 400: '#52525b', 500: '#6b6f7b', 600: '#a1a1aa', 700: '#d4d4d8', 800: '#e4e4e7', 900: '#f4f4f5', 950: '#fafafa' },
        gray: { 50: '#111827', 100: '#1f2937', 200: '#1f2937', 300: '#374151', 400: '#4b5563', 500: '#6b7280', 600: '#9ca3af', 700: '#d1d5db', 800: '#e5e7eb', 900: '#f3f4f6' },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        display: ['var(--font-jakarta)', 'var(--font-inter)', 'sans-serif'],
        logo: ['var(--font-montserrat)', 'var(--font-inter)', 'sans-serif'],
      },
      backgroundImage: { promo: 'linear-gradient(135deg,#2B4C9B,#3B66D6)' },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pop: { '0%': { transform: 'scale(.96)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
      },
      animation: { shimmer: 'shimmer 1.6s infinite', pop: 'pop .18s ease-out' },
    },
  },
  plugins: [],
};
export default config;
