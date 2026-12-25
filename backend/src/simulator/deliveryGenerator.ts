import type { ExtraType, Innings, Match, WicketType } from '@prisma/client';
import { isDeliveryLegal } from '../services/scoreboard.service.js';

export type DeliveryOutcomeKind =
  | 'DOT'
  | 'ONE'
  | 'TWO'
  | 'THREE'
  | 'FOUR'
  | 'SIX'
  | 'WIDE'
  | 'NO_BALL'
  | 'BYE'
  | 'LEG_BYE'
  | 'WICKET';

export interface DeliveryWeights {
  DOT: number;
  ONE: number;
  TWO: number;
  THREE: number;
  FOUR: number;
  SIX: number;
  WIDE: number;
  NO_BALL: number;
  BYE: number;
  LEG_BYE: number;
  WICKET: number;
}

export const DEFAULT_DELIVERY_WEIGHTS: DeliveryWeights = {
  DOT: 32,
  ONE: 30,
  TWO: 10,
  THREE: 2,
  FOUR: 11,
  SIX: 5,
  WIDE: 3,
  NO_BALL: 1.5,
  BYE: 1,
  LEG_BYE: 1.5,
  WICKET: 3,
};

export interface GeneratedDelivery {
  outcome: DeliveryOutcomeKind;
  overNumber: number;
  ballNumber: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayer: string | null;
  commentary: string;
}

export interface BallEventPayload {
  type: 'ball';
  seq: number;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  ballNumber: number;
  batter: string;
  nonStriker: string | null;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayer: string | null;
  commentary: string | null;
  createdAt: string;
}

const DEFAULT_BATTERS = [
  'Opener 1',
  'Opener 2',
  'Batter 3',
  'Batter 4',
  'Batter 5',
  'All-Rounder 6',
  'Keeper 7',
  'Bowler 8',
  'Bowler 9',
  'Bowler 10',
  'Bowler 11',
];

const DEFAULT_BOWLERS = ['Bowler 1', 'Bowler 2', 'Bowler 3', 'Bowler 4', 'Bowler 5'];

const WICKET_TYPES: WicketType[] = [
  'CAUGHT',
  'BOWLED',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
];

function extractPlayers(raw: unknown, fallback: string[]): string[] {
  if (Array.isArray(raw) && raw.every((item) => typeof item === 'string' && item.trim().length > 0)) {
    return raw;
  }
  return fallback;
}

export function selectOutcome(
  weights: DeliveryWeights = DEFAULT_DELIVERY_WEIGHTS,
  rng: () => number = Math.random,
): DeliveryOutcomeKind {
  const entries = Object.entries(weights) as [DeliveryOutcomeKind, number][];
  const totalWeight = entries.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
  if (totalWeight <= 0) {
    return 'DOT';
  }

  let threshold = rng() * totalWeight;
  for (const [kind, weight] of entries) {
    const w = Math.max(0, weight);
    if (threshold < w) {
      return kind;
    }
    threshold -= w;
  }
  return 'DOT';
}

