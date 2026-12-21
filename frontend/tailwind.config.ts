import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        stadium: {
          bg: '#080D18',
          surface: '#111827',
          elevated: '#172033',
          border: '#1E293B',
          volt: '#B9F227',
          sky: '#38BDF8',
          live: '#EF4444',
          text: '#F8FAFC',
          muted: '#94A3B8'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
      },
      boxShadow: {
        volt: '0 0 24px -6px rgba(185, 242, 39, 0.35)',
        card: '0 10px 30px -12px rgba(0, 0, 0, 0.65)'
      },
      keyframes: {
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.85)' }
        }
      },
      animation: {
        'pulse-dot': 'pulseDot 1.6s ease-in-out infinite'
      }
    }
  },
  plugins: []
};

export default config;
