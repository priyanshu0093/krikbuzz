import type { OutboxEvent, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { OutboxPublisher } from '../src/events/outbox.service.js';
import { userRepository } from '../src/repositories/index.js';
import { apiMetricsTracker } from '../src/utils/apiMetrics.js';

const TEST_JWT_SECRET = 'security-regression-test-jwt-secret-32c';

describe('Phase 11 Security & Hardening Regression Tests', () => {
  const app = createApp();

  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects malformed JSON safely without leaking stack traces', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad-json"');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    expect(res.body.error.stack).toBeUndefined();
  });

  it('enforces ownership check when marking outbox events PUBLISHED', async () => {
    const publisher = new OutboxPublisher();
    const row: OutboxEvent = {
      id: 'ob-sec-1',
      matchId: 'demo',
      eventType: 'ball',
      payload: { seq: 1 } as never,
      status: 'PROCESSING',
      attempts: 1,
      maxAttempts: 5,
      leaseOwner: publisher.ownerId,
      leaseUntil: new Date(),
      nextAttemptAt: new Date(),
      lastError: null,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const updateManySpy = vi.fn().mockResolvedValue({ count: 0 });
    const mockDb = {
      $queryRaw: vi.fn().mockResolvedValue([row]),
      outboxEvent: { updateMany: updateManySpy },
    } as unknown as PrismaClient;

    const count = await publisher.claimAndPublishBatch(async () => undefined, mockDb);
    expect(count).toBe(0);
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'ob-sec-1',
          leaseOwner: publisher.ownerId,
          status: 'PROCESSING',
        },
      }),
    );
  });

  it('blocks FAN privilege escalation on ADMIN endpoints', async () => {
    vi.spyOn(userRepository, 'findById').mockResolvedValue({
      id: 'fan-sec',
      name: 'Fan Sec',
      email: 'fansec@example.com',
      passwordHash: 'hash',
      role: 'FAN',
      avatarUrl: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const fanToken = signAccessToken({ id: 'fan-sec', role: 'FAN' });

    const metricsRes = await request(app)
      .get('/api/metrics')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(metricsRes.status).toBe(403);

    const createMatchRes = await request(app)
      .post('/api/matches')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ title: 'X', teamA: 'A', teamB: 'B' });
    expect(createMatchRes.status).toBe(403);

    const simRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'start' });
    expect(simRes.status).toBe(403);
  });

  it('records API request latency and error rate metrics', async () => {
    await request(app).get('/api/health');
    await request(app).get('/api/nonexistent-route-for-metrics');

    const snapshot = apiMetricsTracker.getSnapshot();
    expect(snapshot.totalRequests).toBeGreaterThanOrEqual(2);
    expect(snapshot.error4xx).toBeGreaterThanOrEqual(1);
    expect(snapshot.avgLatencyMs).toBeGreaterThanOrEqual(0);
  });
});
