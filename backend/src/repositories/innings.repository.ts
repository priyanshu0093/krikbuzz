import type { Innings, InningsStatus } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface UpsertInningsInput {
  matchId: string;
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  status?: InningsStatus;
}

export function formatOversFromLegalBalls(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const remainingBalls = legalBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

export class InningsRepository {
  async findByMatchAndNumber(
    matchId: string,
    inningsNumber: number,
    db: DbClient = getPrismaClient(),
  ): Promise<Innings | null> {
    return db.innings.findUnique({
      where: {
        matchId_inningsNumber: { matchId, inningsNumber },
      },
    });
  }

  async findByMatchId(matchId: string, db: DbClient = getPrismaClient()): Promise<Innings[]> {
    return db.innings.findMany({
      where: { matchId },
      orderBy: { inningsNumber: 'asc' },
    });
  }

  async upsert(input: UpsertInningsInput, db: DbClient = getPrismaClient()): Promise<Innings> {
    return db.innings.upsert({
      where: {
        matchId_inningsNumber: {
          matchId: input.matchId,
          inningsNumber: input.inningsNumber,
        },
      },
      create: {
        matchId: input.matchId,
        inningsNumber: input.inningsNumber,
        battingTeam: input.battingTeam,
        bowlingTeam: input.bowlingTeam,
        status: input.status ?? 'NOT_STARTED',
      },
      update: {
        battingTeam: input.battingTeam,
        bowlingTeam: input.bowlingTeam,
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
  }

  /**
   * Reconstructs innings scoreboard totals directly from persisted Ball records
   * so derived totals never drift from the underlying event log.
   */
  async recalculateFromBalls(
    inningsId: string,
    db: DbClient = getPrismaClient(),
  ): Promise<Innings> {
    const balls = await db.ball.findMany({
      where: { inningsId },
      select: {
        runs: true,
        extras: true,
        secondaryExtras: true,
        isLegal: true,
        isWicket: true,
      },
    });

    let totalRuns = 0;
    let totalWickets = 0;
    let legalBalls = 0;
    let extras = 0;

    for (const ball of balls) {
      const deliveryExtras = ball.extras + ball.secondaryExtras;
      totalRuns += ball.runs + deliveryExtras;
      extras += deliveryExtras;
      if (ball.isLegal) {
        legalBalls += 1;
      }
      if (ball.isWicket) {
        totalWickets += 1;
      }
    }

    return db.innings.update({
      where: { id: inningsId },
      data: {
        totalRuns,
        totalWickets,
        legalBalls,
        extras,
      },
    });
  }
}

export const inningsRepository = new InningsRepository();
