import { Prisma, type PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../database/prisma.js';
import type { BallEventPayload } from '../simulator/deliveryGenerator.js';
import { logger } from '../utils/logger.js';
import { aiCommentaryService } from './aiCommentary.service.js';

export interface AICommentaryEvent {
  type: 'ai_commentary';
  matchId: string;
  ballSeq: number;
  text: string;
}

export type AICommentaryListener = (event: AICommentaryEvent) => void;

interface QueuedCommentaryTask {
  ball: BallEventPayload;
  attempt: number;
  maxAttempts: number;
}

export class AIQueueService {
  private readonly pendingQueue: QueuedCommentaryTask[] = [];
  private readonly inFlightKeys = new Set<string>();
  private readonly listeners = new Set<AICommentaryListener>();
  private activeWorkers = 0;
  private failedCount = 0;
  private isStopped = false;
  private baseBackoffMs = 1000;

  getMetrics() {
    return {
      queueDepth: this.pendingQueue.length,
      activeWorkers: this.activeWorkers,
      failedCount: this.failedCount,
    };
  }

  setBaseBackoffMs(ms: number): void {
    this.baseBackoffMs = ms;
  }

  onCommentaryReady(listener: AICommentaryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitCommentaryReady(event: AICommentaryEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        logger.error({ err, matchId: event.matchId, ballSeq: event.ballSeq }, 'Commentary listener error');
      }
    }
  }

  async enqueueBallCommentary(
    ball: BallEventPayload,
    client?: PrismaClient,
  ): Promise<{ enqueued: boolean }> {
    if (ball.matchId.startsWith('sim-') || ball.matchId === 'other-match') {
      return { enqueued: false };
    }
    const key = `${ball.matchId}:${ball.seq}`;
    if (this.inFlightKeys.has(key)) {
      return { enqueued: false };
    }

    const db = client ?? getPrismaClient();
    const idempotencyKey = `ai_commentary:${key}`;

    try {
      await db.$transaction(async (tx) => {
        await tx.aICommentary.create({
          data: {
            matchId: ball.matchId,
            ballSeq: ball.seq,
            text: '',
            model: aiCommentaryService.getModelName(),
            status: 'PENDING',
          },
        });

        await tx.backgroundJob.create({
          data: {
            type: 'ai_commentary',
            payload: ball as unknown as Prisma.InputJsonValue,
            status: 'PENDING',
            maxAttempts: env.AI_MAX_ATTEMPTS,
            idempotencyKey,
          },
        });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { enqueued: false };
      }
      throw err;
    }

    this.inFlightKeys.add(key);
    this.pendingQueue.push({
      ball,
      attempt: 0,
      maxAttempts: env.AI_MAX_ATTEMPTS,
    });
    this.drainQueue(client);
    return { enqueued: true };
  }

  async recoverPendingJobs(client?: PrismaClient): Promise<number> {
    const db = client ?? getPrismaClient();
    const jobs = await db.backgroundJob.findMany({
      where: {
        type: 'ai_commentary',
        status: { in: ['PENDING', 'PROCESSING'] },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    let recovered = 0;
    for (const job of jobs) {
      const ball = job.payload as unknown as BallEventPayload;
      const key = `${ball.matchId}:${ball.seq}`;
      if (this.inFlightKeys.has(key)) {
        continue;
      }
      this.inFlightKeys.add(key);
      this.pendingQueue.push({
        ball,
        attempt: job.attempts,
        maxAttempts: job.maxAttempts,
      });
      recovered += 1;
    }

    if (recovered > 0) {
      this.drainQueue(client);
    }
    return recovered;
  }

  stop(): void {
    this.isStopped = true;
    this.pendingQueue.length = 0;
    this.inFlightKeys.clear();
  }

  reset(): void {
    this.isStopped = false;
    this.pendingQueue.length = 0;
    this.inFlightKeys.clear();
  }

  private drainQueue(client?: PrismaClient): void {
    if (this.isStopped) {
      return;
    }

    while (
      this.activeWorkers < env.AI_QUEUE_CONCURRENCY &&
      this.pendingQueue.length > 0
    ) {
      const task = this.pendingQueue.shift();
      if (!task) {
        break;
      }
      this.activeWorkers += 1;
      void this.processTask(task, client).finally(() => {
        this.activeWorkers -= 1;
        this.drainQueue(client);
      });
    }
  }

  private async processTask(task: QueuedCommentaryTask, client?: PrismaClient): Promise<void> {
    const db = client ?? getPrismaClient();
    const { ball } = task;
    const key = `${ball.matchId}:${ball.seq}`;
    const idempotencyKey = `ai_commentary:${key}`;
    const nextAttempt = task.attempt + 1;

    try {
      await db.aICommentary.update({
        where: {
          matchId_ballSeq: {
            matchId: ball.matchId,
            ballSeq: ball.seq,
          },
        },
        data: {
          status: 'PROCESSING',
          attempts: nextAttempt,
        },
      });

      await db.backgroundJob.updateMany({
        where: { idempotencyKey },
        data: { status: 'PROCESSING', attempts: nextAttempt },
      });

      const text = await aiCommentaryService.generateForBall(ball);

      await db.$transaction(async (tx) => {
        await tx.aICommentary.update({
          where: {
            matchId_ballSeq: {
              matchId: ball.matchId,
              ballSeq: ball.seq,
            },
          },
          data: {
            text,
            status: 'COMPLETED',
            lastError: null,
          },
        });

        await tx.backgroundJob.updateMany({
          where: { idempotencyKey },
          data: { status: 'COMPLETED', lastError: null },
        });
      });

      this.inFlightKeys.delete(key);
      this.emitCommentaryReady({
        type: 'ai_commentary',
        matchId: ball.matchId,
        ballSeq: ball.seq,
        text,
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown commentary error';
      const canRetry = nextAttempt < task.maxAttempts && !this.isStopped;

      if (canRetry) {
        const delayMs = this.baseBackoffMs * Math.pow(2, nextAttempt - 1);
        logger.warn(
          { matchId: ball.matchId, ballSeq: ball.seq, attempt: nextAttempt, delayMs, err: errorMsg },
          'AI commentary generation failed; scheduling retry',
        );

        await db.aICommentary.updateMany({
          where: { matchId: ball.matchId, ballSeq: ball.seq },
          data: { status: 'PENDING', lastError: errorMsg },
        });

        const retryTimer = setTimeout(() => {
          if (!this.isStopped) {
            this.pendingQueue.push({
              ball,
              attempt: nextAttempt,
              maxAttempts: task.maxAttempts,
            });
            this.drainQueue(client);
          }
        }, delayMs);
        retryTimer.unref();
      } else {
        this.failedCount += 1;
        this.inFlightKeys.delete(key);
        logger.error(
          { matchId: ball.matchId, ballSeq: ball.seq, attempts: nextAttempt, err: errorMsg },
          'AI commentary job permanently failed',
        );

        await db.$transaction(async (tx) => {
          await tx.aICommentary.updateMany({
            where: { matchId: ball.matchId, ballSeq: ball.seq },
            data: { status: 'FAILED', lastError: errorMsg },
          });
          await tx.backgroundJob.updateMany({
            where: { idempotencyKey },
            data: { status: 'FAILED', lastError: errorMsg },
          });
        });
      }
    }
  }
}

export const aiQueueService = new AIQueueService();
