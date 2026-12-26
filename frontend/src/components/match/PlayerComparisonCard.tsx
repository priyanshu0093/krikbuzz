import { useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { BackendBallDto } from '@/services/matchApi';

interface PlayerComparisonCardProps {
  allBalls: BackendBallDto[];
}

interface BatterAggregate {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  strikeRate: number;
}

/**
 * Interactive side-by-side batter comparison and batter-vs-bowler matchup analyzer.
 */
export function PlayerComparisonCard({ allBalls }: PlayerComparisonCardProps) {
  const { batterList, bowlerList } = useMemo(() => {
    const batters = new Map<string, BatterAggregate>();
    const bowlers = new Set<string>();

    for (const ball of allBalls) {
      bowlers.add(ball.bowler);
      const isWide = ball.extraType === 'WIDE';
      const isNoBall = ball.extraType === 'NO_BALL';
      const entry = batters.get(ball.batter) ?? {
        name: ball.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dots: 0,
        strikeRate: 0,
      };
      entry.runs += ball.runs;
      if (!isWide) entry.balls += 1;
      if (!isWide && !isNoBall && ball.runs === 0 && !ball.isWicket) entry.dots += 1;
      if (ball.runs === 4) entry.fours += 1;
      if (ball.runs === 6) entry.sixes += 1;
      entry.strikeRate = entry.balls > 0 ? Number(((entry.runs / entry.balls) * 100).toFixed(1)) : 0;
      batters.set(ball.batter, entry);
    }

    return {
      batterList: Array.from(batters.values()).sort((a, b) => b.runs - a.runs),
      bowlerList: Array.from(bowlers).sort(),
    };
  }, [allBalls]);

  const [batterA, setBatterA] = useState<string>('');
  const [batterB, setBatterB] = useState<string>('');
  const [selectedBowler, setSelectedBowler] = useState<string>('');

  const leftBatter =
    batterList.find((b) => b.name === batterA) ?? batterList[0] ?? null;
  const rightBatter =
    batterList.find((b) => b.name === batterB) ?? batterList[1] ?? batterList[0] ?? null;
  const activeBowler =
    bowlerList.includes(selectedBowler) ? selectedBowler : (bowlerList[0] ?? '');

  const matchup = useMemo(() => {
    if (!leftBatter || !activeBowler) return null;
    const h2h = allBalls.filter(
      (b) => b.batter === leftBatter.name && b.bowler === activeBowler,
    );
    const runs = h2h.reduce((s, b) => s + b.runs, 0);
    const balls = h2h.filter((b) => b.extraType !== 'WIDE').length;
    const boundaries = h2h.filter((b) => b.runs === 4 || b.runs === 6).length;
    const dismissals = h2h.filter(
      (b) => b.isWicket && b.dismissedPlayer === leftBatter.name && b.wicketType !== 'RUN_OUT',
    ).length;
    const sr = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
    return { runs, balls, boundaries, dismissals, sr };
  }, [activeBowler, allBalls, leftBatter]);

  if (batterList.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl kb-compact-card border border-border-subtle p-3 sm:p-5 space-y-3 sm:space-y-4 overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <ArrowLeftRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-accent-cricket shrink-0" aria-hidden="true" />
          <h2 className="font-display text-xs sm:text-sm font-semibold text-text-primary truncate">
            Player Comparison &amp; Matchup
          </h2>
        </div>
        <span className="text-[10px] sm:text-[11px] text-text-muted shrink-0">Live ball-by-ball</span>
      </div>

      {/* Batter vs Batter Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1 text-xs">
          <span className="text-text-secondary font-medium">Player 1</span>
          <select
            aria-label="Select first player to compare"
            value={leftBatter?.name ?? ''}
            onChange={(e) => setBatterA(e.target.value)}
            className="w-full rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            {batterList.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name} ({b.runs} runs)
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-text-secondary font-medium">Player 2</span>
          <select
            aria-label="Select second player to compare"
            value={rightBatter?.name ?? ''}
            onChange={(e) => setBatterB(e.target.value)}
            className="w-full rounded-xl border border-border-subtle bg-bg-elevated px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            {batterList.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name} ({b.runs} runs)
              </option>
            ))}
          </select>
        </label>
      </div>

      {leftBatter && rightBatter && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 sm:gap-3 rounded-xl border border-border-subtle p-2.5 sm:p-3 text-center text-[11px] sm:text-xs">
          <div className="min-w-0 font-mono tabular-nums space-y-1">
            <p className="font-semibold text-text-primary break-words leading-tight min-h-[2rem] flex items-center justify-center">
              {leftBatter.name}
            </p>
            <p className="text-sm sm:text-base font-bold text-accent-cyan">{leftBatter.runs}</p>
            <p className="text-text-secondary">{leftBatter.balls} balls</p>
            <p className="text-text-secondary">{leftBatter.strikeRate} SR</p>
            <p className="text-text-secondary">
              {leftBatter.fours}×4 · {leftBatter.sixes}×6
            </p>
          </div>
          <div className="flex flex-col justify-center space-y-1.5 text-[10px] sm:text-[11px] uppercase tracking-wider text-text-muted px-1">
            <span className="min-h-[2rem]" />
            <span>Runs</span>
            <span>Balls</span>
            <span>SR</span>
            <span>4s / 6s</span>
          </div>
          <div className="min-w-0 font-mono tabular-nums space-y-1">
            <p className="font-semibold text-text-primary break-words leading-tight min-h-[2rem] flex items-center justify-center">
              {rightBatter.name}
            </p>
            <p className="text-sm sm:text-base font-bold text-accent-cricketHover">{rightBatter.runs}</p>
            <p className="text-text-secondary">{rightBatter.balls} balls</p>
            <p className="text-text-secondary">{rightBatter.strikeRate} SR</p>
            <p className="text-text-secondary">
              {rightBatter.fours}×4 · {rightBatter.sixes}×6
            </p>
          </div>
        </div>
      )}

      {/* Head-to-Head Batter vs Bowler */}
      {leftBatter && bowlerList.length > 0 && matchup && (
        <div className="pt-2 border-t border-border-subtle space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-semibold text-text-primary break-words">
              Head-to-Head: {leftBatter.name} vs
            </span>
            <select
              aria-label="Select bowler for head-to-head matchup"
              value={activeBowler}
              onChange={(e) => setSelectedBowler(e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-elevated px-2.5 py-1 text-xs text-text-primary focus:outline-none focus:border-accent-cyan"
            >
              {bowlerList.map((bw) => (
                <option key={bw} value={bw}>
                  {bw}
                </option>
              ))}
            </select>
          </div>
          <p className="font-mono tabular-nums text-xs text-text-secondary">
            <strong className="text-text-primary">{matchup.runs}</strong> runs off{' '}
            <strong className="text-text-primary">{matchup.balls}</strong> balls · SR{' '}
            {matchup.sr} · {matchup.boundaries} boundaries ·{' '}
            <strong className="text-status-wicket">{matchup.dismissals}</strong> dismissals
          </p>
        </div>
      )}
    </section>
  );
}
