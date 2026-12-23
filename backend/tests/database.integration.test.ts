import { Prisma } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import {
  checkDatabaseHealth,
  createManagedPrismaClient,
  type ManagedPrismaClient,
} from '../src/database/prisma.js';
import { withTransaction } from '../src/database/transaction.js';
import {
  ballRepository,
  inningsRepository,
  matchRepository,
  predictionRepository,
  userRepository,
} from '../src/repositories/index.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;

describeIfDb('PostgreSQL Database Integration Tests', () => {
  let managed: ManagedPrismaClient;

  beforeAll(async () => {
    managed = createManagedPrismaClient(testDbUrl);
    const healthy = await checkDatabaseHealth(managed.prisma);
    expect(healthy).toBe(true);
  });

  beforeEach(async () => {
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "push_subscriptions",
        "match_events",
        "background_jobs",
        "refresh_tokens",
        "audit_logs",
        "notifications",
        "ai_innings_summaries",
        "ai_commentaries",
        "chat_messages",
        "prediction_settlements",
        "predictions",
        "balls",
        "innings",
        "matches",
        "users"
      CASCADE;
    `);
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('connects to PostgreSQL and passes health check', async () => {
    const ok = await checkDatabaseHealth(managed.prisma);
    expect(ok).toBe(true);
  });

  it('enforces unique user email constraint', async () => {
    await userRepository.create(
      {
        name: 'Fan One',
        email: 'fan@example.com',
        passwordHash: 'hashed-value-placeholder',
      },
      managed.prisma,
    );

    await expect(
      userRepository.create(
        {
          name: 'Fan Two',
          email: 'FAN@example.com',
          passwordHash: 'hashed-value-placeholder',
        },
        managed.prisma,
      ),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('enforces match-ball relationships, unique (matchId, seq), and reconstructs scoreboard from balls', async () => {
    const match = await matchRepository.upsert(
      {
        id: 'test-match-1',
        title: 'Test Match',
        teamA: 'IND',
        teamB: 'AUS',
        status: 'LIVE',
      },
      managed.prisma,
    );

    const innings = await inningsRepository.upsert(
      {
        matchId: match.id,
        inningsNumber: 1,
        battingTeam: 'IND',
        bowlingTeam: 'AUS',
        status: 'IN_PROGRESS',
      },
      managed.prisma,
    );

    await ballRepository.create(
      {
        matchId: match.id,
        inningsId: innings.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 4,
        isLegal: true,
      },
      managed.prisma,
    );

    // Wide delivery: 1 extra run, does NOT increment legalBalls
    await ballRepository.create(
      {
        matchId: match.id,
        inningsId: innings.id,
        seq: 2,
        overNumber: 0,
        ballNumber: 2,
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        extras: 1,
        extraType: 'WIDE',
        isLegal: false,
      },
      managed.prisma,
    );

    // Wicket on legal delivery
    await ballRepository.create(
      {
        matchId: match.id,
        inningsId: innings.id,
        seq: 3,
        overNumber: 0,
        ballNumber: 2,
        batter: 'Rohit',
        bowler: 'Starc',
        runs: 0,
        isLegal: true,
        isWicket: true,
        wicketType: 'BOWLED',
        dismissedPlayer: 'Rohit',
      },
      managed.prisma,
    );

    // Duplicate seq in same match must fail
    await expect(
      ballRepository.create(
        {
          matchId: match.id,
          inningsId: innings.id,
          seq: 3,
          overNumber: 0,
          ballNumber: 3,
          batter: 'Gill',
          bowler: 'Starc',
          runs: 1,
        },
        managed.prisma,
      ),
    ).rejects.toMatchObject({ code: 'P2002' });

    const updatedInnings = await inningsRepository.recalculateFromBalls(
      innings.id,
      managed.prisma,
    );
    expect(updatedInnings.totalRuns).toBe(5);
    expect(updatedInnings.extras).toBe(1);
    expect(updatedInnings.legalBalls).toBe(2);
    expect(updatedInnings.totalWickets).toBe(1);
  });

  it('enforces unique prediction per user/match/innings/over and rejects invalid buckets', async () => {
    const user = await userRepository.create(
      {
        name: 'Predictor',
        email: 'predictor@example.com',
        passwordHash: 'hashed-value-placeholder',
      },
      managed.prisma,
    );
    const match = await matchRepository.upsert(
      {
        id: 'test-match-pred',
        title: 'Prediction Match',
        teamA: 'IND',
        teamB: 'ENG',
      },
      managed.prisma,
    );

    await predictionRepository.create(
      {
        userId: user.id,
        matchId: match.id,
        inningsNumber: 1,
        overNumber: 1,
        bucket: 'SIX_TO_TEN',
      },
      managed.prisma,
    );

    await expect(
      predictionRepository.create(
        {
          userId: user.id,
          matchId: match.id,
          inningsNumber: 1,
          overNumber: 1,
          bucket: 'ELEVEN_PLUS',
        },
        managed.prisma,
      ),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      managed.prisma.$executeRaw`
        INSERT INTO "predictions" ("id", "user_id", "match_id", "innings_number", "over_number", "bucket", "updated_at")
        VALUES ('bad-pred-id', ${user.id}, ${match.id}, 1, 2, '100+'::"PredictionBucket", NOW())
      `,
    ).rejects.toThrow();
  });

  it('enforces foreign key constraints', async () => {
    await expect(
      predictionRepository.create(
        {
          userId: 'non-existent-user',
          matchId: 'non-existent-match',
          inningsNumber: 1,
          overNumber: 1,
          bucket: 'ZERO_TO_FIVE',
        },
        managed.prisma,
      ),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003',
    );
  });

  it('runs seedDatabase idempotently without duplicating demo match or innings', async () => {
    await seedDatabase(managed.prisma);
    await seedDatabase(managed.prisma);

    const demoMatches = await managed.prisma.match.findMany({ where: { id: 'demo' } });
    const demoInnings = await managed.prisma.innings.findMany({ where: { matchId: 'demo' } });

    expect(demoMatches).toHaveLength(1);
    expect(demoInnings).toHaveLength(2);
  });

  it('rolls back all changes when a transaction throws', async () => {
    await expect(
      withTransaction(
        async (tx) => {
          await userRepository.create(
            {
              name: 'Rollback User',
              email: 'rollback@example.com',
              passwordHash: 'hashed-value-placeholder',
            },
            tx,
          );
          throw new Error('Simulated mid-transaction failure');
        },
        undefined,
        managed.prisma,
      ),
    ).rejects.toThrow('Simulated mid-transaction failure');

    const found = await userRepository.findByEmail('rollback@example.com', managed.prisma);
    expect(found).toBeNull();
  });
});
