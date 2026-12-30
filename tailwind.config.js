/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.tsx', './components/**/*.tsx', './lib/**/*.ts'],
  theme: {
    extend: {
      colors: {
        background: '#1a1c24',
        surface: '#1e2028',
        'surface-hover': '#252832',
        border: '#2d303b',
        primary: '#ffffff',
        secondary: '#9ca3af',
      },
    },
  },
  plugins: [],
};
