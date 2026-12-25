import { Link } from 'react-router-dom';
import type { MatchCardData } from '@/types/cricket';
import { TeamLogo } from './TeamLogo';

interface MatchCardProps {
  match: MatchCardData;
  featured?: boolean;
  compact?: boolean;
}

export function MatchCard({ match, featured = false, compact = false }: MatchCardProps) {
  if (featured) {
    return (
      <Link to={`/matches/${match.id}`} className="block group pt-3 focus-visible:outline-none">
        <div className="relative rounded-[24px] kb-glass-card border border-border-subtle px-5 py-6 sm:px-7 sm:py-7 shadow-sm transition-all duration-200 hover:border-accent-cyan/50">
          {/* Notched Live Pill */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2">
            {match.status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-bg-elevated border border-accent-cricket/40 px-3.5 py-1 text-[11px] font-semibold text-accent-cricketHover shadow-md backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-cricket animate-pulse" />
                Live
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-bg-elevated border border-border-strong px-3.5 py-1 text-[11px] font-semibold text-text-secondary shadow-md backdrop-blur-md">
                {match.status}
              </span>
            )}
          </div>

          {/* Centered Team A - VS - Team B */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6 pt-1">
            <div className="flex flex-col items-center text-center gap-2 min-w-0">
              <TeamLogo shortName={match.teamA.shortName} name={match.teamA.name} size="lg" />
              <div className="min-w-0">
                <p className="font-display font-semibold text-sm sm:text-base text-text-primary truncate">
                  {match.teamA.name}
                </p>
                <p className="font-mono tabular-nums text-xs sm:text-sm text-text-secondary mt-0.5">
                  {match.teamA.overs && (
                    <span className="text-text-muted mr-1">({match.teamA.overs})</span>
                  )}
                  <span className="font-bold text-text-primary">{match.teamA.score ?? '—'}</span>
                </p>
              </div>
            </div>

            <span className="h-10 w-10 rounded-full kb-pill border border-border-subtle backdrop-blur-md flex items-center justify-center text-xs font-semibold text-text-secondary shrink-0">
              VS
            </span>

            <div className="flex flex-col items-center text-center gap-2 min-w-0">
              <TeamLogo shortName={match.teamB.shortName} name={match.teamB.name} size="lg" />
              <div className="min-w-0">
                <p className="font-display font-semibold text-sm sm:text-base text-text-primary truncate">
                  {match.teamB.name}
                </p>
                <p className="font-mono tabular-nums text-xs sm:text-sm text-text-secondary mt-0.5">
                  {match.teamB.overs && (
                    <span className="text-text-muted mr-1">({match.teamB.overs})</span>
                  )}
                  <span className="font-bold text-text-primary">{match.teamB.score ?? '—'}</span>
                </p>
              </div>
            </div>
          </div>

          {match.situation && (
            <p className="mt-4 pt-3 border-t border-border-subtle text-center text-xs font-medium text-accent-cyan truncate">
              {match.situation}
            </p>
          )}
        </div>
      </Link>
    );
  }

  if (compact) {
    return (
      <Link to={`/matches/${match.id}`} className="block group focus-visible:outline-none h-full">
        <div className="rounded-[18px] kb-compact-card border border-border-subtle backdrop-blur-md p-3.5 h-full flex flex-col justify-between gap-3 transition-colors hover:border-accent-cyan/50">
          <p className="text-[11px] font-medium text-text-secondary truncate">{match.tournament}</p>

          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col items-center gap-1 min-w-0">
              <TeamLogo shortName={match.teamA.shortName} name={match.teamA.name} size="sm" />
              <span className="text-xs font-semibold text-text-primary">
                {match.teamA.shortName}
              </span>
            </div>

            <span className="h-6 w-6 rounded-full kb-pill border border-border-subtle flex items-center justify-center text-[10px] font-semibold text-text-secondary shrink-0">
              VS
            </span>

            <div className="flex flex-col items-center gap-1 min-w-0">
              <TeamLogo shortName={match.teamB.shortName} name={match.teamB.name} size="sm" />
              <span className="text-xs font-semibold text-text-primary">
                {match.teamB.shortName}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle text-[11px]">
            <span className="text-text-secondary truncate">{match.startTime ?? 'T20I'}</span>
            {match.status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1 font-semibold text-accent-cricketHover shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-cricket" />
                Live
              </span>
            ) : (
              <span className="font-medium text-accent-cyan shrink-0">Soon</span>
            )}
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link to={`/matches/${match.id}`} className="block group focus-visible:outline-none">
      <div className="rounded-[20px] kb-glass-card border border-border-subtle backdrop-blur-md p-4 h-full flex flex-col justify-between gap-3 transition-all hover:border-accent-cyan/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-text-secondary truncate">
            {match.tournament}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {match.status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-cricket/15 border border-accent-cricket/30 px-2.5 py-0.5 text-[10px] font-semibold text-accent-cricketHover">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-cricket animate-pulse" />
                Live
              </span>
            ) : match.status === 'SCHEDULED' ? (
              <span className="rounded-full bg-accent-cyan/15 px-2.5 py-0.5 text-[10px] font-semibold text-accent-cyan">
                Schedule
              </span>
            ) : (
              <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Result
              </span>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {[match.teamA, match.teamB].map((team) => (
            <div key={team.name} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamLogo shortName={team.shortName} name={team.name} size="sm" />
                <span className="font-display font-semibold text-sm text-text-primary truncate group-hover:text-accent-cyan transition-colors">
                  {team.name}
                </span>
              </div>
              <div className="font-mono tabular-nums text-xs sm:text-sm font-bold text-text-primary shrink-0">
                {team.score ?? '—'}
                {team.overs && (
                  <span className="ml-1 text-[11px] font-normal text-text-secondary">
                    ({team.overs})
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2.5 border-t border-border-subtle flex items-center justify-between gap-2 text-[11px] text-text-secondary">
          <span className="truncate">{match.situation || match.venue}</span>
          <span className="text-accent-cyan font-semibold shrink-0">Open →</span>
        </div>
      </div>
    </Link>
  );
}
