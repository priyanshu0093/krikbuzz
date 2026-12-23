import crypto from 'node:crypto';
import type { OutboxEvent, Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { PrismaTransactionClient } from '../database/transaction.js';
import { logger } from '../utils/logger.js';

export type OutboxEventType = 'ball' | 'leaderboard' | 'ai_commentary';

export async function enqueueOutboxEvent(
  tx: PrismaTransactionClient,
  input: {
    matchId: string;
    eventType: OutboxEventType;
    payload: unknown;
  },
): Promise<OutboxEvent> {
  return tx.outboxEvent.create({
    data: {
      matchId: input.matchId,
      eventType: input.eventType,
      payload: input.payload as Prisma.InputJsonValue,
      status: 'PENDING',
    },
  });
}

export type OutboxPublishHandler = (event: OutboxEvent) => Promise<void>;

export class OutboxPublisher {
  public readonly ownerId = crypto.randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private isDraining = false;
  private handler: OutboxPublishHandler | null = null;
  private client: PrismaClient | undefined;

  start(handler: OutboxPublishHandler, intervalMs = 1000, client?: PrismaClient): void {
    this.handler = handler;
    this.client = client;
    if (this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      void this.drain();
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.handler = null;
  }

  notifyNewEvents(): void {
    if (this.handler && !this.isDraining) {
      void this.drain();
    }
  }

  async drain(): Promise<number> {
    if (!this.handler || this.isDraining) {
      return 0;
    }

    this.isDraining = true;
    try {
      return await this.claimAndPublishBatch(this.handler, this.client);
    } catch (err) {
      logger.error({ err }, 'Outbox drain error');
      return 0;
    } finally {
      this.isDraining = false;
    }
  }

  async claimAndPublishBatch(
    handler: OutboxPublishHandler,
    client?: PrismaClient,
    batchSize = 50,
  ): Promise<number> {
    const db = client ?? getPrismaClient();

    const claimed = await db.$queryRaw<OutboxEvent[]>`
      UPDATE "outbox_events"
      SET
        "status" = 'PROCESSING',
        "lease_owner" = ${this.ownerId},
        "lease_until" = NOW() + INTERVAL '15 seconds',
        "attempts" = "attempts" + 1,
        "updated_at" = NOW()
      WHERE "id" IN (
        SELECT "id"
        FROM "outbox_events"
        WHERE (
          ("status" = 'PENDING' AND "next_attempt_at" <= NOW())
          OR ("status" = 'PROCESSING' AND "lease_until" < NOW())
        )
        ORDER BY "created_at" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${batchSize}
      )
      RETURNING *
    `;

    let publishedCount = 0;

    for (const row of claimed) {
      try {
        await handler(row);

        const updated = await db.outboxEvent.updateMany({
          where: {
            id: row.id,
            leaseOwner: this.ownerId,
            status: 'PROCESSING',
          },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date(),
            lastError: null,
          },
        });
        if (updated.count > 0) {
          publishedCount += 1;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Outbox publish error';
        const exhausted = row.attempts >= row.maxAttempts;

        if (exhausted) {
          logger.error({ err, outboxId: row.id, matchId: row.matchId }, 'Outbox event dead-lettered');
          await db.outboxEvent.updateMany({
            where: {
              id: row.id,
              leaseOwner: this.ownerId,
              status: 'PROCESSING',
            },
            data: {
              status: 'FAILED',
              lastError: msg,
            },
          });
        } else {
          const backoffMs = Math.min(30_000, 500 * Math.pow(2, row.attempts - 1));
          logger.warn(
            { outboxId: row.id, matchId: row.matchId, attempt: row.attempts, backoffMs },
            'Outbox publish failed; scheduling retry',
          );
          await db.outboxEvent.updateMany({
            where: {
              id: row.id,
              leaseOwner: this.ownerId,
              status: 'PROCESSING',
            },
            data: {
              status: 'PENDING',
              nextAttemptAt: new Date(Date.now() + backoffMs),
              lastError: msg,
            },
          });
        }
      }
    }

    return publishedCount;
  }

  async getPendingCount(client?: PrismaClient): Promise<number> {
    const db = client ?? getPrismaClient();
    return db.outboxEvent.count({
      where: { status: { in: ['PENDING', 'PROCESSING'] } },
    });
  }
}

export const outboxPublisher = new OutboxPublisher();
