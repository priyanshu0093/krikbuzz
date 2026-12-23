import { Redis } from 'ioredis';
import { logger } from '../utils/logger.js';

export function createRedisConnection(redisUrl: string, role: string): Redis {
  const client = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: role === 'subscriber' ? null : 3,
    retryStrategy: (times: number) => Math.min(times * 250, 5000),
  });

  client.on('error', (err) => {
    logger.error({ err, role }, 'Redis connection error');
  });

  client.on('reconnecting', () => {
    logger.warn({ role }, 'Redis client reconnecting');
  });

  client.on('ready', () => {
    logger.info({ role }, 'Redis client ready');
  });

  return client;
}

export async function checkRedisHealth(client: Redis | null): Promise<boolean> {
  if (!client || client.status !== 'ready') {
    return false;
  }
  try {
    const res = await client.ping();
    return res === 'PONG';
  } catch (err) {
    logger.warn({ err }, 'Redis health check failed');
    return false;
  }
}

export async function disconnectRedisClient(client: Redis | null): Promise<void> {
  if (!client) {
    return;
  }
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
}
