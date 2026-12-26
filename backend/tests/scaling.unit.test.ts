import http from 'node:http';
import type { Match, OutboxEvent, PrismaClient, User } from '@prisma/client';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { env } from '../src/config/env.js';
import { registerRuntimeMetricsSource } from '../src/controllers/health.controller.js';
import { OutboxPublisher } from '../src/events/outbox.service.js';
import { RedisCacheService } from '../src/redis/redisCache.js';
import { DistributedSimulatorLease } from '../src/redis/simulatorLease.js';
import { ballRepository, matchRepository, userRepository } from '../src/repositories/index.js';
import type { BallEventPayload } from '../src/simulator/deliveryGenerator.js';
import { allocateNextBallSeq, StaleSimulatorError } from '../src/simulator/matchSimulator.js';
import { attachWebSocketServer } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'scaling-unit-test-jwt-secret-32-characters';

function makeUser(id = 'fan-1'): User {
  return {
    id,
    name: 'Scaling Fan',
    email: `${id}@example.com`,
    passwordHash: 'hash',
    role: 'FAN',
    avatarUrl: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeMatch(): Match {
  return {
    id: 'demo',
    title: 'Demo',
    description: null,
    teamA: 'India',
    teamB: 'Australia',
    teamAPlayers: null,
    teamBPlayers: null,
    status: 'LIVE',
    currentInnings: 1,
    nextBallSeq: 1,
    simulatorOwner: null,
    simulatorFenceToken: 0,
    venue: null,
    startTime: null,
    oversPerInnings: 20,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeBallEvent(seq: number): BallEventPayload {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    inningsNumber: 1,
    overNumber: 0,
    ballNumber: 1,
    batter: 'Rohit',
    nonStriker: 'Virat',
    bowler: 'Starc',
    runs: 4,
    extras: 0,
    extraType: 'NONE',
    totalRuns: 4,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    commentary: 'FOUR!',
    createdAt: new Date().toISOString(),
  };
}

describe('Distributed Scaling, Outbox, Fencing & Cache (Unit)', () => {
  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles Redis cache outage gracefully and tracks hit/miss/error metrics', async () => {
    const cache = new RedisCacheService();

    // No client -> falls back cleanly
    expect(await cache.get('krikbuzz:cache:match:demo:scoreboard')).toBeNull();

    const failingRedis = {
      status: 'ready',
      get: vi.fn().mockRejectedValue(new Error('Redis ECONNREFUSED')),
      set: vi.fn().mockRejectedValue(new Error('Redis ECONNREFUSED')),
      del: vi.fn().mockRejectedValue(new Error('Redis ECONNREFUSED')),
    } as unknown as Redis;

    cache.setClient(failingRedis);
    expect(await cache.get('krikbuzz:cache:match:demo:scoreboard')).toBeNull();
    await cache.set('krikbuzz:cache:match:demo:scoreboard', { ok: true }, 5);
    expect(cache.getMetrics().errors).toBe(2);

    const healthyRedis = {
      status: 'ready',
      get: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(JSON.stringify({ runs: 10 })),
      set: vi.fn().mockResolvedValue('OK'),
      del: vi.fn().mockResolvedValue(1),
      keys: vi.fn().mockResolvedValue([]),
    } as unknown as Redis;

    cache.setClient(healthyRedis);
    expect(await cache.get('k1')).toBeNull();
    expect(await cache.get<{ runs: number }>('k1')).toEqual({ runs: 10 });
    await cache.invalidateMatch('demo');
    expect(cache.getMetrics().hits).toBe(1);
    expect(cache.getMetrics().misses).toBe(1);
  });

  it('rejects stale simulator writes when PostgreSQL fencing token mismatches', async () => {
    const mockTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
    };

    await expect(allocateNextBallSeq('demo', mockTx as never, 1)).rejects.toThrow(
      StaleSimulatorError,
    );
  });

  it('tracks DistributedSimulatorLease renewal failures when ownership is lost', async () => {
    const lease = new DistributedSimulatorLease();
    const mockRedis = {
      status: 'ready',
      eval: vi
        .fn()
        .mockResolvedValueOnce([1, 42]) // acquire
        .mockResolvedValueOnce(0), // renew failed (ownership lost)
    } as unknown as Redis;

    lease.setClient(mockRedis);
    const acquired = await lease.acquire('demo', 'owner-a', 15_000);
    expect(acquired).toEqual({ acquired: true, ownerId: 'owner-a', fenceToken: 42 });

    const renewed = await lease.renew('demo', 'owner-a', 15_000);
    expect(renewed).toBe(false);
    expect(lease.getRenewalFailures()).toBe(1);
  });

  it('retries failed outbox events with exponential backoff and dead-letters after maxAttempts', async () => {
    const publisher = new OutboxPublisher();
    const updates: Array<{ status: string }> = [];

    const rowAttempt1: OutboxEvent = {
      id: 'ob-1',
      matchId: 'demo',
      eventType: 'ball',
      payload: makeBallEvent(1) as never,
      status: 'PROCESSING',
      attempts: 1,
      maxAttempts: 2,
      leaseOwner: publisher.ownerId,
      leaseUntil: new Date(),
      nextAttemptAt: new Date(),
      lastError: null,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const rowAttempt2: OutboxEvent = { ...rowAttempt1, attempts: 2 };

    const mockDb = {
      $queryRaw: vi.fn().mockResolvedValueOnce([rowAttempt1]).mockResolvedValueOnce([rowAttempt2]),
      outboxEvent: {
        updateMany: vi.fn().mockImplementation(async ({ data }: { data: { status: string } }) => {
          updates.push({ status: data.status });
          return { count: 1 };
        }),
      },
    } as unknown as PrismaClient;

    const failingHandler = vi.fn().mockRejectedValue(new Error('Redis down'));

    await publisher.claimAndPublishBatch(failingHandler, mockDb);
    await publisher.claimAndPublishBatch(failingHandler, mockDb);

    expect(updates.map((u) => u.status)).toEqual(['PENDING', 'FAILED']);
  });

  it('exposes /api/metrics (ADMIN only) and /api/health/ready endpoints', async () => {
    const app = createApp();
    const unauth = await request(app).get('/api/metrics');
    expect(unauth.status).toBe(401);

    vi.spyOn(userRepository, 'findById').mockResolvedValueOnce(makeUser('fan-1'));
    const fanToken = signAccessToken({ id: 'fan-1', role: 'FAN' });
    const fanRes = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);

    vi.spyOn(userRepository, 'findById').mockResolvedValueOnce({
      ...makeUser('admin-1'),
      role: 'ADMIN',
    });
    const adminToken = signAccessToken({ id: 'admin-1', role: 'ADMIN' });
    const metricsRes = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body).toHaveProperty('memory.rssBytes');
    expect(metricsRes.body).toHaveProperty('api.totalRequests');
    expect(metricsRes.body).toHaveProperty('cache');
    expect(metricsRes.body).toHaveProperty('aiQueue');
    expect(metricsRes.body).toHaveProperty('simulatorLeaseRenewalFailures');

    const readyRes = await request(app).get('/api/health/ready');
    expect([200, 503]).toContain(readyRes.status);
    expect(readyRes.body).toHaveProperty('checks.postgres');
    expect(['connected', 'disabled', 'unavailable']).toContain(readyRes.body.checks.redis);

    // Distinct Redis readiness states ('disabled', 'connected', 'unavailable') without crashing API
    const mutableEnv = env as unknown as {
      REDIS_ENABLED?: boolean;
      REDIS_URL?: string;
    };
    const origRedisEnabled = mutableEnv.REDIS_ENABLED;
    const origRedisUrl = mutableEnv.REDIS_URL;
    try {
      const mockHealthyRedis = {
        status: 'ready',
        ping: vi.fn().mockResolvedValue('PONG'),
      } as unknown as Redis;
      mutableEnv.REDIS_URL = 'redis://127.0.0.1:6379';
      mutableEnv.REDIS_ENABLED = true;
      registerRuntimeMetricsSource({
        getWsMetrics: () => null,
        getRedisPublisher: () => mockHealthyRedis,
        getRedisStatus: () => 'ready',
      });
      const connectedReady = await request(app).get('/api/health/ready');
      expect(connectedReady.body.checks.redis).toBe('connected');

      registerRuntimeMetricsSource({
        getWsMetrics: () => null,
        getRedisPublisher: () => ({ status: 'reconnecting' } as unknown as Redis),
        getRedisStatus: () => 'unavailable',
      });
      const unavailableReady = await request(app).get('/api/health/ready');
      expect(unavailableReady.body.checks.redis).toBe('unavailable');
    } finally {
      mutableEnv.REDIS_ENABLED = origRedisEnabled;
      mutableEnv.REDIS_URL = origRedisUrl;
    }
  });

  it('fans out across two backend WS instances with 50 total clients (25 per instance), zero missing/duplicates, <1s latency', async () => {
    const appA = createApp();
    const appB = createApp();
    const serverA = http.createServer(appA);
    const serverB = http.createServer(appB);

    const runtimeA = await attachWebSocketServer(serverA, { redisUrl: '' });
    const runtimeB = await attachWebSocketServer(serverB, { redisUrl: '' });

    await Promise.all([
      new Promise<void>((r) => serverA.listen(0, '127.0.0.1', r)),
      new Promise<void>((r) => serverB.listen(0, '127.0.0.1', r)),
    ]);

    const portA = (serverA.address() as { port: number }).port;
    const portB = (serverB.address() as { port: number }).port;

    vi.spyOn(userRepository, 'findById').mockImplementation(async (id) => makeUser(id));
    vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
    vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([]);

    try {
      const sockets: WebSocket[] = [];
      const receivedByClient: number[][] = Array.from({ length: 50 }, () => []);
      const latenciesMs: number[] = [];

      await Promise.all(
        Array.from({ length: 50 }, (_, idx) => {
          const port = idx < 25 ? portA : portB;
          const token = signAccessToken({ id: `two-inst-${idx}`, role: 'FAN' });
          return new Promise<void>((resolve, reject) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            sockets.push(ws);
            ws.on('open', resolve);
            ws.on('error', reject);
            ws.on('message', (raw) => {
              const msg = JSON.parse(raw.toString()) as BallEventPayload;
              receivedByClient[idx]?.push(msg.seq);
              latenciesMs.push(Date.now() - Date.parse(msg.createdAt));
            });
          });
        }),
      );

      await new Promise((r) => setTimeout(r, 50));

      // Simulate Instance A publishing to local hub + cross-instance relay to Instance B
      for (let seq = 1; seq <= 20; seq++) {
        const ev = makeBallEvent(seq);
        await runtimeA.publishBall(ev);
        runtimeB.hub.broadcastBall(ev);
      }

      await new Promise((r) => setTimeout(r, 100));

      const expected = Array.from({ length: 20 }, (_, i) => i + 1);
      for (let i = 0; i < 50; i++) {
        expect(receivedByClient[i]).toEqual(expected);
      }

      const sorted = [...latenciesMs].sort((a, b) => a - b);
      const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
      const max = sorted.at(-1) ?? 0;
      expect(max).toBeLessThan(1000);
      expect(p95).toBeLessThan(500);

      for (const ws of sockets) {
        ws.close();
      }
    } finally {
      await runtimeA.close();
      await runtimeB.close();
      await new Promise<void>((r) => serverA.close(() => r()));
      await new Promise<void>((r) => serverB.close(() => r()));
    }
  });
});
