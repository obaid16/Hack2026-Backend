/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/app/**/*.{js,jsx}',
    './src/components/**/*.{js,jsx}',
    './src/context/**/*.{js,jsx}',
    './src/lib/**/*.{js,jsx}'
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#082B4C',
          deep: '#061D35',
          secondary: '#102B50'
        },
        tealbrand: {
          DEFAULT: '#08B6A5',
          dark: '#078F85',
          light: '#DDF7F2'
        },
        surface: {
          canvas: '#F5F8FA',
          card: '#FFFFFF',
          border: '#E5EDF2'
        },
        ink: {
          primary: '#172B43',
          secondary: '#4A5568'
        },
        brand: {
          50: '#DDF7F2',
          100: '#BCEEE6',
          200: '#8CE2D6',
          400: '#2AD0BE',
          500: '#08B6A5',
          600: '#08B6A5',
          700: '#078F85',
          800: '#102B50',
          900: '#082B4C',
          950: '#061D35'
        }
      },
      fontFamily: {
        sans: ['var(--font-dm-sans)', 'var(--font-inter)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(8, 43, 76, 0.05), 0 1px 2px -1px rgba(8, 43, 76, 0.04)',
        elevated: '0 8px 24px -4px rgba(8, 43, 76, 0.08), 0 2px 6px -2px rgba(8, 43, 76, 0.04)'
      }
    }
  },
  plugins: []
};
