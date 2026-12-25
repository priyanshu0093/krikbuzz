import type { Ball, ExtraType, Innings, Match, WicketType } from '@prisma/client';
import { formatOversFromLegalBalls } from '../repositories/innings.repository.js';

export interface ExtrasBreakdown {
  total: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
}

export interface BatterStats {
  batter: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal?: string;
}

export interface BowlerStats {
  bowler: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  economyRate: number;
}

export interface InningsScoreboard {
  inningsId: string;
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  status: string;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  overs: string;
  oversDecimal: number;
  currentOver: number;
  runRate: number;
  extras: ExtrasBreakdown;
  boundaries: {
    fours: number;
    sixes: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
}

export interface MatchScoreboard {
  matchId: string;
  title: string;
  status: string;
  teamA: string;
  teamB: string;
  currentInnings: number;
  oversPerInnings: number;
  innings: InningsScoreboard[];
}

const NON_BOWLER_WICKETS = new Set<WicketType>([
  'RUN_OUT',
  'RETIRED_HURT',
  'OBSTRUCTING_FIELD',
]);

export function isDeliveryLegal(extraType: ExtraType): boolean {
  return extraType !== 'WIDE' && extraType !== 'NO_BALL';
}

export function calculateOversDecimal(legalBalls: number): number {
  const completedOvers = Math.floor(legalBalls / 6);
  const remainingBalls = legalBalls % 6;
  return Number((completedOvers + remainingBalls / 6).toFixed(4));
}

export function calculateRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  return Number((totalRuns / (legalBalls / 6)).toFixed(2));
}

function addExtraToBreakdown(
  breakdown: ExtrasBreakdown,
  type: ExtraType | null | undefined,
  amount: number,
): void {
  if (!type || type === 'NONE' || amount <= 0) {
    return;
  }
  breakdown.total += amount;
  switch (type) {
    case 'WIDE':
      breakdown.wides += amount;
      break;
    case 'NO_BALL':
      breakdown.noBalls += amount;
      break;
    case 'BYE':
      breakdown.byes += amount;
      break;
    case 'LEG_BYE':
      breakdown.legByes += amount;
      break;
    case 'PENALTY':
      breakdown.penalty += amount;
      break;
  }
}

function isBowlerChargedExtra(type: ExtraType | null | undefined): boolean {
  return type === 'WIDE' || type === 'NO_BALL';
}

