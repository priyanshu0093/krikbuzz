import type { NextFunction, Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const REDIS_RATE_LIMIT_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local pttl = redis.call("PTTL", KEYS[1])
return { current, pttl }
`;

export class UserSlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private redisClient: Redis | null = null;
  private violations = 0;

  setRedisClient(client: Redis | null): void {
    this.redisClient = client;
  }

  getViolationsCount(): number {
    return this.violations;
  }

  resetMemoryBuckets(): void {
    this.buckets.clear();
  }

  async check(
    userId: string,
    maxRequests = env.CHAT_RATE_LIMIT_MAX,
    windowMs = env.CHAT_RATE_LIMIT_WINDOW_MS,
  ): Promise<RateLimitCheckResult> {
    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const key = `krikbuzz:ratelimit:chat:${userId}`;
        const raw = (await this.redisClient.eval(
          REDIS_RATE_LIMIT_SCRIPT,
          1,
          key,
          String(windowMs),
        )) as [number, number];

        const count = Number(raw[0]);
        const pttl = Math.max(0, Number(raw[1]));
        const allowed = count <= maxRequests;
        if (!allowed) {
          this.violations += 1;
        }
        return {
          allowed,
          remaining: Math.max(0, maxRequests - count),
          retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
        };
      } catch (err) {
        logger.warn({ err }, 'Redis chat rate limit failed; falling back to in-memory limiter');
      }
    }

    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(userId) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxRequests) {
      this.violations += 1;
      const oldest = timestamps[0] ?? now;
      const retryMs = Math.max(1, oldest + windowMs - now);
      this.buckets.set(userId, timestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)),
      };
    }

    timestamps.push(now);
    this.buckets.set(userId, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - timestamps.length),
      retryAfterSeconds: 0,
    };
  }
}

export const chatRateLimiterStore = new UserSlidingWindowLimiter();

export async function chatRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const result = await chatRateLimiterStore.check(req.user.id);
    res.setHeader('X-RateLimit-Limit', String(env.CHAT_RATE_LIMIT_MAX));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      logger.warn(
        { userId: req.user.id, retryAfterSeconds: result.retryAfterSeconds },
        'Chat rate limit exceeded',
      );
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: `Rate limit exceeded: maximum ${env.CHAT_RATE_LIMIT_MAX} messages per ${env.CHAT_RATE_LIMIT_WINDOW_MS / 1000} seconds`,
          retryAfterSeconds: result.retryAfterSeconds,
        },
      });
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}
