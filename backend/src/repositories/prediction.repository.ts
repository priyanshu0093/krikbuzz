import type { Prediction, PredictionBucket } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface CreatePredictionInput {
  userId: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  totalPoints: number;
  correctPredictions: number;
  totalScoredPredictions: number;
  rank: number;
}

export interface LeaderboardPage {
  leaderboard: LeaderboardEntry[];
  total: number;
  page: number;
  limit: number;
}

interface RawLeaderboardRow {
  user_id: string;
  name: string;
  total_points: bigint | number;
  correct_predictions: bigint | number;
  total_scored_predictions: bigint | number;
}

export class PredictionRepository {
  async create(input: CreatePredictionInput, db: DbClient = getPrismaClient()): Promise<Prediction> {
    return db.prediction.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        inningsNumber: input.inningsNumber,
        overNumber: input.overNumber,
        bucket: input.bucket,
        status: 'OPEN',
      },
    });
  }

  async findByUserAndMatch(
    userId: string,
    matchId: string,
    db: DbClient = getPrismaClient(),
  ): Promise<Prediction[]> {
    return db.prediction.findMany({
      where: { userId, matchId },
      orderBy: [{ inningsNumber: 'asc' }, { overNumber: 'asc' }],
    });
  }

  async findPublicByMatch(
    matchId: string,
    page = 1,
    limit = 50,
    db: DbClient = getPrismaClient(),
  ) {
    const skip = (page - 1) * limit;
    const [predictions, total] = await Promise.all([
      db.prediction.findMany({
        where: { matchId },
        select: {
          id: true,
          userId: true,
          matchId: true,
          inningsNumber: true,
          overNumber: true,
          bucket: true,
          points: true,
          status: true,
          createdAt: true,
          user: {
            select: {
              name: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      db.prediction.count({ where: { matchId } }),
    ]);

    return {
      predictions: predictions.map((p) => ({
        id: p.id,
        userId: p.userId,
        userName: p.user.name,
        matchId: p.matchId,
        inningsNumber: p.inningsNumber,
        overNumber: p.overNumber,
        bucket: p.bucket,
        points: p.points,
        status: p.status,
        createdAt: p.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  async lockOpenForOver(
    matchId: string,
    inningsNumber: number,
    overNumber: number,
    db: DbClient = getPrismaClient(),
  ): Promise<number> {
    const res = await db.prediction.updateMany({
      where: {
        matchId,
        inningsNumber,
        overNumber,
        status: 'OPEN',
      },
      data: {
        status: 'LOCKED',
      },
    });
    return res.count;
  }

  async findUnscoredForOver(
    matchId: string,
    inningsNumber: number,
    overNumber: number,
    db: DbClient = getPrismaClient(),
  ): Promise<Prediction[]> {
    return db.prediction.findMany({
      where: {
        matchId,
        inningsNumber,
        overNumber,
        status: { in: ['OPEN', 'LOCKED'] },
      },
    });
  }

  async getLeaderboardByMatch(
    matchId: string,
    page = 1,
    limit = 50,
    db: DbClient = getPrismaClient(),
  ): Promise<LeaderboardPage> {
    const offset = (page - 1) * limit;

    const rows = await db.$queryRaw<RawLeaderboardRow[]>`
      SELECT
        p."user_id",
        u."name",
        COALESCE(SUM(p."points"), 0) AS "total_points",
        COUNT(*) FILTER (WHERE p."status" = 'SCORED' AND p."points" = 10) AS "correct_predictions",
        COUNT(*) FILTER (WHERE p."status" = 'SCORED') AS "total_scored_predictions"
      FROM "predictions" p
      INNER JOIN "users" u ON u."id" = p."user_id"
      WHERE p."match_id" = ${matchId}
      GROUP BY p."user_id", u."name"
      ORDER BY "total_points" DESC, "correct_predictions" DESC, p."user_id" ASC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const countRows = await db.$queryRaw<Array<{ total: bigint | number }>>`
      SELECT COUNT(DISTINCT "user_id") AS "total"
      FROM "predictions"
      WHERE "match_id" = ${matchId}
    `;

    const total = Number(countRows[0]?.total ?? 0);

    const leaderboard: LeaderboardEntry[] = rows.map((row, idx) => ({
      userId: row.user_id,
      name: row.name,
      totalPoints: Number(row.total_points),
      correctPredictions: Number(row.correct_predictions),
      totalScoredPredictions: Number(row.total_scored_predictions),
      rank: offset + idx + 1,
    }));

    return {
      leaderboard,
      total,
      page,
      limit,
    };
  }
}

export const predictionRepository = new PredictionRepository();
