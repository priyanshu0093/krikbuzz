import type { ReactNode } from 'react';

export type BadgeVariant = 'live' | 'upcoming' | 'completed' | 'cyan' | 'green' | 'neutral' | 'demo';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  live: 'bg-accent-cricket/20 text-accent-cricketHover border-accent-cricket/35',
  upcoming: 'bg-bg-surface text-accent-cyan border-accent-cyan/30',
  completed: 'bg-bg-surface text-text-secondary border-border-subtle',
  cyan: 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30',
  green: 'bg-accent-cricket/15 text-accent-cricketHover border-accent-cricket/30',
  neutral: 'bg-bg-surface text-text-secondary border-border-subtle',
  demo: 'bg-bg-surface text-text-muted border-border-subtle',
};

export function Badge({ variant = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide rounded-pill border ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {variant === 'live' && (
        <span className="h-1.5 w-1.5 rounded-full bg-accent-cricket animate-pulse" aria-hidden="true" />
      )}
      {children}
    </span>
  );
}
