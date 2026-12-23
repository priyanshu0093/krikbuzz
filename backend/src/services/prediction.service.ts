import { Prisma, type Prediction, type PredictionBucket, type PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import { withTransaction, type PrismaTransactionClient } from '../database/transaction.js';
import { CACHE_KEYS, redisCache } from '../redis/redisCache.js';
import {
  inningsRepository,
  matchRepository,
  predictionRepository,
  type LeaderboardEntry,
  type LeaderboardPage,
} from '../repositories/index.js';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  calculatePredictionPoints,
  determineBucket,
  formatPredictionBucket,
  parsePredictionBucket,
  type BucketLabel,
} from './predictionScoring.service.js';

export interface SubmitPredictionInput {
  userId: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: BucketLabel;
}

export interface SerializedPrediction {
  id: string;
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: BucketLabel;
  points: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface OverSettlementResult {
  alreadySettled: boolean;
  settledCount: number;
  actualRuns?: number;
  winningBucket?: PredictionBucket;
}

export interface LeaderboardUpdateEvent {
  type: 'leaderboard';
  matchId: string;
  updatedAt: string;
  leaderboard: LeaderboardEntry[];
}

export function serializePrediction(p: Prediction): SerializedPrediction {
  return {
    id: p.id,
    userId: p.userId,
    matchId: p.matchId,
    innings: p.inningsNumber,
    over: p.overNumber,
    bucket: formatPredictionBucket(p.bucket),
    points: p.points,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export class PredictionService {
  private getDb(client?: PrismaClient): PrismaClient {
    return client ?? getPrismaClient();
  }

  async submitPrediction(
    input: SubmitPredictionInput,
    client?: PrismaClient,
  ): Promise<SerializedPrediction> {
    const db = this.getDb(client);
    const bucketEnum = parsePredictionBucket(input.bucket);

    return withTransaction(
      async (tx) => {
        // Lock match row in share mode so over start/ball insertion cannot race with submission
        const matchRows = await tx.$queryRaw<
          Array<{ id: string; status: string; overs_per_innings: number }>
        >`
          SELECT "id", "status", "overs_per_innings"
          FROM "matches"
          WHERE "id" = ${input.matchId}
          FOR SHARE
        `;
        const match = matchRows[0];
        if (!match) {
          throw new NotFoundError(`Match not found: ${input.matchId}`);
        }

        if (match.status !== 'LIVE') {
          throw new UnprocessableEntityError(
            `Predictions are only accepted for LIVE matches (current status: ${match.status})`,
          );
        }

        if (input.overNumber < 0 || input.overNumber >= match.overs_per_innings) {
          throw new UnprocessableEntityError(
            `Invalid over ${input.overNumber}: must be between 0 and ${match.overs_per_innings - 1}`,
          );
        }

        const innings = await inningsRepository.findByMatchAndNumber(
          input.matchId,
          input.inningsNumber,
          tx,
        );
        if (!innings) {
          throw new UnprocessableEntityError(
            `Innings ${input.inningsNumber} does not exist for match '${input.matchId}'`,
          );
        }

        if (innings.status === 'COMPLETED') {
          throw new UnprocessableEntityError(
            `Innings ${input.inningsNumber} is already completed`,
          );
        }

        const currentOver = Math.floor(innings.legalBalls / 6);
        if (input.overNumber < currentOver) {
          throw new UnprocessableEntityError(
            `Over ${input.overNumber} has already completed`,
          );
        }

        const existingBallInOver = await tx.ball.findFirst({
          where: {
            matchId: input.matchId,
            inningsId: innings.id,
            overNumber: input.overNumber,
          },
          select: { id: true },
        });
        if (existingBallInOver) {
          throw new UnprocessableEntityError(
            `Over ${input.overNumber} has already started; predictions are locked`,
          );
        }

        const existingSettlement = await tx.predictionSettlement.findUnique({
          where: {
            matchId_inningsNumber_overNumber: {
              matchId: input.matchId,
              inningsNumber: input.inningsNumber,
              overNumber: input.overNumber,
            },
          },
          select: { id: true },
        });
        if (existingSettlement) {
          throw new UnprocessableEntityError(
            `Over ${input.overNumber} has already been settled`,
          );
        }

        try {
          const created = await predictionRepository.create(
            {
              userId: input.userId,
              matchId: input.matchId,
              inningsNumber: input.inningsNumber,
              overNumber: input.overNumber,
              bucket: bucketEnum,
            },
            tx,
          );
          return serializePrediction(created);
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            throw new ConflictError(
              `You have already submitted a prediction for innings ${input.inningsNumber}, over ${input.overNumber}`,
            );
          }
          throw err;
        }
      },
      undefined,
      db,
    );
  }

  async settleOverInTransaction(
    matchId: string,
    inningsId: string,
    inningsNumber: number,
    overNumber: number,
    tx: PrismaTransactionClient,
  ): Promise<OverSettlementResult> {
    const existingSettlement = await tx.predictionSettlement.findUnique({
      where: {
        matchId_inningsNumber_overNumber: {
          matchId,
          inningsNumber,
          overNumber,
        },
      },
    });

    if (existingSettlement) {
      return { alreadySettled: true, settledCount: 0 };
    }

    const ballsInOver = await tx.ball.findMany({
      where: {
        matchId,
        inningsId,
        overNumber,
      },
      select: {
        runs: true,
        extras: true,
        secondaryExtras: true,
      },
    });

    const actualRuns = ballsInOver.reduce(
      (sum, b) => sum + b.runs + b.extras + b.secondaryExtras,
      0,
    );
    const winningBucket = determineBucket(actualRuns);

    try {
      await tx.predictionSettlement.create({
        data: {
          matchId,
          inningsNumber,
          overNumber,
          actualRuns,
          winningBucket,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { alreadySettled: true, settledCount: 0 };
      }
      throw err;
    }

    const unscored = await predictionRepository.findUnscoredForOver(
      matchId,
      inningsNumber,
      overNumber,
      tx,
    );

    for (const prediction of unscored) {
      const points = calculatePredictionPoints(prediction.bucket, winningBucket);
      await tx.prediction.update({
        where: { id: prediction.id },
        data: {
          points,
          status: 'SCORED',
        },
      });
    }

    logger.info(
      {
        matchId,
        inningsNumber,
        overNumber,
        actualRuns,
        winningBucket,
        settledCount: unscored.length,
      },
      'Over predictions settled',
    );

    return {
      alreadySettled: false,
      settledCount: unscored.length,
      actualRuns,
      winningBucket,
    };
  }

  async settleUnsettledCompletedOvers(
    matchId: string,
    client?: PrismaClient,
  ): Promise<number> {
    const db = this.getDb(client);
    const inningsList = await inningsRepository.findByMatchId(matchId, db);
    let settledOvers = 0;

    for (const innings of inningsList) {
      const completedOverLimit =
        innings.status === 'COMPLETED'
          ? Math.ceil(innings.legalBalls / 6)
          : Math.floor(innings.legalBalls / 6);

      for (let overNum = 0; overNum < completedOverLimit; overNum++) {
        const result = await withTransaction(
          async (tx) =>
            this.settleOverInTransaction(matchId, innings.id, innings.inningsNumber, overNum, tx),
          undefined,
          db,
        );
        if (!result.alreadySettled) {
          settledOvers += 1;
        }
      }
    }

    return settledOvers;
  }

  async getLeaderboard(
    matchId: string,
    page = 1,
    limit = 50,
    client?: PrismaClient,
  ): Promise<LeaderboardPage> {
    if (!client) {
      const cached = await redisCache.get<LeaderboardPage>(
        CACHE_KEYS.matchLeaderboard(matchId, page, limit),
      );
      if (cached) {
        return cached;
      }
    }

    const db = this.getDb(client);
    const match = await matchRepository.findById(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const result = await predictionRepository.getLeaderboardByMatch(matchId, page, limit, db);
    if (!client) {
      await redisCache.set(CACHE_KEYS.matchLeaderboard(matchId, page, limit), result, 10);
    }
    return result;
  }

  async getUserPredictions(
    userId: string,
    matchId: string,
    client?: PrismaClient,
  ): Promise<SerializedPrediction[]> {
    const db = this.getDb(client);
    const match = await matchRepository.findById(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const rows = await predictionRepository.findByUserAndMatch(userId, matchId, db);
    return rows.map(serializePrediction);
  }

  async getMatchPredictions(
    matchId: string,
    page = 1,
    limit = 50,
    client?: PrismaClient,
  ) {
    const db = this.getDb(client);
    const match = await matchRepository.findById(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const result = await predictionRepository.findPublicByMatch(matchId, page, limit, db);
    return {
      predictions: result.predictions.map((p) => ({
        ...p,
        bucket: formatPredictionBucket(p.bucket),
        createdAt: p.createdAt.toISOString(),
      })),
      total: result.total,
      page: result.page,
      limit: result.limit,
    };
  }
}

export const predictionService = new PredictionService();
