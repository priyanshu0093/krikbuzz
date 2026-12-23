import type { Request, Response } from 'express';
import { aiQueueService } from '../ai/aiQueue.service.js';
import { chatModerationService } from '../ai/chatModeration.service.js';
import { env } from '../config/env.js';
import { checkDatabaseHealth } from '../database/prisma.js';
import { outboxPublisher } from '../events/outbox.service.js';
import { chatRateLimiterStore } from '../middleware/chatRateLimit.js';
import { redisCache } from '../redis/redisCache.js';
import { checkRedisHealth } from '../redis/redisClient.js';
import { simulatorLease } from '../redis/simulatorLease.js';
import { apiMetricsTracker } from '../utils/apiMetrics.js';

type RuntimeMetricsSource = {
  getWsMetrics: () => unknown;
  getRedisPublisher: () => import('ioredis').Redis | null;
  getRedisStatus: () => string;
};

let metricsSource: RuntimeMetricsSource | null = null;

export function registerRuntimeMetricsSource(source: RuntimeMetricsSource): void {
  metricsSource = source;
}

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({ status: 'ok' });
}

export async function getReadiness(_req: Request, res: Response): Promise<void> {
  const dbHealthy = env.DATABASE_URL ? await checkDatabaseHealth() : false;
  const redisPub = metricsSource?.getRedisPublisher() ?? null;
  const redisRequired = Boolean(env.REDIS_URL);
  const redisHealthy = redisRequired ? await checkRedisHealth(redisPub) : true;

  const ready = dbHealthy && redisHealthy;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    checks: {
      postgres: dbHealthy ? 'up' : 'down',
      redis: redisRequired ? (redisHealthy ? 'up' : 'down') : 'disabled',
    },
  });
}

export async function getMetrics(_req: Request, res: Response): Promise<void> {
  const memory = process.memoryUsage();
  let outboxPending = 0;
  if (env.DATABASE_URL) {
    try {
      outboxPending = await outboxPublisher.getPendingCount();
    } catch {
      outboxPending = -1;
    }
  }

  res.status(200).json({
    uptimeSeconds: Math.round(process.uptime()),
    memory: {
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
      heapTotalBytes: memory.heapTotal,
    },
    api: apiMetricsTracker.getSnapshot(),
    websocket: metricsSource?.getWsMetrics() ?? null,
    redisStatus: metricsSource?.getRedisStatus() ?? 'disabled',
    cache: redisCache.getMetrics(),
    simulatorLeaseRenewalFailures: simulatorLease.getRenewalFailures(),
    outboxPending,
    aiQueue: aiQueueService.getMetrics(),
    chatModeration: chatModerationService.getMetrics(),
    chatRateLimitViolations: chatRateLimiterStore.getViolationsCount(),
  });
}
