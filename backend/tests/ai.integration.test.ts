import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed.js';
import { aiCommentaryService } from '../src/ai/aiCommentary.service.js';
import { defaultAIProvider } from '../src/ai/aiProvider.js';
import { AIQueueService } from '../src/ai/aiQueue.service.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';
import {
  ballRepository,
  inningsRepository,
  userRepository,
} from '../src/repositories/index.js';
import type { BallEventPayload } from '../src/simulator/deliveryGenerator.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'ai-integration-test-jwt-secret-32-chars';

describeIfDb('AI Intelligence Integration Tests (PostgreSQL)', () => {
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
    aiCommentaryService.setProvider(defaultAIProvider);
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "ai_innings_summaries",
        "ai_commentaries",
        "background_jobs",
        "balls",
        "innings",
        "matches",
        "refresh_tokens",
        "users"
      CASCADE;
    `);
    await seedDatabase(managed.prisma);

    const fan = await userRepository.create(
      { name: 'AI Fan', email: 'aifan@example.com', passwordHash: 'hash', role: 'FAN' },
      managed.prisma,
    );
    fanToken = signAccessToken({ id: fan.id, role: 'FAN' });
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('persists AI commentary via background queue with idempotency and retries', async () => {
    const queue = new AIQueueService();
    queue.setBaseBackoffMs(10);

    aiCommentaryService.setProvider({
      name: 'mock',
      model: 'mock-gemini',
      generateText: async () => ({ text: 'Cleanly hit through cover for four!' }),
    });

    const ballEvent: BallEventPayload = {
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      inningsNumber: 1,
      overNumber: 0,
      ballNumber: 1,
      batter: 'Rohit Sharma',
      nonStriker: 'Virat Kohli',
      bowler: 'Mitchell Starc',
      runs: 4,
      extras: 0,
      extraType: 'NONE',
      totalRuns: 4,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      commentary: '4 runs',
      createdAt: new Date().toISOString(),
    };

    const first = await queue.enqueueBallCommentary(ballEvent, managed.prisma);
    const second = await queue.enqueueBallCommentary(ballEvent, managed.prisma);
    expect(first.enqueued).toBe(true);
    expect(second.enqueued).toBe(false);

    await new Promise((r) => setTimeout(r, 80));

    const saved = await managed.prisma.aICommentary.findUnique({
      where: { matchId_ballSeq: { matchId: 'demo', ballSeq: 1 } },
    });
    expect(saved?.status).toBe('COMPLETED');
    expect(saved?.text).toBe('Cleanly hit through cover for four!');

    queue.stop();
  });

  it('answers Ask the Match and generates cached Innings Summary from persisted PostgreSQL data', async () => {
    const inn1 = await inningsRepository.findByMatchAndNumber('demo', 1, managed.prisma);
    await ballRepository.create(
      {
        matchId: 'demo',
        inningsId: inn1!.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 6,
      },
      managed.prisma,
    );
    await inningsRepository.recalculateFromBalls(inn1!.id, managed.prisma);

    const askRes = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'Who is the top scorer?' });
    expect(askRes.status).toBe(200);
    expect(askRes.body.answer).toContain('Rohit Sharma');
    expect(askRes.body.answer).toContain('6 runs');

    // Incomplete innings -> 422
    const incompleteSummary = await request(app)
      .get('/api/matches/demo/innings/1/summary')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(incompleteSummary.status).toBe(422);

    // Complete innings -> 200 with 3 highlights
    await managed.prisma.innings.update({
      where: { id: inn1!.id },
      data: { status: 'COMPLETED' },
    });
    const completedSummary = await request(app)
      .get('/api/matches/demo/innings/1/summary')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(completedSummary.status).toBe(200);
    expect(completedSummary.body.summary.highlights).toHaveLength(3);
  });
});
