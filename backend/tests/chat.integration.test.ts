import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import { chatModerationService } from '../src/ai/chatModeration.service.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import {
  chatRateLimiterStore,
  UserSlidingWindowLimiter,
} from '../src/middleware/chatRateLimit.js';
import { matchRepository, userRepository } from '../src/repositories/index.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const testRedisUrl = process.env['TEST_REDIS_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const describeIfRedis = testRedisUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'chat-integration-test-jwt-secret-32-chars';

describeIfDb('Fan Chat Integration Tests (PostgreSQL)', () => {
  let managed: ManagedPrismaClient;
  let app: ReturnType<typeof createApp>;
  let fanToken: string;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    managed = createManagedPrismaClient(testDbUrl);
    app = createApp();
  });

  beforeEach(async () => {
    chatRateLimiterStore.resetMemoryBuckets();
    chatModerationService.setProvider({
      name: 'test-mock',
      evaluate: async () => ({ allowed: true, category: 'SAFE', reason: '' }),
    });

    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE "chat_messages", "matches", "refresh_tokens", "users" CASCADE;
    `);
    await seedDatabase(managed.prisma);

    const fan = await userRepository.create(
      { name: 'Chat Fan', email: 'chatfan@example.com', passwordHash: 'hash', role: 'FAN' },
      managed.prisma,
    );
    fanToken = signAccessToken({ id: fan.id, role: 'FAN' });
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('persists approved messages and supports chronological cursor-based pagination with match isolation', async () => {
    await matchRepository.upsert(
      { id: 'other-match', title: 'Other', teamA: 'ENG', teamB: 'SA', status: 'LIVE' },
      managed.prisma,
    );

    for (const text of ['Msg 1', 'Msg 2', 'Msg 3']) {
      const r = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text });
      expect(r.status).toBe(201);
    }

    await request(app)
      .post('/api/matches/other-match/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Other match msg' });

    const page1 = await request(app).get('/api/matches/demo/chat?limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.messages.map((m: { text: string }) => m.text)).toEqual(['Msg 2', 'Msg 3']);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app).get(
      `/api/matches/demo/chat?limit=2&cursor=${page1.body.nextCursor}`,
    );
    expect(page2.status).toBe(200);
    expect(page2.body.messages.map((m: { text: string }) => m.text)).toEqual(['Msg 1']);
    expect(page2.body.hasMore).toBe(false);
  });
});

describeIfRedis('Redis-Backed Chat Rate Limiter Across Instances', () => {
  it('enforces shared 5/10s user limit across two backend instances', async () => {
    const r1 = new Redis(testRedisUrl!);
    const r2 = new Redis(testRedisUrl!);
    await Promise.all([r1.ping(), r2.ping()]);
    const limiter1 = new UserSlidingWindowLimiter();
    const limiter2 = new UserSlidingWindowLimiter();
    limiter1.setRedisClient(r1);
    limiter2.setRedisClient(r2);

    const userId = `redis-user-${Date.now()}`;
    for (let i = 0; i < 3; i++) {
      expect((await limiter1.check(userId, 5, 10_000)).allowed).toBe(true);
    }
    for (let i = 0; i < 2; i++) {
      expect((await limiter2.check(userId, 5, 10_000)).allowed).toBe(true);
    }
    expect((await limiter1.check(userId, 5, 10_000)).allowed).toBe(false);

    await r1.quit();
    await r2.quit();
  });
});
