import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import { withTransaction, type PrismaTransactionClient } from '../database/transaction.js';
import { enqueueOutboxEvent } from '../events/outbox.service.js';
import { redisCache } from '../redis/redisCache.js';
import { matchService } from '../services/match.service.js';
import {
  ballRepository,
  inningsRepository,
  matchRepository,
  predictionRepository,
} from '../repositories/index.js';
import {
  predictionService,
  type LeaderboardUpdateEvent,
} from '../services/prediction.service.js';
import { ConflictError, NotFoundError, UnprocessableEntityError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  generateDelivery,
  type BallEventPayload,
  type DeliveryWeights,
} from './deliveryGenerator.js';

export class StaleSimulatorError extends ConflictError {
  constructor(matchId: string, fenceToken: number) {
    super(`Stale simulator fence token ${fenceToken} for match '${matchId}'`);
  }
}

export interface SimulateDeliveryResult {
  event: BallEventPayload | null;
  leaderboardEvent: LeaderboardUpdateEvent | null;
  overCompleted: boolean;
  inningsCompleted: boolean;
  matchCompleted: boolean;
}

export async function allocateNextBallSeq(
  matchId: string,
  tx: PrismaTransactionClient,
  fenceToken?: number | null,
): Promise<number> {
  const rows =
    fenceToken !== undefined && fenceToken !== null
      ? await tx.$queryRaw<Array<{ allocated_seq: number }>>`
          UPDATE "matches"
          SET "next_ball_seq" = "next_ball_seq" + 1, "updated_at" = NOW()
          WHERE "id" = ${matchId} AND "simulator_fence_token" = ${fenceToken}
          RETURNING ("next_ball_seq" - 1) AS "allocated_seq"
        `
      : await tx.$queryRaw<Array<{ allocated_seq: number }>>`
          UPDATE "matches"
          SET "next_ball_seq" = "next_ball_seq" + 1, "updated_at" = NOW()
          WHERE "id" = ${matchId}
          RETURNING ("next_ball_seq" - 1) AS "allocated_seq"
        `;

  const row = rows[0];
  if (!row) {
    if (fenceToken !== undefined && fenceToken !== null) {
      throw new StaleSimulatorError(matchId, fenceToken);
    }
    throw new NotFoundError(`Match not found during sequence allocation: ${matchId}`);
  }

  logger.debug({ matchId, seq: row.allocated_seq }, 'Sequence allocated');
  return row.allocated_seq;
}

