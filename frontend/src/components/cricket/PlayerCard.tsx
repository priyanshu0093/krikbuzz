import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { PlayerCardData } from '@/types/cricket';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';

interface PlayerCardProps {
  player: PlayerCardData;
  statLabel?: string;
}

export function PlayerCard({ player, statLabel }: PlayerCardProps) {
  return (
    <Link to={`/players/${player.id}`} className="block group focus-visible:outline-none h-full">
      <Card interactive className="p-4 sm:p-5 h-full flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar src={player.imageUrl} name={player.name} size="lg" />
          <div className="min-w-0 space-y-0.5">
            <h3 className="font-display font-bold text-base text-text-primary truncate group-hover:text-accent-cyan transition-colors">
              {player.name}
            </h3>
            <p className="text-xs text-text-secondary truncate">
              {player.country} · {player.role}
            </p>
            {(statLabel || player.battingStyle) && (
              <p className="text-[11px] text-text-muted truncate">
                {statLabel ?? player.battingStyle}
              </p>
            )}
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-cyan shrink-0">
          <span className="hidden sm:inline">Profile</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </Card>
    </Link>
  );
}
