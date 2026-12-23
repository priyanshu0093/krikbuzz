import type { Redis } from 'ioredis';
import { logger } from '../utils/logger.js';

export interface CacheMetrics {
  hits: number;
  misses: number;
  errors: number;
  hitRatio: number;
}

export const CACHE_KEYS = {
  matchDetails: (matchId: string) => `krikbuzz:cache:match:${matchId}:details`,
  matchScoreboard: (matchId: string) => `krikbuzz:cache:match:${matchId}:scoreboard`,
  matchLeaderboard: (matchId: string, page: number, limit: number) =>
    `krikbuzz:cache:match:${matchId}:leaderboard:p${page}:l${limit}`,
  matchLeaderboardPrefix: (matchId: string) => `krikbuzz:cache:match:${matchId}:leaderboard:`,
};

export class RedisCacheService {
  private client: Redis | null = null;
  private hits = 0;
  private misses = 0;
  private errors = 0;

  setClient(client: Redis | null): void {
    this.client = client;
  }

  getMetrics(): CacheMetrics {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      errors: this.errors,
      hitRatio: total === 0 ? 0 : Number((this.hits / total).toFixed(4)),
    };
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client || this.client.status !== 'ready') {
      return null;
    }

    try {
      const raw = await this.client.get(key);
      if (raw === null) {
        this.misses += 1;
        return null;
      }
      this.hits += 1;
      return JSON.parse(raw) as T;
    } catch (err) {
      this.errors += 1;
      logger.warn({ err, key }, 'Redis cache get failed; falling back to PostgreSQL');
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.client || this.client.status !== 'ready') {
      return;
    }

    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (err) {
      this.errors += 1;
      logger.warn({ err, key }, 'Redis cache set failed');
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.client || this.client.status !== 'ready' || keys.length === 0) {
      return;
    }

    try {
      await this.client.del(...keys);
    } catch (err) {
      this.errors += 1;
      logger.warn({ err, keys }, 'Redis cache del failed');
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    if (!this.client || this.client.status !== 'ready') {
      return;
    }

    try {
      const keys = await this.client.keys(`${prefix}*`);
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } catch (err) {
      this.errors += 1;
      logger.warn({ err, prefix }, 'Redis cache prefix invalidation failed');
    }
  }

  async invalidateMatch(matchId: string): Promise<void> {
    await Promise.all([
      this.del(CACHE_KEYS.matchDetails(matchId), CACHE_KEYS.matchScoreboard(matchId)),
      this.delByPrefix(CACHE_KEYS.matchLeaderboardPrefix(matchId)),
    ]);
  }
}

export const redisCache = new RedisCacheService();
