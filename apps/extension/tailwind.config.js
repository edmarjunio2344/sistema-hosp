/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'media',
  content: ['./popup.html', './sidepanel.html', './alert.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Paleta oficial extraída da logo Hospital de Olhos do Norte de Minas
        indigo: {
          50: '#eef9ff',
          100: '#d8f1ff',
          200: '#b5e5fa',
          300: '#7fd2f6',
          400: '#3eb8ee',
          500: '#0ea0e0',
          600: '#0088cc',
          700: '#006da6',
          800: '#005a8d',
          900: '#064a73',
          950: '#042f4b',
        },
      },
    },
  },
  plugins: [],
};
