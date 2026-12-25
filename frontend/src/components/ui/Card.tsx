import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}

export function Card({ children, className = '', interactive = false }: CardProps) {
  return (
    <div
      className={`rounded-card bg-bg-surface border border-border-subtle shadow-card ${
        interactive
          ? 'transition-all duration-200 hover:border-border-strong hover:bg-bg-hover hover:-translate-y-0.5'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}
