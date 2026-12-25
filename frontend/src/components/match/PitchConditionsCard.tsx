import { useMemo } from 'react';
import { Gauge, Wind } from 'lucide-react';
import type { BackendBallDto, BackendInningsScoreboardDto } from '@/services/matchApi';

interface PitchConditionsCardProps {
  venue: string;
  oversPerInnings: number;
  allBalls: BackendBallDto[];
  inningsList: BackendInningsScoreboardDto[];
}

/**
 * Displays live pitch and venue condition analytics computed from match deliveries.
 */
export function PitchConditionsCard({
  venue,
  oversPerInnings,
  allBalls,
  inningsList,
}: PitchConditionsCardProps) {
  const analysis = useMemo(() => {
    const legalBalls = allBalls.filter(
      (b) => b.extraType !== 'WIDE' && b.extraType !== 'NO_BALL',
    );
    const totalLegal = legalBalls.length;
    const boundaryCount = allBalls.filter((b) => b.runs === 4 || b.runs === 6).length;
    const dotCount = legalBalls.filter((b) => b.totalRuns === 0 && !b.isWicket).length;
    const totalWickets = allBalls.filter((b) => b.isWicket).length;
    const totalRuns = allBalls.reduce((sum, b) => sum + b.totalRuns, 0);

    const boundaryPct = totalLegal > 0 ? Math.round((boundaryCount / totalLegal) * 100) : 0;
    const dotPct = totalLegal > 0 ? Math.round((dotCount / totalLegal) * 100) : 0;
    const runRate = totalLegal > 0 ? (totalRuns / totalLegal) * 6 : 0;
    const projectedPar =
      totalLegal >= 6 ? Math.round(runRate * oversPerInnings) : oversPerInnings === 20 ? 172 : oversPerInnings === 50 ? 285 : 340;

    let surfaceLabel = 'Balanced Contest';
    let surfaceNote = 'Even assistance for both batters and bowlers.';
    if (totalLegal >= 12) {
      if (boundaryPct >= 20 && runRate >= 8) {
        surfaceLabel = 'Batting Paradise';
        surfaceNote = 'True bounce and fast outfield aiding stroke-play.';
      } else if (totalWickets >= 4 && totalLegal <= 60) {
        surfaceLabel = 'Bowler-Friendly Track';
        surfaceNote = 'Seam movement and grip creating regular breakthroughs.';
      } else if (dotPct >= 42) {
        surfaceLabel = 'Testing & Sticky';
        surfaceNote = 'Disciplined lines and variable pace keeping scoring tight.';
      }
    }

    const activeInn = inningsList[inningsList.length - 1];
    const currentPhase = !activeInn
      ? 'Pre-Match'
      : activeInn.legalBalls < 36
        ? 'Powerplay'
        : oversPerInnings === 20 && activeInn.legalBalls >= 90
          ? 'Death Overs'
          : 'Middle Overs';

    return {
      totalLegal,
      boundaryPct,
      dotPct,
      totalWickets,
      projectedPar,
      surfaceLabel,
      surfaceNote,
      currentPhase,
    };
  }, [allBalls, inningsList, oversPerInnings]);

  return (
    <section className="overflow-hidden rounded-2xl kb-compact-card border border-border-subtle">
      <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-border-subtle bg-bg-elevated/60">
        <div className="flex items-center gap-2">
          <Wind className="h-4 w-4 text-accent-cyan" aria-hidden="true" />
          <h2 className="font-display text-xs font-bold uppercase tracking-wider text-text-secondary">
            Pitch &amp; Conditions Analysis
          </h2>
        </div>
        <span className="rounded-full bg-accent-cyan/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-cyan">
          {analysis.surfaceLabel}
        </span>
      </div>

      <div className="p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] sm:text-xs text-text-secondary">
          <span className="truncate">{venue}</span>
          <span className="inline-flex items-center gap-1 font-medium text-text-primary shrink-0">
            <Gauge className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-accent-cricket" aria-hidden="true" />
            Phase: {analysis.currentPhase}
          </span>
        </div>

        <p className="text-[11px] sm:text-sm text-text-primary leading-relaxed">{analysis.surfaceNote}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <div className="rounded-xl border border-border-subtle p-2.5 sm:p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Boundary %</p>
            <p className="font-mono tabular-nums text-sm sm:text-lg font-bold text-text-primary">
              {analysis.boundaryPct}%
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle p-2.5 sm:p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Dot Ball %</p>
            <p className="font-mono tabular-nums text-sm sm:text-lg font-bold text-text-primary">
              {analysis.dotPct}%
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle p-2.5 sm:p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Wickets Fallen</p>
            <p className="font-mono tabular-nums text-sm sm:text-lg font-bold text-text-primary">
              {analysis.totalWickets}
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle p-2.5 sm:p-3">
            <p className="text-[10px] sm:text-[11px] text-text-muted">Par ({oversPerInnings} ov)</p>
            <p className="font-mono tabular-nums text-sm sm:text-lg font-bold text-accent-cyan">
              {analysis.projectedPar}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
