/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        campus: {
          dark: '#0B132B',
          navy: '#1C2541',
          slate: '#3A506B',
          cyan: '#5BC0BE',
          light: '#6FFFE9',
          card: '#161F38',
          cardHover: '#1E294B',
          border: '#2E3D66',
        }
      }
    },
  },
  plugins: [],
}
