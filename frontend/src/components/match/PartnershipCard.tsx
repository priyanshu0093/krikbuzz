import { useMemo } from 'react';
import { Users } from 'lucide-react';
import type { BackendBallDto, BackendInningsScoreboardDto } from '@/services/matchApi';

interface PartnershipCardProps {
  activeInnings?: BackendInningsScoreboardDto;
  allBalls: BackendBallDto[];
}

/**
 * Displays the current unbroken partnership runs, balls, and individual batter contributions.
 */
export function PartnershipCard({ activeInnings, allBalls }: PartnershipCardProps) {
  const partnership = useMemo(() => {
    if (!activeInnings) return null;
    const innBalls = allBalls
      .filter((b) => b.inningsNumber === activeInnings.inningsNumber)
      .sort((a, b) => a.seq - b.seq);

    if (innBalls.length === 0) return null;

    let lastWicketIdx = -1;
    for (let i = innBalls.length - 1; i >= 0; i -= 1) {
      if (innBalls[i]?.isWicket) {
        lastWicketIdx = i;
        break;
      }
    }

    const stintBalls = innBalls.slice(lastWicketIdx + 1);
    if (stintBalls.length === 0) {
      const lastBall = innBalls[innBalls.length - 1];
      return {
        totalRuns: 0,
        legalBalls: 0,
        extras: 0,
        batterA: { name: lastBall?.nonStriker ?? 'Batter 1', runs: 0, balls: 0 },
        batterB: { name: 'New Batter', runs: 0, balls: 0 },
      };
    }

    let totalRuns = 0;
    let legalBalls = 0;
    let extras = 0;
    const byBatter = new Map<string, { runs: number; balls: number }>();

    for (const ball of stintBalls) {
      totalRuns += ball.totalRuns;
      extras += ball.extras;
      const isWide = ball.extraType === 'WIDE';
      const isNoBall = ball.extraType === 'NO_BALL';
      if (!isWide && !isNoBall) {
        legalBalls += 1;
      }
      const prev = byBatter.get(ball.batter) ?? { runs: 0, balls: 0 };
      prev.runs += ball.runs;
      if (!isWide) prev.balls += 1;
      byBatter.set(ball.batter, prev);
    }

    const latestBall = stintBalls[stintBalls.length - 1]!;
    const nameA = latestBall.batter;
    const nameB = latestBall.nonStriker ?? 'Partner';
    const statsA = byBatter.get(nameA) ?? { runs: 0, balls: 0 };
    const statsB = byBatter.get(nameB) ?? { runs: 0, balls: 0 };

    return {
      totalRuns,
      legalBalls,
      extras,
      batterA: { name: nameA, ...statsA },
      batterB: { name: nameB, ...statsB },
    };
  }, [activeInnings, allBalls]);

  if (!partnership) return null;

  const batterRunTotal = Math.max(1, partnership.batterA.runs + partnership.batterB.runs);
  const shareAPct = Math.round((partnership.batterA.runs / batterRunTotal) * 100);

  return (
    <div className="rounded-xl kb-pill border border-border-subtle p-3 space-y-2 overflow-hidden">
      <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary">
          <Users className="h-3.5 w-3.5 text-accent-cyan shrink-0" aria-hidden="true" />
          Current Partnership
        </span>
        <span className="font-mono tabular-nums font-bold text-text-primary shrink-0">
          {partnership.totalRuns}{' '}
          <span className="font-normal text-text-secondary">
            ({partnership.legalBalls} balls)
          </span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] sm:text-xs">
        <div className="min-w-0">
          <span className="font-medium text-text-primary truncate block">
            {partnership.batterA.name}*
          </span>
          <span className="font-mono tabular-nums text-[10px] sm:text-[11px] text-accent-cyan">
            {partnership.batterA.runs} ({partnership.batterA.balls})
          </span>
        </div>
        <div className="text-right min-w-0">
          <span className="font-medium text-text-primary truncate block">
            {partnership.batterB.name}
          </span>
          <span className="font-mono tabular-nums text-[10px] sm:text-[11px] text-accent-cricketHover">
            {partnership.batterB.runs} ({partnership.batterB.balls})
          </span>
        </div>
      </div>

      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated">
        <div
          className="h-full bg-accent-cyan transition-all duration-300"
          style={{ width: `${shareAPct}%` }}
        />
        <div
          className="h-full bg-accent-cricket transition-all duration-300"
          style={{ width: `${100 - shareAPct}%` }}
        />
      </div>
    </div>
  );
}
