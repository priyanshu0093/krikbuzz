import http from 'node:http';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { seedDatabase } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import { OutboxPublisher } from '../src/events/outbox.service.js';
import { RedisCacheService } from '../src/redis/redisCache.js';
import { DistributedSimulatorLease } from '../src/redis/simulatorLease.js';
import { userRepository } from '../src/repositories/index.js';
import { simulateSingleDelivery, StaleSimulatorError } from '../src/simulator/matchSimulator.js';
import { attachWebSocketServer } from '../src/ws/wsServer.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const testRedisUrl = process.env['TEST_REDIS_URL'];
const describeIfInfra = testDbUrl && testRedisUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'scaling-integration-test-jwt-secret-32c';

describeIfInfra('Distributed Scaling Integration Tests (PostgreSQL + Redis)', () => {
  let managed: ManagedPrismaClient;
  let redis: Redis;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    managed = createManagedPrismaClient(testDbUrl);
    redis = new Redis(testRedisUrl!);
  });

  beforeEach(async () => {
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE "outbox_events", "balls", "innings", "matches", "users" CASCADE;
    `);
    await seedDatabase(managed.prisma);
    await redis.flushdb();
  });

  afterAll(async () => {
    if (redis) {
      await redis.quit();
    }
    if (managed) {
      await managed.disconnect();
    }
  });

  it('enforces distributed simulator lease, monotonic fencing tokens, and rejects stale owner in PostgreSQL', async () => {
    const lease = new DistributedSimulatorLease();
    lease.setClient(redis);

    const a1 = await lease.acquire('demo', 'owner-A', 5000);
    expect(a1.acquired).toBe(true);
    expect(a1.fenceToken).toBe(1);

    // Second owner cannot acquire while lease is active
    const b1 = await lease.acquire('demo', 'owner-B', 5000);
    expect(b1.acquired).toBe(false);

    // Release A, acquire B -> fenceToken increments to 2
    await lease.release('demo', 'owner-A');
    const b2 = await lease.acquire('demo', 'owner-B', 5000);
    expect(b2.acquired).toBe(true);
    expect(b2.fenceToken).toBe(2);

    // Sync fenceToken=2 to PostgreSQL
    await managed.prisma.$executeRaw`
      UPDATE "matches" SET "simulator_owner" = 'owner-B', "simulator_fence_token" = 2 WHERE "id" = 'demo'
    `;

    // Stale owner-A (fenceToken=1) is rejected by PostgreSQL
    await expect(
      simulateSingleDelivery('demo', { client: managed.prisma, fenceToken: 1 }),
    ).rejects.toThrow(StaleSimulatorError);

    // Current owner-B (fenceToken=2) succeeds and persists outbox event atomically
    const ok = await simulateSingleDelivery('demo', {
      client: managed.prisma,
      fenceToken: 2,
      enqueueOutbox: true,
    });
    expect(ok.event?.seq).toBe(1);

    const publisher = new OutboxPublisher();
    const published: number[] = [];
    await publisher.claimAndPublishBatch(async (row) => {
      published.push((row.payload as { seq: number }).seq);
    }, managed.prisma);
    expect(published).toEqual([1]);
  });

  it('broadcasts across two real server instances via Redis Pub/Sub and invalidates cache', async () => {
    const cache = new RedisCacheService();
    cache.setClient(redis);
    await cache.set('krikbuzz:cache:match:demo:scoreboard', { stale: true }, 60);
    await cache.invalidateMatch('demo');
    expect(await cache.get('krikbuzz:cache:match:demo:scoreboard')).toBeNull();

    const user = await userRepository.create(
      { name: 'Two Inst Fan', email: 'twoinst@example.com', passwordHash: 'hash', role: 'FAN' },
      managed.prisma,
    );
    const token = signAccessToken({ id: user.id, role: 'FAN' });

    const serverA = http.createServer(createApp());
    const serverB = http.createServer(createApp());
    const rtA = await attachWebSocketServer(serverA, { client: managed.prisma, redisUrl: testRedisUrl! });
    const rtB = await attachWebSocketServer(serverB, { client: managed.prisma, redisUrl: testRedisUrl! });

    await Promise.all([
      new Promise<void>((r) => serverA.listen(0, '127.0.0.1', r)),
      new Promise<void>((r) => serverB.listen(0, '127.0.0.1', r)),
    ]);

    const portB = (serverB.address() as { port: number }).port;
    const receivedOnB: number[] = [];

    const wsB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await new Promise<void>((r) => wsB.on('open', r));
    wsB.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { seq: number };
      receivedOnB.push(msg.seq);
    });
    await new Promise((r) => setTimeout(r, 50));

    const sim = await simulateSingleDelivery('demo', { client: managed.prisma });
    await rtA.publishBall(sim.event!);
    await new Promise((r) => setTimeout(r, 100));

    expect(receivedOnB).toEqual([1]);

    wsB.close();
    await rtA.close();
    await rtB.close();
    await new Promise<void>((r) => serverA.close(() => r()));
    await new Promise<void>((r) => serverB.close(() => r()));
  });
});
