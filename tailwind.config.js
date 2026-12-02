/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#F4F3FF',
          100: '#EAE8FF',
          200: '#D4D1FF',
          500: '#605BFF',
          600: '#605BFF',
          700: '#4B45E5',
        },
        canvas: '#F7F7FB',
        ink: '#030229',
        muted: '#6E7191',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card:   '0 4px 24px rgba(3, 2, 41, 0.04)',
        cardHov:'0 10px 30px rgba(96, 91, 255, 0.08)',
        nav:    '0 6px 20px rgba(96, 91, 255, 0.25)',
      },
      borderRadius: {
        xl2: '1rem',
        xl3: '1.25rem',
      }
    },
  },
  plugins: [],
}
