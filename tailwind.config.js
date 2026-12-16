/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#120A09',
        lacquer: '#7A0F14',
        crimson: '#B3141C',
        gold: '#D4A64A',
        paper: '#F6EBD6',
      },
      fontFamily: {
        display: ['"Yeseva One"', 'Georgia', 'serif'],
        body: ['"Nunito Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
