/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        sf: {
          bg: 'var(--sf-bg)',
          surface: 'var(--sf-surface)',
          elevated: 'var(--sf-elevated)',
          accent: 'var(--sf-accent)',
          'accent-soft': 'var(--sf-accent-soft)',
          text: 'var(--sf-text)',
          muted: 'var(--sf-muted)',
          border: 'var(--sf-border)',
          success: '#22C55E',
          error: '#EF4444',
          warning: '#F59E0B',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
