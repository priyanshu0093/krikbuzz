import type { Ball, PrismaClient } from '@prisma/client';
import { ballRepository, matchRepository } from '../repositories/index.js';
import {
  computeMatchScoreboard,
  type BatterStats,
  type BowlerStats,
  type InningsScoreboard,
} from '../services/scoreboard.service.js';
import { NotFoundError } from '../utils/errors.js';

export interface OverSummaryFact {
  overNumber: number;
  runs: number;
  wickets: number;
}

export interface MatchGroundFacts {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  venue: string | null;
  teamAPlayers: string[];
  teamBPlayers: string[];
  status: string;
  currentInnings: number;
  oversPerInnings: number;
  totalBallsRecorded: number;
  currentInningsBoard: InningsScoreboard | null;
  allInningsBoards: InningsScoreboard[];
  topScorer: BatterStats | null;
  topWicketTaker: BowlerStats | null;
  targetToWin: number | null;
  runsNeededToWin: number | null;
  highestScoringOver: OverSummaryFact | null;
  lastOver: OverSummaryFact | null;
  currentPartnershipRuns: number | null;
  currentStriker: BatterStats | null;
  currentNonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
}

export class MatchStatisticsService {
  async getGroundedFacts(
    matchId: string,
    client?: PrismaClient,
  ): Promise<MatchGroundFacts> {
    const match = await matchRepository.findByIdWithInnings(matchId, client);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const allBalls = await ballRepository.findAllByMatch(matchId, client);
    const ballsByInningsId = new Map<string, Ball[]>();
    for (const ball of allBalls) {
      const list = ballsByInningsId.get(ball.inningsId) ?? [];
      list.push(ball);
      ballsByInningsId.set(ball.inningsId, list);
    }

    const scoreboard = computeMatchScoreboard(match, match.innings, ballsByInningsId);
    const currentInningsBoard =
      scoreboard.innings.find((inn) => inn.inningsNumber === match.currentInnings) ??
      scoreboard.innings[0] ??
      null;

    const allBatters = scoreboard.innings.flatMap((inn) => inn.batters);
    const allBowlers = scoreboard.innings.flatMap((inn) => inn.bowlers);

    const topScorer =
      allBatters.length > 0
        ? allBatters.reduce((best, cur) => (cur.runs > best.runs ? cur : best))
        : null;

    const bowlersWithWickets = allBowlers.filter((b) => b.wickets > 0);
    const topWicketTaker =
      bowlersWithWickets.length > 0
        ? bowlersWithWickets.reduce((best, cur) => (cur.wickets > best.wickets ? cur : best))
        : null;

    let targetToWin: number | null = null;
    let runsNeededToWin: number | null = null;
    if (match.currentInnings >= 2 && scoreboard.innings.length >= 2) {
      const firstInn = scoreboard.innings.find((i) => i.inningsNumber === 1);
      const secondInn = scoreboard.innings.find((i) => i.inningsNumber === 2);
      if (firstInn && secondInn && firstInn.status === 'COMPLETED') {
        targetToWin = firstInn.totalRuns + 1;
        runsNeededToWin = Math.max(0, targetToWin - secondInn.totalRuns);
      }
    }

    const currentBalls = currentInningsBoard
      ? (ballsByInningsId.get(currentInningsBoard.inningsId) ?? [])
      : [];

    let highestScoringOver: OverSummaryFact | null = null;
    let lastOver: OverSummaryFact | null = null;
    let currentPartnershipRuns: number | null = null;

    if (currentBalls.length > 0) {
      const overMap = new Map<number, OverSummaryFact>();
      let runsSinceLastWicket = 0;

      for (const b of currentBalls) {
        const entry = overMap.get(b.overNumber) ?? {
          overNumber: b.overNumber,
          runs: 0,
          wickets: 0,
        };
        entry.runs += b.totalRuns;
        if (b.isWicket) {
          entry.wickets += 1;
          runsSinceLastWicket = 0;
        } else {
          runsSinceLastWicket += b.totalRuns;
        }
        overMap.set(b.overNumber, entry);
      }

      const overs = Array.from(overMap.values()).sort((a, b) => a.overNumber - b.overNumber);
      lastOver = overs.at(-1) ?? null;
      highestScoringOver = overs.reduce((best, cur) => (cur.runs > best.runs ? cur : best));
      currentPartnershipRuns = runsSinceLastWicket;
    }

    const latestBall = currentBalls.length > 0 ? currentBalls[currentBalls.length - 1] : null;
    const notOutBatters = currentInningsBoard
      ? currentInningsBoard.batters.filter((b) => !b.isOut)
      : [];

    const currentStriker = latestBall
      ? (notOutBatters.find((b) => b.batter === latestBall.batter) ?? notOutBatters[0] ?? null)
      : (notOutBatters[0] ?? null);
    const currentNonStriker = latestBall
      ? (notOutBatters.find(
          (b) => b.batter !== currentStriker?.batter && b.batter === latestBall.nonStriker,
        ) ??
        notOutBatters.find((b) => b.batter !== currentStriker?.batter) ??
        null)
      : (notOutBatters[1] ?? null);
    const currentBowler =
      latestBall && currentInningsBoard
        ? (currentInningsBoard.bowlers.find((bw) => bw.bowler === latestBall.bowler) ?? null)
        : null;

    const toNames = (raw: unknown): string[] =>
      Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];

    return {
      matchId: match.id,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      venue: match.venue,
      teamAPlayers: toNames(match.teamAPlayers),
      teamBPlayers: toNames(match.teamBPlayers),
      status: match.status,
      currentInnings: match.currentInnings,
      oversPerInnings: match.oversPerInnings,
      totalBallsRecorded: allBalls.length,
      currentInningsBoard,
      allInningsBoards: scoreboard.innings,
      topScorer,
      topWicketTaker,
      targetToWin,
      runsNeededToWin,
      highestScoringOver,
      lastOver,
      currentPartnershipRuns,
      currentStriker,
      currentNonStriker,
      currentBowler,
    };
  }
}

export const matchStatisticsService = new MatchStatisticsService();