export async function simulateSingleDelivery(
  matchId: string,
  options: {
    client?: PrismaClient;
    weights?: DeliveryWeights;
    rng?: () => number;
    fenceToken?: number | null;
    enqueueOutbox?: boolean;
  } = {},
): Promise<SimulateDeliveryResult> {
  const db = options.client ?? getPrismaClient();

  return withTransaction(
    async (tx) => {
      // Serialize concurrent delivery ticks per match row to prevent overruns
      await tx.$queryRaw`
        SELECT "id" FROM "matches" WHERE "id" = ${matchId} FOR UPDATE
      `;

      const match = await matchRepository.findById(matchId, tx);
      if (!match) {
        throw new NotFoundError(`Match not found: ${matchId}`);
      }

      if (match.status !== 'LIVE') {
        throw new UnprocessableEntityError(
          `Cannot simulate delivery when match status is ${match.status}`,
        );
      }

      const innings = await inningsRepository.findByMatchAndNumber(
        matchId,
        match.currentInnings,
        tx,
      );
      if (!innings) {
        throw new UnprocessableEntityError(
          `Current innings ${match.currentInnings} not found for match ${matchId}`,
        );
      }

      if (innings.status !== 'IN_PROGRESS') {
        throw new UnprocessableEntityError(
          `Cannot simulate delivery when innings ${innings.inningsNumber} status is ${innings.status}`,
        );
      }

      const maxLegalBalls = match.oversPerInnings * 6;
      if (innings.legalBalls >= maxLegalBalls || innings.totalWickets >= 10) {
        const transition = await handleInningsCompletion(match.id, innings.id, match.currentInnings, tx);
        return {
          event: null,
          leaderboardEvent: null,
          overCompleted: false,
          inningsCompleted: true,
          matchCompleted: transition.matchCompleted,
        };
      }

      const seq = await allocateNextBallSeq(matchId, tx, options.fenceToken);
      const currentOver = Math.floor(innings.legalBalls / 6);

      // Lock any OPEN predictions for the target over before its delivery is generated
      await predictionRepository.lockOpenForOver(
        matchId,
        innings.inningsNumber,
        currentOver,
        tx,
      );

      const generated = generateDelivery(match, innings, {
        ...(options.weights ? { weights: options.weights } : {}),
        ...(options.rng ? { rng: options.rng } : {}),
      });

      logger.debug(
        {
          matchId,
          seq,
          outcome: generated.outcome,
          overNumber: generated.overNumber,
          ballNumber: generated.ballNumber,
        },
        'Delivery generated',
      );

      const persistedBall = await ballRepository.create(
        {
          matchId,
          inningsId: innings.id,
          seq,
          overNumber: generated.overNumber,
          ballNumber: generated.ballNumber,
          batter: generated.batter,
          nonStriker: generated.nonStriker,
          bowler: generated.bowler,
          runs: generated.runs,
          extras: generated.extras,
          extraType: generated.extraType,
          isLegal: generated.isLegal,
          isWicket: generated.isWicket,
          wicketType: generated.wicketType,
          dismissedPlayer: generated.dismissedPlayer,
          commentary: generated.commentary,
        },
        tx,
      );

      const updatedInnings = await inningsRepository.recalculateFromBalls(innings.id, tx);

      logger.info(
        {
          matchId,
          seq: persistedBall.seq,
          inningsNumber: innings.inningsNumber,
          totalRuns: updatedInnings.totalRuns,
          totalWickets: updatedInnings.totalWickets,
          legalBalls: updatedInnings.legalBalls,
        },
        'Delivery persisted',
      );

      const overCompleted =
        generated.isLegal &&
        updatedInnings.legalBalls > 0 &&
        updatedInnings.legalBalls % 6 === 0;

      if (overCompleted) {
        logger.info(
          {
            matchId,
            inningsNumber: innings.inningsNumber,
            completedOver: Math.floor(updatedInnings.legalBalls / 6),
          },
          'Over completed',
        );
      }

      let inningsCompleted = false;
      let matchCompleted = false;

      if (updatedInnings.legalBalls >= maxLegalBalls || updatedInnings.totalWickets >= 10) {
        inningsCompleted = true;
        const transition = await handleInningsCompletion(
          matchId,
          innings.id,
          innings.inningsNumber,
          tx,
        );
        matchCompleted = transition.matchCompleted;
      }

      let leaderboardEvent: LeaderboardUpdateEvent | null = null;
      if (overCompleted || inningsCompleted) {
        const settlement = await predictionService.settleOverInTransaction(
          matchId,
          innings.id,
          innings.inningsNumber,
          generated.overNumber,
          tx,
        );
        if (!settlement.alreadySettled && settlement.settledCount > 0) {
          const leaderboardPage = await predictionRepository.getLeaderboardByMatch(
            matchId,
            1,
            50,
            tx,
          );
          leaderboardEvent = {
            type: 'leaderboard',
            matchId,
            updatedAt: new Date().toISOString(),
            leaderboard: leaderboardPage.leaderboard,
          };
        }
      }

      const event: BallEventPayload = {
        type: 'ball',
        seq: persistedBall.seq,
        matchId: persistedBall.matchId,
        inningsNumber: innings.inningsNumber,
        overNumber: persistedBall.overNumber,
        ballNumber: persistedBall.ballNumber,
        batter: persistedBall.batter,
        nonStriker: persistedBall.nonStriker,
        bowler: persistedBall.bowler,
        runs: persistedBall.runs,
        extras: persistedBall.extras,
        extraType: persistedBall.extraType,
        totalRuns: persistedBall.totalRuns,
        isLegal: persistedBall.isLegal,
        isWicket: persistedBall.isWicket,
        wicketType: persistedBall.wicketType,
        dismissedPlayer: persistedBall.dismissedPlayer,
        commentary: persistedBall.commentary,
        createdAt: persistedBall.createdAt.toISOString(),
      };

      if (options.enqueueOutbox) {
        await enqueueOutboxEvent(tx, {
          matchId,
          eventType: 'ball',
          payload: event,
        });
        if (leaderboardEvent) {
          await enqueueOutboxEvent(tx, {
            matchId,
            eventType: 'leaderboard',
            payload: leaderboardEvent,
          });
        }
      }

      return {
        event,
        leaderboardEvent,
        overCompleted,
        inningsCompleted,
        matchCompleted,
      };
    },
    undefined,
    db,
  ).then(async (result) => {
    matchService.invalidateMatchCaches(matchId);
    await redisCache.invalidateMatch(matchId);
    return result;
  });
}

async function handleInningsCompletion(
  matchId: string,
  inningsId: string,
  inningsNumber: number,
  tx: PrismaTransactionClient,
): Promise<{ matchCompleted: boolean }> {
  await tx.innings.update({
    where: { id: inningsId },
    data: { status: 'COMPLETED' },
  });

  logger.info({ matchId, inningsNumber }, 'Innings completed');

  const nextInnings = await inningsRepository.findByMatchAndNumber(
    matchId,
    inningsNumber + 1,
    tx,
  );

  if (nextInnings && nextInnings.status !== 'COMPLETED') {
    await tx.innings.update({
      where: { id: nextInnings.id },
      data: { status: 'IN_PROGRESS' },
    });
    await tx.match.update({
      where: { id: matchId },
      data: { currentInnings: nextInnings.inningsNumber },
    });
    logger.info(
      { matchId, nextInningsNumber: nextInnings.inningsNumber },
      'Transitioned to next innings',
    );
    return { matchCompleted: false };
  }

  await tx.match.update({
    where: { id: matchId },
    data: { status: 'COMPLETED' },
  });
  logger.info({ matchId }, 'Match completed');
  return { matchCompleted: true };
}
