import type { Ball, ExtraType, WicketType } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface CreateBallInput {
  matchId: string;
  inningsId: string;
  seq: number;
  overNumber: number;
  ballNumber: number;
  batter: string;
  nonStriker?: string | null;
  bowler: string;
  runs?: number;
  extras?: number;
  extraType?: ExtraType;
  secondaryExtras?: number;
  secondaryExtraType?: ExtraType | null;
  isLegal?: boolean;
  isWicket?: boolean;
  wicketType?: WicketType | null;
  dismissedPlayer?: string | null;
  commentary?: string | null;
}

export class BallRepository {
  async findByMatchSinceSeq(
    matchId: string,
    sinceSeq: number,
    limit = 200,
    db: DbClient = getPrismaClient(),
  ): Promise<Ball[]> {
    return db.ball.findMany({
      where: {
        matchId,
        seq: { gt: sinceSeq },
      },
      orderBy: { seq: 'asc' },
      take: limit,
    });
  }

  async findByInnings(
    matchId: string,
    inningsId: string,
    db: DbClient = getPrismaClient(),
  ): Promise<Ball[]> {
    return db.ball.findMany({
      where: { matchId, inningsId },
      orderBy: { seq: 'asc' },
    });
  }

  async findAllByMatch(matchId: string, db: DbClient = getPrismaClient()): Promise<Ball[]> {
    return db.ball.findMany({
      where: { matchId },
      orderBy: { seq: 'asc' },
    });
  }

  async getLatestSeq(matchId: string, db: DbClient = getPrismaClient()): Promise<number> {
    const latest = await db.ball.findFirst({
      where: { matchId },
      orderBy: { seq: 'desc' },
      select: { seq: true },
    });
    return latest?.seq ?? 0;
  }

  async create(input: CreateBallInput, db: DbClient = getPrismaClient()): Promise<Ball> {
    const runs = input.runs ?? 0;
    const extras = input.extras ?? 0;
    const secondaryExtras = input.secondaryExtras ?? 0;
    const totalRuns = runs + extras + secondaryExtras;

    return db.ball.create({
      data: {
        matchId: input.matchId,
        inningsId: input.inningsId,
        seq: input.seq,
        overNumber: input.overNumber,
        ballNumber: input.ballNumber,
        batter: input.batter,
        nonStriker: input.nonStriker ?? null,
        bowler: input.bowler,
        runs,
        extras,
        extraType: input.extraType ?? 'NONE',
        secondaryExtras,
        secondaryExtraType: input.secondaryExtraType ?? null,
        totalRuns,
        isLegal: input.isLegal ?? true,
        isWicket: input.isWicket ?? false,
        wicketType: input.wicketType ?? null,
        dismissedPlayer: input.dismissedPlayer ?? null,
        commentary: input.commentary ?? null,
      },
    });
  }
}

export const ballRepository = new BallRepository();
