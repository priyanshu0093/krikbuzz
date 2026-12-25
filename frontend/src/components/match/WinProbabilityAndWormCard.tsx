import { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import type { BackendBallDto, BackendInningsScoreboardDto } from '@/services/matchApi';

interface WinProbabilityAndWormCardProps {
  teamAName: string;
  teamBName: string;
  oversPerInnings: number;
  status: string;
  winner?: string | null;
  inningsList: BackendInningsScoreboardDto[];
  allBalls: BackendBallDto[];
}

/**
 * Displays live Win Probability split bar and an Over-by-Over cumulative runs Worm Chart.
 */
export function WinProbabilityAndWormCard({
  teamAName,
  teamBName,
  oversPerInnings,
  status,
  winner,
  inningsList,
  allBalls,
}: WinProbabilityAndWormCardProps) {
  const winProb = useMemo(() => {
    if (status === 'COMPLETED' && winner) {
      const aWon = winner.toLowerCase() === teamAName.toLowerCase();
      return {
        teamAPct: aWon ? 100 : 0,
        teamBPct: aWon ? 0 : 100,
      };
    }

    const inn1 = inningsList[0];
    const inn2 = inningsList[1];
    const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

    if (!inn1) {
      return { teamAPct: 50, teamBPct: 50 };
    }

    // 2nd innings chase model: compare RRR vs CRR + wickets in hand
    if (inn2 && (inn1.status === 'COMPLETED' || inningsList.length >= 2)) {
      const chasingTeamIsA = inn2.battingTeam === teamAName;
      const target = inn1.totalRuns + 1;
      const runsNeeded = Math.max(0, target - inn2.totalRuns);
      const totalBallsInFormat = oversPerInnings * 6;
      const ballsRemaining = Math.max(1, totalBallsInFormat - inn2.legalBalls);
      const rrr = (runsNeeded / ballsRemaining) * 6;
      const crr = inn2.legalBalls > 0 ? (inn2.totalRuns / inn2.legalBalls) * 6 : 7.5;
      const wicketsInHand = Math.max(0, 10 - inn2.totalWickets);

      const chasingProb = clamp(
        Math.round(50 + (crr - rrr) * 6 + (wicketsInHand - 5) * 3.5),
        6,
        94,
      );
      return chasingTeamIsA
        ? { teamAPct: chasingProb, teamBPct: 100 - chasingProb }
        : { teamAPct: 100 - chasingProb, teamBPct: chasingProb };
    }

    // 1st innings model: compare CRR against format par rate - wicket penalty
    const battingIsA = inn1.battingTeam === teamAName;
    const parRate = oversPerInnings <= 20 ? 8.4 : oversPerInnings <= 50 ? 5.7 : 3.8;
    const crr = inn1.legalBalls > 0 ? (inn1.totalRuns / inn1.legalBalls) * 6 : parRate;
    const battingProb = clamp(
      Math.round(50 + (crr - parRate) * 4.5 - inn1.totalWickets * 2.5),
      15,
      85,
    );
    return battingIsA
      ? { teamAPct: battingProb, teamBPct: 100 - battingProb }
      : { teamAPct: 100 - battingProb, teamBPct: battingProb };
  }, [inningsList, oversPerInnings, status, teamAName, winner]);

  const wormSeries = useMemo(() => {
    const buildCurve = (inningsNumber: number) => {
      const balls = allBalls
        .filter((b) => b.inningsNumber === inningsNumber)
        .sort((a, b) => a.seq - b.seq);
      if (balls.length === 0) {
        return {
          points: [] as Array<{ over: number; runs: number }>,
          wickets: [] as Array<{ over: number; runs: number; scoreLabel: string; tooltip: string }>,
        };
      }

      const points: Array<{ over: number; runs: number }> = [{ over: 0, runs: 0 }];
      const wickets: Array<{ over: number; runs: number; scoreLabel: string; tooltip: string }> = [];
      let cumulative = 0;
      let wicketCount = 0;
      let legalCount = 0;

      for (const ball of balls) {
        cumulative += ball.totalRuns;
        const isLegal = ball.extraType !== 'WIDE' && ball.extraType !== 'NO_BALL';
        if (isLegal) {
          legalCount += 1;
        }
        const fractionalOver = legalCount / 6;
        points.push({ over: fractionalOver, runs: cumulative });

        if (ball.isWicket) {
          wicketCount += 1;
          wickets.push({
            over: fractionalOver,
            runs: cumulative,
            scoreLabel: `${cumulative}/${wicketCount}`,
            tooltip: `${ball.overNumber}.${ball.ballNumber} ov • ${cumulative}/${wicketCount} • ${ball.dismissedPlayer || ball.batter} (b ${ball.bowler})`,
          });
        }
      }

      return { points, wickets };
    };

    const inn1Data = buildCurve(1);
    const inn2Data = buildCurve(2);
    const inn1Points = inn1Data.points;
    const inn2Points = inn2Data.points;
    const maxOver = Math.max(
      1,
      inn1Points[inn1Points.length - 1]?.over ?? 0,
      inn2Points[inn2Points.length - 1]?.over ?? 0,
    );
    const maxRuns = Math.max(
      20,
      inn1Points[inn1Points.length - 1]?.runs ?? 0,
      inn2Points[inn2Points.length - 1]?.runs ?? 0,
    );

    const width = 420;
    const height = 150;
    const padX = 32;
    const padY = 18;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    const toCoord = (p: { over: number; runs: number }) => ({
      x: padX + (p.over / maxOver) * plotW,
      y: padY + plotH - (p.runs / maxRuns) * plotH,
    });

    const toPolyline = (pts: Array<{ over: number; runs: number }>) =>
      pts
        .map((p) => {
          const { x, y } = toCoord(p);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');

    const wicketMarkers = [
      ...inn1Data.wickets.map((w) => ({
        ...toCoord(w),
        scoreLabel: w.scoreLabel,
        tooltip: w.tooltip,
        innings: 1,
      })),
      ...inn2Data.wickets.map((w) => ({
        ...toCoord(w),
        scoreLabel: w.scoreLabel,
        tooltip: w.tooltip,
        innings: 2,
      })),
    ];

    return {
      width,
      height,
      padX,
      padY,
      plotW,
      plotH,
      maxOver,
      maxRuns,
      inn1Line: inn1Points.length > 1 ? toPolyline(inn1Points) : '',
      inn2Line: inn2Points.length > 1 ? toPolyline(inn2Points) : '',
      wicketMarkers,
    };
  }, [allBalls]);

  return (
    <section className="rounded-2xl kb-compact-card border border-border-subtle p-3 sm:p-5 space-y-3 sm:space-y-4 overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-accent-cyan shrink-0" aria-hidden="true" />
          <h2 className="font-display text-xs sm:text-sm font-semibold text-text-primary truncate">
            Win Probability &amp; Worm Graph
          </h2>
        </div>
        <span className="text-[10px] sm:text-[11px] text-text-muted shrink-0">Live projection</span>
      </div>

      {/* Win Probability Split Bar */}
      <div className="space-y-1.5 sm:space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold">
          <span className="text-accent-cyan truncate">
            {teamAName} {winProb.teamAPct}%
          </span>
          <span className="text-accent-cricketHover truncate text-right">
            {teamBName} {winProb.teamBPct}%
          </span>
        </div>
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-bg-elevated"
          role="img"
          aria-label={`Win probability: ${teamAName} ${winProb.teamAPct}%, ${teamBName} ${winProb.teamBPct}%`}
        >
          <div
            className="h-full bg-accent-cyan transition-all duration-500"
            style={{ width: `${winProb.teamAPct}%` }}
          />
          <div
            className="h-full bg-accent-cricket transition-all duration-500"
            style={{ width: `${winProb.teamBPct}%` }}
          />
        </div>
      </div>

      {/* Over-by-Over Worm SVG */}
      {(wormSeries.inn1Line || wormSeries.inn2Line) && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
            <span>Over-by-Over Cumulative Runs</span>
            <div className="flex items-center gap-3">
              {inningsList[0] && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent-cyan" />
                  {inningsList[0].battingTeam} (1st)
                </span>
              )}
              {inningsList[1] && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent-cricket" />
                  {inningsList[1].battingTeam} (2nd)
                </span>
              )}
              {wormSeries.wicketMarkers.length > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-status-wicket" />
                  Wicket
                </span>
              )}
            </div>
          </div>

          <svg
            viewBox={`0 0 ${wormSeries.width} ${wormSeries.height}`}
            className="w-full h-28 sm:h-36 overflow-hidden rounded-xl border border-border-subtle bg-bg-elevated/40 p-1"
            role="img"
            aria-label="Over by over cumulative runs worm chart"
          >
            {[0.25, 0.5, 0.75, 1].map((frac) => {
              const y = wormSeries.padY + wormSeries.plotH * (1 - frac);
              return (
                <g key={frac}>
                  <line
                    x1={wormSeries.padX}
                    y1={y}
                    x2={wormSeries.padX + wormSeries.plotW}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={0.1}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={wormSeries.padX - 4}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="currentColor"
                    opacity={0.55}
                  >
                    {Math.round(wormSeries.maxRuns * frac)}
                  </text>
                </g>
              );
            })}

            {wormSeries.inn1Line && (
              <polyline
                fill="none"
                stroke="#22D3EE"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={wormSeries.inn1Line}
              />
            )}
            {wormSeries.inn2Line && (
              <polyline
                fill="none"
                stroke="#16A34A"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={wormSeries.inn2Line}
              />
            )}
            {wormSeries.wicketMarkers.map((w, idx) => (
              <g key={`${w.innings}-${idx}`}>
                <circle
                  cx={w.x}
                  cy={w.y}
                  r={4.5}
                  fill="#EF4444"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                >
                  <title>{`Wicket (Inn ${w.innings}) — ${w.tooltip}`}</title>
                </circle>
                <text
                  x={w.x}
                  y={Math.max(10, w.y - 7)}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="600"
                  fill="#F87171"
                >
                  {w.scoreLabel}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
