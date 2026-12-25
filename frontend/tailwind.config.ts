import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: 'var(--kb-bg-primary)',
          elevated: 'var(--kb-bg-elevated)',
          surface: 'var(--kb-bg-surface)',
          hover: 'var(--kb-bg-hover)',
          light: 'var(--kb-surface-light)',
        },
        border: {
          subtle: 'var(--kb-border-subtle)',
          strong: 'var(--kb-border-strong)',
        },
        text: {
          primary: 'var(--kb-text-primary)',
          secondary: 'var(--kb-text-secondary)',
          muted: 'var(--kb-text-muted)',
        },
        accent: {
          cyan: 'var(--kb-accent-cyan)',
          cyanLight: 'var(--kb-accent-cyan-light)',
          cricket: 'var(--kb-accent-cricket)',
          cricketHover: 'var(--kb-accent-cricket-hover)',
          gold: 'var(--kb-accent-gold)',
          live: 'var(--kb-accent-live)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        card: '1.125rem',
        pill: '9999px',
      },
      boxShadow: {
        card: 'var(--kb-card-shadow)',
        elevated: '0 16px 36px -12px rgba(0, 0, 0, 0.6)',
      },
      screens: {
        xs: '360px',
      },
    },
  },
  plugins: [],
} satisfies Config;
