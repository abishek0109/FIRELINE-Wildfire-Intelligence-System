/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        pine: {
          950: '#0C211B',
          900: '#102B24',
          800: '#16382F',
          700: '#1D493C',
          600: '#1F6B4E',
          500: '#2A8562',
          300: '#7FB29F',
          200: '#B6CFC6',
        },
        ivory: {
          bg: '#F6F8F6',
          surface: '#FFFFFF',
          subtle: '#F1F4F1',
          border: '#E4E9E5',
          'border-strong': '#CFD7D2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(16, 43, 36, 0.04)',
        pop: '0 10px 30px -5px rgba(16, 43, 36, 0.14), 0 4px 10px -4px rgba(16, 43, 36, 0.08)',
      },
    },
  },
  plugins: [],
}