export function computeInningsScoreboard(
  innings: Innings,
  balls: Pick<
    Ball,
    | 'batter'
    | 'bowler'
    | 'runs'
    | 'extras'
    | 'extraType'
    | 'secondaryExtras'
    | 'secondaryExtraType'
    | 'isLegal'
    | 'isWicket'
    | 'wicketType'
    | 'dismissedPlayer'
  >[],
): InningsScoreboard {
  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;

  const extras: ExtrasBreakdown = {
    total: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    penalty: 0,
  };

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();

  for (const ball of balls) {
    const deliveryExtras = ball.extras + ball.secondaryExtras;
    const deliveryTotal = ball.runs + deliveryExtras;
    totalRuns += deliveryTotal;

    if (ball.isLegal) {
      legalBalls += 1;
    }
    if (ball.isWicket) {
      totalWickets += 1;
    }
    if (ball.runs === 4) {
      fours += 1;
    } else if (ball.runs === 6) {
      sixes += 1;
    }

    addExtraToBreakdown(extras, ball.extraType, ball.extras);
    addExtraToBreakdown(extras, ball.secondaryExtraType, ball.secondaryExtras);

    // Batter stats: wides are not counted as balls faced; extras are never batter runs
    let batterEntry = batterMap.get(ball.batter);
    if (!batterEntry) {
      batterEntry = {
        batter: ball.batter,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
      };
      batterMap.set(ball.batter, batterEntry);
    }

    batterEntry.runs += ball.runs;
    if (ball.extraType !== 'WIDE') {
      batterEntry.ballsFaced += 1;
    }
    if (ball.runs === 4) {
      batterEntry.fours += 1;
    } else if (ball.runs === 6) {
      batterEntry.sixes += 1;
    }

    if (ball.isWicket && ball.dismissedPlayer) {
      const dismissedEntry = batterMap.get(ball.dismissedPlayer);
      if (dismissedEntry) {
        dismissedEntry.isOut = true;
        dismissedEntry.dismissal = ball.wicketType ?? 'OUT';
      }
    }

    // Bowler stats: byes & leg-byes are not charged to bowler runs conceded; run-outs are not bowler wickets
    let bowlerEntry = bowlerMap.get(ball.bowler);
    if (!bowlerEntry) {
      bowlerEntry = {
        bowler: ball.bowler,
        legalBalls: 0,
        overs: '0.0',
        runsConceded: 0,
        wickets: 0,
        economyRate: 0,
      };
      bowlerMap.set(ball.bowler, bowlerEntry);
    }

    if (ball.isLegal) {
      bowlerEntry.legalBalls += 1;
    }

    let bowlerRuns = ball.runs;
    if (isBowlerChargedExtra(ball.extraType)) {
      bowlerRuns += ball.extras;
    }
    if (isBowlerChargedExtra(ball.secondaryExtraType)) {
      bowlerRuns += ball.secondaryExtras;
    }
    bowlerEntry.runsConceded += bowlerRuns;

    if (ball.isWicket && (!ball.wicketType || !NON_BOWLER_WICKETS.has(ball.wicketType))) {
      bowlerEntry.wickets += 1;
    }
  }

  const batters = Array.from(batterMap.values()).map((b) => ({
    ...b,
    strikeRate:
      b.ballsFaced === 0 ? 0 : Number(((b.runs / b.ballsFaced) * 100).toFixed(2)),
  }));

  const bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    ...bw,
    overs: formatOversFromLegalBalls(bw.legalBalls),
    economyRate: calculateRunRate(bw.runsConceded, bw.legalBalls),
  }));

  const effectiveRuns =
    balls.length === 0 && (innings.totalRuns > 0 || innings.legalBalls > 0 || innings.totalWickets > 0)
      ? innings.totalRuns
      : totalRuns;
  const effectiveWickets =
    balls.length === 0 && (innings.totalRuns > 0 || innings.legalBalls > 0 || innings.totalWickets > 0)
      ? innings.totalWickets
      : totalWickets;
  const effectiveLegalBalls =
    balls.length === 0 && (innings.totalRuns > 0 || innings.legalBalls > 0 || innings.totalWickets > 0)
      ? innings.legalBalls
      : legalBalls;

  return {
    inningsId: innings.id,
    inningsNumber: innings.inningsNumber,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    status: innings.status,
    totalRuns: effectiveRuns,
    totalWickets: effectiveWickets,
    legalBalls: effectiveLegalBalls,
    overs: formatOversFromLegalBalls(effectiveLegalBalls),
    oversDecimal: calculateOversDecimal(effectiveLegalBalls),
    currentOver: Math.floor(effectiveLegalBalls / 6),
    runRate: calculateRunRate(effectiveRuns, effectiveLegalBalls),
    extras,
    boundaries: { fours, sixes },
    batters,
    bowlers,
  };
}

export function computeMatchScoreboard(
  match: Match,
  inningsList: Innings[],
  ballsByInningsId: Map<string, Ball[]>,
): MatchScoreboard {
  return {
    matchId: match.id,
    title: match.title,
    status: match.status,
    teamA: match.teamA,
    teamB: match.teamB,
    currentInnings: match.currentInnings,
    oversPerInnings: match.oversPerInnings,
    innings: inningsList.map((inn) =>
      computeInningsScoreboard(inn, ballsByInningsId.get(inn.id) ?? []),
    ),
  };
}
