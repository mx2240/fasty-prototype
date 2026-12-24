/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--brand-primary-rgb) / <alpha-value>)',
          dark: 'rgb(var(--brand-primary-dark-rgb) / <alpha-value>)',
          soft: 'rgb(var(--brand-primary-soft-rgb) / <alpha-value>)',
          accent: 'rgb(var(--brand-accent-rgb) / <alpha-value>)',
          on: 'rgb(var(--brand-on-primary-rgb) / <alpha-value>)'
        },
        surface: {
          DEFAULT: 'rgb(var(--brand-bg-rgb) / <alpha-value>)',
          card: 'rgb(var(--brand-surface-rgb) / <alpha-value>)',
          alt: 'rgb(var(--brand-surface-alt-rgb) / <alpha-value>)',
          border: 'rgb(var(--brand-border-rgb) / <alpha-value>)'
        },
        ink: {
          DEFAULT: 'rgb(var(--brand-text-rgb) / <alpha-value>)',
          muted: 'rgb(var(--brand-muted-rgb) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif']
      },
      boxShadow: {
        card: '0 10px 30px -12px rgb(var(--brand-primary-rgb) / 0.16)',
        soft: '0 4px 20px -8px rgb(31 41 55 / 0.12)'
      }
    }
  },
  plugins: []
};
