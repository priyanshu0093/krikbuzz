import http from 'node:http';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { ballRepository, matchRepository, userRepository } from '../src/repositories/index.js';
import {
  calculatePredictionPoints,
  determineBucket,
  formatPredictionBucket,
  parsePredictionBucket,
} from '../src/services/predictionScoring.service.js';
import { submitPredictionSchema } from '../src/validation/prediction.validation.js';
import { attachWebSocketServer } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'predictions-unit-test-jwt-secret-32-chars';

describe('Predictions Scoring, Validation & WebSocket Leaderboard (Unit)', () => {
  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  it('determines buckets accurately including zero-run overs and boundary runs', () => {
    expect(determineBucket(0)).toBe('ZERO_TO_FIVE');
    expect(determineBucket(5)).toBe('ZERO_TO_FIVE');
    expect(determineBucket(6)).toBe('SIX_TO_TEN');
    expect(determineBucket(10)).toBe('SIX_TO_TEN');
    expect(determineBucket(11)).toBe('ELEVEN_PLUS');
    expect(determineBucket(24)).toBe('ELEVEN_PLUS');

    expect(formatPredictionBucket(parsePredictionBucket('0-5'))).toBe('0-5');
    expect(formatPredictionBucket(parsePredictionBucket('6-10'))).toBe('6-10');
    expect(formatPredictionBucket(parsePredictionBucket('11+'))).toBe('11+');
  });

  it('calculates 10 points for exact, 3 for adjacent, and 0 for non-adjacent buckets', () => {
    expect(calculatePredictionPoints('ZERO_TO_FIVE', 'ZERO_TO_FIVE')).toBe(10);
    expect(calculatePredictionPoints('SIX_TO_TEN', 'SIX_TO_TEN')).toBe(10);
    expect(calculatePredictionPoints('ELEVEN_PLUS', 'ELEVEN_PLUS')).toBe(10);

    expect(calculatePredictionPoints('ZERO_TO_FIVE', 'SIX_TO_TEN')).toBe(3);
    expect(calculatePredictionPoints('SIX_TO_TEN', 'ZERO_TO_FIVE')).toBe(3);
    expect(calculatePredictionPoints('SIX_TO_TEN', 'ELEVEN_PLUS')).toBe(3);
    expect(calculatePredictionPoints('ELEVEN_PLUS', 'SIX_TO_TEN')).toBe(3);

    expect(calculatePredictionPoints('ZERO_TO_FIVE', 'ELEVEN_PLUS')).toBe(0);
    expect(calculatePredictionPoints('ELEVEN_PLUS', 'ZERO_TO_FIVE')).toBe(0);
  });

  it('rejects invalid buckets, negative overs, and unauthenticated submissions', async () => {
    expect(submitPredictionSchema.safeParse({ innings: 1, over: 0, bucket: '6-10' }).success).toBe(
      true,
    );
    expect(submitPredictionSchema.safeParse({ innings: 1, over: 0, bucket: '12-15' }).success).toBe(
      false,
    );
    expect(submitPredictionSchema.safeParse({ innings: 1, over: -1, bucket: '0-5' }).success).toBe(
      false,
    );

    const app = createApp();
    const unauth = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(unauth.status).toBe(401);
  });

  it('broadcasts WebSocket leaderboard updates to LIVE match subscribers', async () => {
    const app = createApp();
    const server = http.createServer(app);
    const runtime = await attachWebSocketServer(server, { redisUrl: '' });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      vi.spyOn(userRepository, 'findById').mockResolvedValue({
        id: 'fan-1',
        name: 'Fan One',
        email: 'fan@example.com',
        passwordHash: 'hash',
        role: 'FAN',
        avatarUrl: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.spyOn(matchRepository, 'findById').mockResolvedValue({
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
        venue: null,
        startTime: null,
        oversPerInnings: 20,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([]);

      const token = signAccessToken({ id: 'fan-1', role: 'FAN' });
      const received: unknown[] = [];

      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      await new Promise<void>((resolve) => ws.on('open', resolve));
      ws.on('message', (raw) => received.push(JSON.parse(raw.toString())));

      await new Promise((r) => setTimeout(r, 30));

      await runtime.publishLeaderboard({
        type: 'leaderboard',
        matchId: 'demo',
        updatedAt: new Date().toISOString(),
        leaderboard: [
          {
            userId: 'fan-1',
            name: 'Fan One',
            totalPoints: 10,
            correctPredictions: 1,
            totalScoredPredictions: 1,
            rank: 1,
          },
        ],
      });

      await new Promise((r) => setTimeout(r, 30));
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({
        type: 'leaderboard',
        matchId: 'demo',
        leaderboard: [{ userId: 'fan-1', totalPoints: 10, rank: 1 }],
      });

      ws.close();
    } finally {
      await runtime.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      vi.restoreAllMocks();
    }
  });
});
