import type { Request, Response } from 'express';
import { aiQueueService } from '../ai/aiQueue.service.js';
import { chatModerationService } from '../ai/chatModeration.service.js';
import { env, isRedisEnabled } from '../config/env.js';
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
  const redisStatus = metricsSource?.getRedisStatus();
  const redisEnabled = isRedisEnabled() || Boolean(redisPub) || redisStatus === 'unavailable';
  const redisHealthy = redisEnabled ? await checkRedisHealth(redisPub) : true;

  const redisCheck: 'connected' | 'disabled' | 'unavailable' = !redisEnabled
    ? 'disabled'
    : redisHealthy
      ? 'connected'
      : 'unavailable';

  const status: 'ready' | 'degraded' | 'not_ready' = !dbHealthy
    ? 'not_ready'
    : redisCheck === 'unavailable'
      ? 'degraded'
      : 'ready';

  res.status(dbHealthy ? 200 : 503).json({
    status,
    checks: {
      postgres: dbHealthy ? 'up' : 'down',
      redis: redisCheck,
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
