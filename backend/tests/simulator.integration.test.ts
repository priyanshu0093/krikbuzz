import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import {
  ballRepository,
  inningsRepository,
  matchRepository,
  userRepository,
} from '../src/repositories/index.js';
import { simulateSingleDelivery } from '../src/simulator/matchSimulator.js';
import { SimulatorManager } from '../src/simulator/simulatorManager.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'simulator-integration-test-jwt-secret-32c';

describeIfDb('Cricket Simulator Integration Tests (PostgreSQL)', () => {
  let managed: ManagedPrismaClient;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    managed = createManagedPrismaClient(testDbUrl);
    app = createApp();
  });

  beforeEach(async () => {
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE "balls", "innings", "matches", "refresh_tokens", "users" CASCADE;
    `);
    await seedDatabase(managed.prisma);

    const admin = await userRepository.create(
      {
        name: 'Sim Admin',
        email: 'sim-admin@example.com',
        passwordHash: 'hash',
        role: 'ADMIN',
      },
      managed.prisma,
    );
    adminToken = signAccessToken({ id: admin.id, role: 'ADMIN' });
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('allocates monotonic unique sequences, updates innings scoreboard, and transitions overs/innings/match', async () => {
    // Configure a 1-over-per-innings match for fast full-match transition verification
    await matchRepository.update(
      'demo',
      { oversPerInnings: 1 },
      managed.prisma,
    );

    // Force legal 1-run deliveries (rng = 0.4 selects ONE in DEFAULT_DELIVERY_WEIGHTS)
    for (let i = 1; i <= 6; i++) {
      const res = await simulateSingleDelivery('demo', {
        client: managed.prisma,
        rng: () => 0.4,
      });
      expect(res.event?.seq).toBe(i);
      if (i < 6) {
        expect(res.overCompleted).toBe(false);
        expect(res.inningsCompleted).toBe(false);
      } else {
        expect(res.overCompleted).toBe(true);
        expect(res.inningsCompleted).toBe(true);
        expect(res.matchCompleted).toBe(false);
      }
    }

    // Match should now be in innings 2
    const afterInn1 = await matchRepository.findById('demo', managed.prisma);
    expect(afterInn1?.currentInnings).toBe(2);
    expect(afterInn1?.status).toBe('LIVE');

    const inn1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    expect(inn1?.status).toBe('COMPLETED');
    expect(inn1?.legalBalls).toBe(6);
    expect(inn1?.totalRuns).toBe(6);

    // Simulate 6 legal deliveries for innings 2 -> match completes
    for (let i = 7; i <= 12; i++) {
      const res = await simulateSingleDelivery('demo', {
        client: managed.prisma,
        rng: () => 0.4,
      });
      expect(res.event?.seq).toBe(i);
      if (i === 12) {
        expect(res.inningsCompleted).toBe(true);
        expect(res.matchCompleted).toBe(true);
      }
    }

    const completedMatch = await matchRepository.findById('demo', managed.prisma);
    expect(completedMatch?.status).toBe('COMPLETED');

    // No further deliveries allowed after match completion
    await expect(
      simulateSingleDelivery('demo', { client: managed.prisma }),
    ).rejects.toThrow('Cannot simulate delivery when match status is COMPLETED');

    const allBalls = await ballRepository.findAllByMatch('demo', managed.prisma);
    expect(allBalls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('persists sequence across simulated restart and recovers without duplicating last ball', async () => {
    const first = await simulateSingleDelivery('demo', { client: managed.prisma, rng: () => 0.4 });
    expect(first.event?.seq).toBe(1);

    const managerAfterRestart = new SimulatorManager();
    const recovered = await managerAfterRestart.recoverLiveMatches(managed.prisma);
    expect(recovered).toContain('demo');
    await managerAfterRestart.stopAll();

    const next = await simulateSingleDelivery('demo', { client: managed.prisma, rng: () => 0.4 });
    expect(next.event?.seq).toBe(2);
  });

  it('allows ADMIN to control simulator via POST /api/matches/:id/simulate', async () => {
    const startRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 2000 });
    expect(startRes.status).toBe(200);
    expect(startRes.body.simulator.state).toBe('running');

    const stopRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'stop' });
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.simulator.state).toBe('stopped');
  });
});
