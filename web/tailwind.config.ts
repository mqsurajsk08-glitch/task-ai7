import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef2f7',
          100: '#d5e0ec',
          700: '#162844',
          800: '#0f1f38',
          900: '#0a1628',
          950: '#060e1a',
        },
        brand: {
          blue: '#2563eb',
          green: '#16a34a',
          orange: '#ea580c',
          red: '#dc2626',
        },
      },
    },
  },
  plugins: [],
};

export default config;
