/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.tsx', './components/**/*.tsx', './lib/**/*.ts'],
  theme: {
    extend: {
      colors: {
        background: '#141415',
        raised: '#1f1f21',
        border: 'rgb(237 237 237 / 0.09)',
        primary: '#ededed',
        secondary: '#a1a1a6',
        accent: '#e5a93d', // o dourado das moedas: só na chance e no dia da morte
      },
    },
  },
  plugins: [],
};
