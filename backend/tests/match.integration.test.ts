import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import { withTransaction } from '../src/database/transaction.js';
import { ballRepository, inningsRepository, userRepository } from '../src/repositories/index.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'match-integration-test-jwt-secret-32-chars';

describeIfDb('Match Management & Cricket Data APIs (PostgreSQL)', () => {
  let managed: ManagedPrismaClient;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let fanToken: string;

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
        name: 'Admin User',
        email: 'admin-match@example.com',
        passwordHash: 'hash',
        role: 'ADMIN',
      },
      managed.prisma,
    );
    const fan = await userRepository.create(
      {
        name: 'Fan User',
        email: 'fan-match@example.com',
        passwordHash: 'hash',
        role: 'FAN',
      },
      managed.prisma,
    );

    adminToken = signAccessToken({ id: admin.id, role: 'ADMIN' });
    fanToken = signAccessToken({ id: fan.id, role: 'FAN' });
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('lists matches including demo and fetches demo match details', async () => {
    const listRes = await request(app).get('/api/matches');
    expect(listRes.status).toBe(200);
    expect(listRes.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);

    const demoRes = await request(app).get('/api/matches/demo');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.match.id).toBe('demo');
    expect(demoRes.body.match.status).toBe('LIVE');
    expect(demoRes.body.match.innings).toHaveLength(2);
  });

  it('returns 404 for unknown match on details and balls endpoints', async () => {
    const matchRes = await request(app).get('/api/matches/nonexistent-match');
    expect(matchRes.status).toBe(404);

    const ballsRes = await request(app).get('/api/matches/nonexistent-match/balls');
    expect(ballsRes.status).toBe(404);
  });

  it('allows ADMIN to create, update, start, complete matches and add innings; rejects FAN with 403', async () => {
    const fanAttempt = await request(app)
      .post('/api/matches')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({
        id: 'fan-forbidden',
        title: 'Forbidden Match',
        teamA: 'IND',
        teamB: 'NZ',
      });
    expect(fanAttempt.status).toBe(403);

    const createRes = await request(app)
      .post('/api/matches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: 'ind-nz-t20',
        title: 'India vs New Zealand',
        teamA: 'India',
        teamB: 'New Zealand',
        oversPerInnings: 20,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.match.id).toBe('ind-nz-t20');
    expect(createRes.body.match.innings).toHaveLength(2);

    const startRes = await request(app)
      .post('/api/matches/ind-nz-t20/start')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(startRes.status).toBe(200);
    expect(startRes.body.match.status).toBe('LIVE');

    // Super over (3rd innings)
    const innRes = await request(app)
      .post('/api/matches/ind-nz-t20/innings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        inningsNumber: 3,
        battingTeam: 'India',
        bowlingTeam: 'New Zealand',
      });
    expect(innRes.status).toBe(201);

    const completeRes = await request(app)
      .post('/api/matches/ind-nz-t20/complete')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.match.status).toBe('COMPLETED');
  });

  it('returns ball history sorted by seq, supports since=<seq>, and returns empty array when no newer balls exist', async () => {
    const emptyRes = await request(app).get('/api/matches/demo/balls?since=0');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.balls).toEqual([]);

    const innings1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    expect(innings1).not.toBeNull();

    await ballRepository.create(
      {
        matchId: 'demo',
        inningsId: innings1!.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 4,
      },
      managed.prisma,
    );
    await ballRepository.create(
      {
        matchId: 'demo',
        inningsId: innings1!.id,
        seq: 2,
        overNumber: 0,
        ballNumber: 2,
        batter: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 1,
      },
      managed.prisma,
    );

    const allRes = await request(app).get('/api/matches/demo/balls');
    expect(allRes.status).toBe(200);
    expect(allRes.body.balls).toHaveLength(2);
    expect(allRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2]);
    expect(allRes.body.balls.map((b: { inningsNumber?: number }) => b.inningsNumber)).toEqual([1, 1]);

    const sinceRes = await request(app).get('/api/matches/demo/balls?since=1');
    expect(sinceRes.status).toBe(200);
    expect(sinceRes.body.balls).toHaveLength(1);
    expect(sinceRes.body.balls[0].seq).toBe(2);
    expect(sinceRes.body.balls[0].inningsNumber).toBe(1);
  });

  it('enforces unique (matchId, seq) and rolls back failed transactions', async () => {
    const innings1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    await ballRepository.create(
      {
        matchId: 'demo',
        inningsId: innings1!.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 0,
      },
      managed.prisma,
    );

    await expect(
      ballRepository.create(
        {
          matchId: 'demo',
          inningsId: innings1!.id,
          seq: 1,
          overNumber: 0,
          ballNumber: 2,
          batter: 'Rohit Sharma',
          bowler: 'Mitchell Starc',
          runs: 2,
        },
        managed.prisma,
      ),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      withTransaction(
        async (tx) => {
          await ballRepository.create(
            {
              matchId: 'demo',
              inningsId: innings1!.id,
              seq: 2,
              overNumber: 0,
              ballNumber: 2,
              batter: 'Rohit Sharma',
              bowler: 'Mitchell Starc',
              runs: 6,
            },
            tx,
          );
          throw new Error('Abort ball transaction');
        },
        undefined,
        managed.prisma,
      ),
    ).rejects.toThrow('Abort ball transaction');

    const ballsAfterRollback = await ballRepository.findByMatchSinceSeq('demo', 0, 10, managed.prisma);
    expect(ballsAfterRollback).toHaveLength(1);
  });
});
