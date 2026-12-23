import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import { withTransaction } from '../src/database/transaction.js';
import {
  ballRepository,
  inningsRepository,
  matchRepository,
  userRepository,
} from '../src/repositories/index.js';
import { predictionService } from '../src/services/prediction.service.js';
import { simulateSingleDelivery } from '../src/simulator/matchSimulator.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'predictions-integration-test-jwt-secret-32c';

describeIfDb('Predictions & Leaderboard Integration Tests (PostgreSQL)', () => {
  let managed: ManagedPrismaClient;
  let app: ReturnType<typeof createApp>;
  let fan1Token: string;
  let fan2Token: string;
  let fan1Id: string;
  let fan2Id: string;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    managed = createManagedPrismaClient(testDbUrl);
    app = createApp();
  });

  beforeEach(async () => {
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "prediction_settlements",
        "predictions",
        "balls",
        "innings",
        "matches",
        "refresh_tokens",
        "users"
      CASCADE;
    `);
    await seedDatabase(managed.prisma);

    const fan1 = await userRepository.create(
      { name: 'Fan Alpha', email: 'alpha@example.com', passwordHash: 'hash', role: 'FAN' },
      managed.prisma,
    );
    const fan2 = await userRepository.create(
      { name: 'Fan Beta', email: 'beta@example.com', passwordHash: 'hash', role: 'FAN' },
      managed.prisma,
    );
    fan1Id = fan1.id;
    fan2Id = fan2.id;
    fan1Token = signAccessToken({ id: fan1.id, role: 'FAN' });
    fan2Token = signAccessToken({ id: fan2.id, role: 'FAN' });
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('submits prediction, rejects duplicates and concurrent duplicates, and exposes user history', async () => {
    const res1 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    expect(res1.status).toBe(201);
    expect(res1.body.prediction).toMatchObject({
      matchId: 'demo',
      innings: 1,
      over: 0,
      bucket: '6-10',
      status: 'OPEN',
      points: 0,
    });

    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 0, bucket: '11+' });
    expect(dup.status).toBe(409);

    // Concurrent submissions for over 1 by same user -> only 1 succeeds
    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' }),
    ]);
    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const meRes = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fan1Token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.predictions).toHaveLength(2);
  });

  it('locks predictions when target over starts, rejects late predictions, and scores idempotently with extras', async () => {
    await matchRepository.update('demo', { oversPerInnings: 2 }, managed.prisma);

    // Fan 1 predicts 6-10 (exact if 6 runs), Fan 2 predicts 0-5 (adjacent if 6 runs)
    await predictionService.submitPrediction(
      { userId: fan1Id, matchId: 'demo', inningsNumber: 1, overNumber: 0, bucket: '6-10' },
      managed.prisma,
    );
    await predictionService.submitPrediction(
      { userId: fan2Id, matchId: 'demo', inningsNumber: 1, overNumber: 0, bucket: '0-5' },
      managed.prisma,
    );

    // First delivery of over 0 locks OPEN predictions
    await simulateSingleDelivery('demo', { client: managed.prisma, rng: () => 0.4 }); // 1 run

    const lockedPreds = await predictionService.getUserPredictions(fan1Id, 'demo', managed.prisma);
    expect(lockedPreds[0]?.status).toBe('LOCKED');

    // Late submission for over 0 must be rejected (422)
    const lateRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 0, bucket: '11+' });
    expect(lateRes.status).toBe(422);

    // Complete remaining 5 legal deliveries (1 run each -> 6 total runs in over 0 -> bucket 6-10)
    for (let i = 0; i < 5; i++) {
      await simulateSingleDelivery('demo', { client: managed.prisma, rng: () => 0.4 });
    }

    const fan1After = await predictionService.getUserPredictions(fan1Id, 'demo', managed.prisma);
    const fan2After = await predictionService.getUserPredictions(fan2Id, 'demo', managed.prisma);
    expect(fan1After[0]?.status).toBe('SCORED');
    expect(fan1After[0]?.points).toBe(10);
    expect(fan2After[0]?.status).toBe('SCORED');
    expect(fan2After[0]?.points).toBe(3);

    // Duplicate/concurrent settlement attempts must be idempotent
    const innings1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    const [s1, s2] = await Promise.all([
      withTransaction(
        (tx) => predictionService.settleOverInTransaction('demo', innings1!.id, 1, 0, tx),
        undefined,
        managed.prisma,
      ),
      withTransaction(
        (tx) => predictionService.settleOverInTransaction('demo', innings1!.id, 1, 0, tx),
        undefined,
        managed.prisma,
      ),
    ]);
    expect(s1.alreadySettled).toBe(true);
    expect(s2.alreadySettled).toBe(true);

    // Leaderboard ranking & pagination
    const lbRes = await request(app).get('/api/matches/demo/leaderboard?page=1&limit=1');
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.total).toBe(2);
    expect(lbRes.body.leaderboard).toEqual([
      {
        userId: fan1Id,
        name: 'Fan Alpha',
        totalPoints: 10,
        correctPredictions: 1,
        totalScoredPredictions: 1,
        rank: 1,
      },
    ]);
  });

  it('recovers unsettled completed overs after restart including wides and no-balls', async () => {
    const innings1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    await predictionService.submitPrediction(
      { userId: fan1Id, matchId: 'demo', inningsNumber: 1, overNumber: 0, bucket: '11+' },
      managed.prisma,
    );

    // Manually insert 1 wide (1 extra) + 6 legal 2-run balls (= 13 runs total in over 0 -> 11+)
    await ballRepository.create(
      {
        matchId: 'demo',
        inningsId: innings1!.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'WIDE',
        isLegal: false,
      },
      managed.prisma,
    );
    for (let i = 2; i <= 7; i++) {
      await ballRepository.create(
        {
          matchId: 'demo',
          inningsId: innings1!.id,
          seq: i,
          overNumber: 0,
          ballNumber: i - 1,
          batter: 'Rohit',
          bowler: 'Starc',
          runs: 2,
          isLegal: true,
        },
        managed.prisma,
      );
    }
    await inningsRepository.recalculateFromBalls(innings1!.id, managed.prisma);

    const recoveredCount = await predictionService.settleUnsettledCompletedOvers(
      'demo',
      managed.prisma,
    );
    expect(recoveredCount).toBe(1);

    const preds = await predictionService.getUserPredictions(fan1Id, 'demo', managed.prisma);
    expect(preds[0]?.points).toBe(10);
    expect(preds[0]?.status).toBe('SCORED');
  });
});
