import { ArrowRight, Award, Flame, Newspaper, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BackendInningsScoreboardDto } from '@/services/matchApi';
import type { MatchCardData } from '@/types/cricket';

interface MatchdayInsightsSectionProps {
  liveMatchesCount: number;
  upcomingMatchesCount: number;
  activeMatch: MatchCardData;
  activeInnings?: BackendInningsScoreboardDto;
}

/**
 * Informative homepage section surfacing top batters/bowlers and matchday quick stats.
 */
export function MatchdayInsightsSection({
  liveMatchesCount,
  upcomingMatchesCount,
  activeMatch,
  activeInnings,
}: MatchdayInsightsSectionProps) {
  const topBatters = activeInnings?.batters
    ? [...activeInnings.batters].sort((a, b) => b.runs - a.runs).slice(0, 3)
    : [];
  const topBowlers = activeInnings?.bowlers
    ? [...activeInnings.bowlers]
        .sort((a, b) => b.wickets - a.wickets || a.economyRate - b.economyRate)
        .slice(0, 2)
    : [];

  return (
    <section aria-label="Matchday pulse and top performers" className="grid gap-4 lg:grid-cols-2">
      {/* Left: Matchday Pulse & Quick Navigation */}
      <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-accent-cricket" aria-hidden="true" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-text-primary">
              Matchday Pulse
            </h2>
          </div>
          <span className="rounded-full bg-accent-cricket/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-cricketHover">
            Real-Time
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl kb-pill border border-border-subtle p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Live Now</p>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-accent-cricket mt-0.5">
              {liveMatchesCount}
            </p>
          </div>
          <div className="rounded-xl kb-pill border border-border-subtle p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Upcoming</p>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-text-primary mt-0.5">
              {upcomingMatchesCount}
            </p>
          </div>
          <div className="rounded-xl kb-pill border border-border-subtle p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Run Rate</p>
            <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-accent-cyan mt-0.5">
              {activeInnings ? activeInnings.runRate.toFixed(2) : '—'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Link
            to="/news"
            className="flex items-center justify-between rounded-xl kb-pill border border-border-subtle px-3.5 py-2.5 text-xs font-medium text-text-primary hover:border-accent-cyan transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Newspaper className="h-3.5 w-3.5 text-accent-cyan" aria-hidden="true" />
              Cricket News
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
          </Link>
          <Link
            to="/rankings"
            className="flex items-center justify-between rounded-xl kb-pill border border-border-subtle px-3.5 py-2.5 text-xs font-medium text-text-primary hover:border-accent-cyan transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-accent-cricket" aria-hidden="true" />
              Leaderboard
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Right: Spotlight Match Top Performers */}
      <div className="rounded-2xl kb-compact-card border border-border-subtle p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="h-4 w-4 text-accent-cyan shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-text-primary truncate">
              {activeMatch.teamA.shortName} vs {activeMatch.teamB.shortName} Leaders
            </h2>
          </div>
          <Link
            to={`/matches/${activeMatch.id}?tab=scorecard`}
            className="text-xs font-medium text-accent-cyan hover:underline shrink-0"
          >
            Scorecard →
          </Link>
        </div>

        {topBatters.length === 0 && topBowlers.length === 0 ? (
          <p className="text-xs text-text-muted py-4">
            Waiting for live innings player stats...
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Top Batters
              </p>
              {topBatters.map((b) => (
                <div
                  key={b.batter}
                  className="flex items-center justify-between rounded-xl kb-pill border border-border-subtle px-3 py-2 text-xs"
                >
                  <span className="font-medium text-text-primary truncate pr-2">
                    {b.batter}
                    {!b.isOut ? '*' : ''}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-accent-cyan shrink-0">
                    {b.runs} ({b.ballsFaced})
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                Top Bowlers
              </p>
              {topBowlers.map((bw) => (
                <div
                  key={bw.bowler}
                  className="flex items-center justify-between rounded-xl kb-pill border border-border-subtle px-3 py-2 text-xs"
                >
                  <span className="font-medium text-text-primary truncate pr-2">
                    {bw.bowler}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-accent-cricketHover shrink-0">
                    {bw.wickets}-{bw.runsConceded} ({bw.overs})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