export function generateDelivery(
  match: Pick<Match, 'teamA' | 'teamB' | 'teamAPlayers' | 'teamBPlayers'>,
  innings: Pick<Innings, 'battingTeam' | 'legalBalls' | 'totalWickets'>,
  options: {
    weights?: DeliveryWeights;
    rng?: () => number;
  } = {},
): GeneratedDelivery {
  const rng = options.rng ?? Math.random;
  const weights = options.weights ?? DEFAULT_DELIVERY_WEIGHTS;

  const isTeamABatting = innings.battingTeam === match.teamA;
  const battingLineup = extractPlayers(
    isTeamABatting ? match.teamAPlayers : match.teamBPlayers,
    DEFAULT_BATTERS,
  );
  const bowlingLineup = extractPlayers(
    isTeamABatting ? match.teamBPlayers : match.teamAPlayers,
    DEFAULT_BOWLERS,
  );

  const idxA = Math.min(innings.totalWickets, battingLineup.length - 1);
  const idxB = Math.min(innings.totalWickets + 1, battingLineup.length - 1);
  const overNumber = Math.floor(innings.legalBalls / 6);
  const ballNumber = (innings.legalBalls % 6) + 1;

  // Rotate strike between the two active batters at the crease
  const swapStrike = (innings.legalBalls + overNumber) % 2 === 1 && idxA !== idxB;
  const batter = battingLineup[swapStrike ? idxB : idxA] ?? 'Batter 1';
  const nonStriker = battingLineup[swapStrike ? idxA : idxB] ?? 'Batter 2';

  // Generally rotate the 5 primary bowlers, occasionally bringing in a 6th/7th bowler in middle overs
  const primaryPool =
    bowlingLineup.length >= 6 ? bowlingLineup.slice(-5) : bowlingLineup;
  let bowler = primaryPool[overNumber % primaryPool.length] ?? 'Bowler 1';
  if (bowlingLineup.length >= 6 && overNumber % 15 === 7) {
    bowler = bowlingLineup[bowlingLineup.length - 6] ?? bowler;
  } else if (bowlingLineup.length >= 7 && overNumber % 15 === 11) {
    bowler = bowlingLineup[bowlingLineup.length - 7] ?? bowler;
  }

  const outcome = selectOutcome(weights, rng);

  let runs = 0;
  let extras = 0;
  let extraType: ExtraType = 'NONE';
  let isWicket = false;
  let wicketType: WicketType | null = null;
  let dismissedPlayer: string | null = null;
  let commentary = '';

  switch (outcome) {
    case 'DOT':
      runs = 0;
      commentary = `${bowler} to ${batter}, no run.`;
      break;
    case 'ONE':
      runs = 1;
      commentary = `${bowler} to ${batter}, 1 run, pushed into the gap.`;
      break;
    case 'TWO':
      runs = 2;
      commentary = `${bowler} to ${batter}, 2 runs, good running between the wickets.`;
      break;
    case 'THREE':
      runs = 3;
      commentary = `${bowler} to ${batter}, 3 runs, timed well into the deep.`;
      break;
    case 'FOUR':
      runs = 4;
      commentary = `${bowler} to ${batter}, FOUR! Cracked through the covers.`;
      break;
    case 'SIX':
      runs = 6;
      commentary = `${bowler} to ${batter}, SIX! Cleanly struck over the boundary.`;
      break;
    case 'WIDE':
      extras = 1;
      extraType = 'WIDE';
      commentary = `${bowler} to ${batter}, WIDE ball.`;
      break;
    case 'NO_BALL': {
      extras = 1;
      extraType = 'NO_BALL';
      const nbRunsOptions = [0, 1, 2, 4, 6] as const;
      runs = nbRunsOptions[Math.floor(rng() * nbRunsOptions.length)] ?? 0;
      commentary =
        runs > 0
          ? `${bowler} to ${batter}, NO BALL! ${runs} run(s) scored off the bat.`
          : `${bowler} to ${batter}, NO BALL! Free hit coming up.`;
      break;
    }
    case 'BYE':
      extras = rng() < 0.8 ? 1 : 4;
      extraType = 'BYE';
      commentary = `${bowler} to ${batter}, ${extras} bye(s), past the keeper.`;
      break;
    case 'LEG_BYE':
      extras = rng() < 0.8 ? 1 : 2;
      extraType = 'LEG_BYE';
      commentary = `${bowler} to ${batter}, ${extras} leg bye(s), off the pads.`;
      break;
    case 'WICKET':
      isWicket = true;
      wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)] ?? 'CAUGHT';
      if (wicketType === 'RUN_OUT') {
        runs = rng() < 0.5 ? 0 : 1;
        dismissedPlayer = rng() < 0.7 ? batter : nonStriker;
        commentary = `${bowler} to ${batter}, OUT! ${dismissedPlayer} is RUN OUT!`;
      } else {
        dismissedPlayer = batter;
        commentary = `${bowler} to ${batter}, OUT! ${dismissedPlayer} dismissed (${wicketType}).`;
      }
      break;
  }

  return {
    outcome,
    overNumber,
    ballNumber,
    batter,
    nonStriker,
    bowler,
    runs,
    extras,
    extraType,
    isLegal: isDeliveryLegal(extraType),
    isWicket,
    wicketType,
    dismissedPlayer,
    commentary,
  };
}
