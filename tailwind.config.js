/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        app: {
          bg: '#0D1117',
          card: '#161B27',
          hover: '#1A1F2E',
          border: '#222A3D',
          accent: '#3772FF',
          green: '#00C087',
          red: '#FF4B55',
          text: '#FFFFFF',
          muted: '#8A9BB0',
          blue: '#5B8FFF',
          purple: '#7B61FF',
        },
      },
      fontFamily: {
        sans: ['Lato', 'Inter', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      animation: {
        'pulse-green': 'pulseGreen 1s ease-in-out',
        'pulse-red': 'pulseRed 1s ease-in-out',
      },
      keyframes: {
        pulseGreen: {
          '0%, 100%': { color: '#FFFFFF' },
          '50%': { color: '#00C087' },
        },
        pulseRed: {
          '0%, 100%': { color: '#FFFFFF' },
          '50%': { color: '#FF4B55' },
        },
      },
    },
  },
  plugins: [],
}
