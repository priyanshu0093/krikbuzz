import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  actionTo?: string;
  badge?: ReactNode;
}

export function SectionHeader({
  title,
  actionLabel,
  actionTo,
  badge,
}: SectionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 mb-3.5">
      <div className="flex items-center gap-2 min-w-0">
        <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-text-primary truncate">
          {title}
        </h2>
        {badge}
      </div>

      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="inline-flex items-center gap-0.5 text-xs font-medium text-accent-cyan hover:text-accent-cyanLight shrink-0"
        >
          <span>{actionLabel}</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
