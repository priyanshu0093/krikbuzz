import http from 'node:http';
import type { Match, User } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import {
  chatModerationService,
  GeminiModerationProvider,
  type ModerationProvider,
} from '../src/ai/chatModeration.service.js';
import { getGeminiCooldownRemainingMs, resetGeminiCooldownForTests } from '../src/ai/aiProvider.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import {
  chatRateLimiterStore,
  UserSlidingWindowLimiter,
} from '../src/middleware/chatRateLimit.js';
import {
  ballRepository,
  chatRepository,
  matchRepository,
  userRepository,
} from '../src/repositories/index.js';
import { chatService } from '../src/services/chat.service.js';
import { attachWebSocketServer } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'chat-unit-test-jwt-secret-at-least-32-chars';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'fan-1',
    name: 'Cricket Fan',
    email: 'fan@example.com',
    passwordHash: 'hash',
    role: 'FAN',
    avatarUrl: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeMatch(id = 'demo'): Match {
  return {
    id,
    title: 'Demo Match',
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
  };
}

describe('Fan Chat, AI Moderation & Rate Limiting (Unit)', () => {
  const app = createApp();
  let fanToken: string;

  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    fanToken = signAccessToken({ id: 'fan-1', role: 'FAN' });
  });

  beforeEach(() => {
    chatRateLimiterStore.resetMemoryBuckets();
  });

  afterEach(() => {
    chatModerationService.setProvider(new GeminiModerationProvider());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated, empty, oversized, and unknown-match chat messages', async () => {
    const unauth = await request(app).post('/api/matches/demo/chat').send({ text: 'Hello' });
    expect(unauth.status).toBe(401);

    vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
    vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());

    const emptyRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: '   ' });
    expect(emptyRes.status).toBe(400);

    const oversized = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'a'.repeat(501) });
    expect(oversized.status).toBe(400);

    vi.spyOn(matchRepository, 'findById').mockResolvedValueOnce(null);
    const unknownMatch = await request(app)
      .post('/api/matches/unknown/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Great shot!' });
    expect(unknownMatch.status).toBe(404);
  });

  it('approves safe messages, persists, prevents identity spoofing, and broadcasts over WebSocket with match isolation', async () => {
    const safeProvider: ModerationProvider = {
      name: 'mock-gemini',
      evaluate: async () => ({ allowed: true, category: 'SAFE', reason: '' }),
    };
    chatModerationService.setProvider(safeProvider);

    vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
    vi.spyOn(matchRepository, 'findById').mockImplementation(async (id) =>
      id === 'demo' || id === 'other' ? makeMatch(id) : null,
    );
    vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([]);

    const createSpy = vi.spyOn(chatRepository, 'createApproved').mockResolvedValue({
      id: 'msg-1',
      matchId: 'demo',
      user: { id: 'fan-1', name: 'Cricket Fan' },
      text: 'What a fantastic six!',
      createdAt: '2026-12-22T02:25:00.000Z',
    });

    const server = http.createServer(app);
    const runtime = await attachWebSocketServer(server, { redisUrl: '' });
    const unsub = chatService.onMessagePersisted((ev) => {
      void runtime.publishChatMessage(ev);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    try {
      const demoEvents: unknown[] = [];
      const otherEvents: unknown[] = [];

      const wsDemo = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
        headers: { Authorization: `Bearer ${fanToken}` },
      });
      const wsOther = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=other&since=0`, {
        headers: { Authorization: `Bearer ${fanToken}` },
      });

      await Promise.all([
        new Promise<void>((r) => wsDemo.on('open', r)),
        new Promise<void>((r) => wsOther.on('open', r)),
      ]);
      wsDemo.on('message', (raw) => demoEvents.push(JSON.parse(raw.toString())));
      wsOther.on('message', (raw) => otherEvents.push(JSON.parse(raw.toString())));

      await new Promise((r) => setTimeout(r, 30));

      // Attempt to spoof userId and name in body -> must be ignored
      const res = await request(server)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          text: 'What a fantastic six!',
          userId: 'spoofed-admin',
          name: 'Admin Spoof',
        });

      expect(res.status).toBe(201);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'fan-1',
          matchId: 'demo',
          text: 'What a fantastic six!',
        }),
        undefined,
      );

      await new Promise((r) => setTimeout(r, 30));
      expect(demoEvents).toEqual([
        {
          type: 'chat_message',
          message: {
            id: 'msg-1',
            matchId: 'demo',
            user: { id: 'fan-1', name: 'Cricket Fan' },
            text: 'What a fantastic six!',
            createdAt: '2026-12-22T02:25:00.000Z',
          },
        },
      ]);
      expect(otherEvents).toHaveLength(0);

      wsDemo.close();
      wsOther.close();
    } finally {
      unsub();
      await runtime.close();
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it('rejects abusive messages with HTTP 422 MESSAGE_REJECTED without persisting or broadcasting', async () => {
    chatModerationService.setProvider({
      name: 'mock-gemini',
      evaluate: async () => ({
        allowed: false,
        category: 'HARASSMENT',
        reason: 'Targeted insult',
      }),
    });

    vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
    vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
    const createSpy = vi.spyOn(chatRepository, 'createApproved');
    const listener = vi.fn();
    const unsub = chatService.onMessagePersisted(listener);

    try {
      const res = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'Abusive message' });

      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        error: {
          code: 'MESSAGE_REJECTED',
          message: 'Your message could not be sent.',
        },
      });
      expect(createSpy).not.toHaveBeenCalled();
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });

  it('fails safe with HTTP 503 on AI moderation provider timeout or outage', async () => {
    vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
    vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());

    chatModerationService.setProvider({
      name: 'mock-gemini',
      evaluate: async () => {
        throw new Error('Provider connection refused');
      },
    });

    const errRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Hello!' });
    expect(errRes.status).toBe(503);

    chatModerationService.setProvider({
      name: 'mock-gemini',
      evaluate: async (_text, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    });

    // Timeout test using AbortController
    const timeoutRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Timeout test' });
    expect(timeoutRes.status).toBe(503);
  }, 10_000);

  it('enforces 5 messages per 10 seconds per user and resets after window', async () => {
    vi.useFakeTimers();
    const limiter = new UserSlidingWindowLimiter();

    for (let i = 1; i <= 5; i++) {
      const r = await limiter.check('user-rate-1', 5, 10_000);
      expect(r.allowed).toBe(true);
    }

    const sixth = await limiter.check('user-rate-1', 5, 10_000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Different user is unaffected
    const otherUser = await limiter.check('user-rate-2', 5, 10_000);
    expect(otherUser.allowed).toBe(true);

    // Advance past 10 seconds -> resets
    vi.advanceTimersByTime(10_001);
    const afterReset = await limiter.check('user-rate-1', 5, 10_000);
    expect(afterReset.allowed).toBe(true);
  });

  it('returns HTTP 429 on 6th message via API route', async () => {
    chatModerationService.setProvider({
      name: 'mock-gemini',
      evaluate: async () => ({ allowed: true, category: 'SAFE', reason: '' }),
    });
    vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
    vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
    vi.spyOn(chatRepository, 'createApproved').mockResolvedValue({
      id: 'msg-x',
      matchId: 'demo',
      user: { id: 'fan-1', name: 'Cricket Fan' },
      text: 'Go India!',
      createdAt: new Date().toISOString(),
    });

    for (let i = 0; i < 5; i++) {
      const r = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Go India! ${i}` });
      expect(r.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'One too many' });
    expect(sixth.status).toBe(429);
    expect(sixth.headers['retry-after']).toBeDefined();
  });

  it('retries transient HTTP 429 once in GeminiModerationProvider while staying fail-closed', async () => {
    resetGeminiCooldownForTests();
    const origKey = process.env['GEMINI_API_KEY'];
    process.env['GEMINI_API_KEY'] = 'test-gemini-key-only';

    try {
      const provider = new GeminiModerationProvider();
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'retry-after': '8' } }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ allowed: false, category: 'ABUSE', reason: 'Slur' }) }],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );

      const decision = await provider.evaluate('unsafe message', new AbortController().signal);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(decision.allowed).toBe(false);
      expect(getGeminiCooldownRemainingMs()).toBeGreaterThan(0);

      // If 429 persists after retry, must fail closed with ServiceUnavailableError (503)
      fetchSpy.mockResolvedValue(new Response('{}', { status: 429 }));
      await expect(
        provider.evaluate('safe message', new AbortController().signal),
      ).rejects.toThrow('Moderation provider returned HTTP 429');
    } finally {
      resetGeminiCooldownForTests();
      if (origKey === undefined) {
        delete process.env['GEMINI_API_KEY'];
      } else {
        process.env['GEMINI_API_KEY'] = origKey;
      }
    }
  });
});
