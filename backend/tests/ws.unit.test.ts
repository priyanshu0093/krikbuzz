import http from 'node:http';
import type { Ball, Match, User } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { env } from '../src/config/env.js';
import { ballRepository, inningsRepository, matchRepository, userRepository } from '../src/repositories/index.js';
import type { BallEventPayload } from '../src/simulator/deliveryGenerator.js';
import { attachWebSocketServer, type WsServerRuntime } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'ws-unit-test-jwt-secret-at-least-32-chars';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    name: 'Test Fan',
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

function makeBallEvent(seq: number, matchId = 'demo'): BallEventPayload {
  return {
    type: 'ball',
    seq,
    matchId,
    inningsNumber: 1,
    overNumber: Math.floor((seq - 1) / 6),
    ballNumber: ((seq - 1) % 6) + 1,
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
    commentary: 'FOUR!',
    createdAt: new Date().toISOString(),
  };
}

function makeBallRow(seq: number, matchId = 'demo'): Ball {
  return {
    id: `ball-${seq}`,
    matchId,
    inningsId: 'inn-1',
    seq,
    overNumber: Math.floor((seq - 1) / 6),
    ballNumber: ((seq - 1) % 6) + 1,
    batter: 'Rohit Sharma',
    nonStriker: 'Virat Kohli',
    bowler: 'Mitchell Starc',
    runs: 4,
    extras: 0,
    extraType: 'NONE',
    secondaryExtras: 0,
    secondaryExtraType: null,
    totalRuns: 4,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    commentary: 'FOUR!',
    createdAt: new Date(),
  };
}

async function startTestServer(
  heartbeatIntervalMs = 30_000,
): Promise<{ server: http.Server; runtime: WsServerRuntime; port: number }> {
  const app = createApp();
  const server = http.createServer(app);
  const runtime = await attachWebSocketServer(server, {
    redisUrl: '',
    heartbeatIntervalMs,
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, runtime, port };
}

async function stopTestServer(server: http.Server, runtime: WsServerRuntime): Promise<void> {
  await runtime.close();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

describe('WebSocket Hub, Auth, Replay & 50-Client Load (Unit)', () => {
  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects invalid JWT, expired JWT, query-param JWT, inactive user, and unknown match', async () => {
    const { server, runtime, port } = await startTestServer();
    try {
      vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
      vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());

      // Invalid JWT -> 401
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
            headers: { Authorization: 'Bearer invalid.jwt.token' },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(401);

      // Expired JWT -> 401
      const expired = jwt.sign({ role: 'FAN' }, TEST_JWT_SECRET, {
        subject: 'user-1',
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        expiresIn: '-5s',
      });
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
            headers: { Authorization: `Bearer ${expired}` },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(401);

      // Token in query param (no header/cookie) -> 401
      const validToken = signAccessToken({ id: 'user-1', role: 'FAN' });
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(
            `ws://127.0.0.1:${port}/ws?matchId=demo&since=0&token=${validToken}`,
          );
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(401);

      // Inactive user -> 401
      vi.spyOn(userRepository, 'findById').mockResolvedValueOnce(makeUser({ isActive: false }));
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
            headers: { Authorization: `Bearer ${validToken}` },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(401);

      // Unknown match -> 404
      vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
      vi.spyOn(matchRepository, 'findById').mockResolvedValueOnce(null);
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=unknown&since=0`, {
            headers: { Authorization: `Bearer ${validToken}` },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(404);
    } finally {
      await stopTestServer(server, runtime);
    }
  });

  it('supports single-use HttpOnly ws-ticket authentication for browser clients', async () => {
    const { server, runtime, port } = await startTestServer();
    try {
      vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
      vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
      vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([]);

      const token = signAccessToken({ id: 'user-1', role: 'FAN' });
      const ticketRes = await request(server)
        .post('/api/auth/ws-ticket')
        .set('Authorization', `Bearer ${token}`);
      expect(ticketRes.status).toBe(200);
      const cookie = ticketRes.headers['set-cookie']?.[0] ?? '';
      expect(cookie).toContain('kb_ws_ticket=');

      const cookiePair = cookie.split(';')[0] ?? '';

      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
          headers: { Cookie: cookiePair },
        });
        ws.on('open', () => {
          ws.close();
          resolve();
        });
        ws.on('error', reject);
      });

      // Reusing single-use ticket must be rejected
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
            headers: { Cookie: cookiePair },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(401);
    } finally {
      await stopTestServer(server, runtime);
    }
  });

  it('replays missed balls and merges overlapping/buffered live balls in exact sequence order without duplicates', async () => {
    const { server, runtime, port } = await startTestServer();
    try {
      vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser({ role: 'ADMIN' }));
      vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
      vi.spyOn(inningsRepository, 'findByMatchId').mockResolvedValue([
        {
          id: 'inn-1',
          matchId: 'demo',
          inningsNumber: 1,
          battingTeam: 'India',
          bowlingTeam: 'Australia',
          totalRuns: 0,
          totalWickets: 0,
          legalBalls: 0,
          extras: 0,
          status: 'IN_PROGRESS',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      let resolveReplay!: (rows: Ball[]) => void;
      const replayPromise = new Promise<Ball[]>((resolve) => {
        resolveReplay = resolve;
      });
      vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockReturnValueOnce(replayPromise);

      const adminToken = signAccessToken({ id: 'user-1', role: 'ADMIN' });
      const receivedSeqs: number[] = [];

      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=100`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      await new Promise<void>((resolve) => ws.on('open', resolve));

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as BallEventPayload;
        receivedSeqs.push(msg.seq);
      });

      // Wait a tick for replay query to be in-flight, then broadcast live balls 102 (overlap!), 103
      await new Promise((r) => setTimeout(r, 20));
      await runtime.publishBall(makeBallEvent(102));
      await runtime.publishBall(makeBallEvent(103));

      // Now resolve DB replay with 101, 102
      resolveReplay([makeBallRow(101), makeBallRow(102)]);
      await new Promise((r) => setTimeout(r, 30));

      // Now broadcast live 104
      await runtime.publishBall(makeBallEvent(104));
      await new Promise((r) => setTimeout(r, 30));

      expect(receivedSeqs).toEqual([101, 102, 103, 104]);
      ws.close();
      await new Promise((r) => setTimeout(r, 20));
      expect(runtime.hub.getMetrics().activeConnections).toBe(0);
    } finally {
      await stopTestServer(server, runtime);
    }
  });

  it('fans out 20 ball events to 50 simultaneous WebSocket clients with zero missing or duplicate sequences and <1s latency', async () => {
    const { server, runtime, port } = await startTestServer();
    try {
      vi.spyOn(userRepository, 'findById').mockImplementation(async (id) => makeUser({ id }));
      vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
      vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([]);

      const clientCount = 50;
      const eventCount = 20;
      const sockets: WebSocket[] = [];
      const receivedByClient: number[][] = Array.from({ length: clientCount }, () => []);
      const latenciesMs: number[] = [];

      await Promise.all(
        Array.from({ length: clientCount }, (_, idx) => {
          const token = signAccessToken({ id: `load-user-${idx}`, role: 'FAN' });
          return new Promise<void>((resolve, reject) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            sockets.push(ws);
            ws.on('open', () => resolve());
            ws.on('error', reject);
            ws.on('message', (raw) => {
              const msg = JSON.parse(raw.toString()) as BallEventPayload;
              receivedByClient[idx]?.push(msg.seq);
              latenciesMs.push(Date.now() - Date.parse(msg.createdAt));
            });
          });
        }),
      );

      // Wait briefly for all 50 connections to finish replay -> LIVE
      await new Promise((r) => setTimeout(r, 50));
      expect(runtime.hub.getMetrics().activeConnections).toBe(clientCount);

      for (let seq = 1; seq <= eventCount; seq++) {
        await runtime.publishBall(makeBallEvent(seq));
      }

      await new Promise((r) => setTimeout(r, 100));

      const expectedSeqs = Array.from({ length: eventCount }, (_, i) => i + 1);
      for (let idx = 0; idx < clientCount; idx++) {
        expect(receivedByClient[idx]).toEqual(expectedSeqs);
      }

      const maxLatency = Math.max(...latenciesMs);
      expect(latenciesMs).toHaveLength(clientCount * eventCount);
      expect(maxLatency).toBeLessThan(1000);

      for (const ws of sockets) {
        ws.close();
      }
      await new Promise((r) => setTimeout(r, 30));
      expect(runtime.hub.getMetrics().activeConnections).toBe(0);
    } finally {
      await stopTestServer(server, runtime);
    }
  });

  it('validates Origin header, handles ping/pong & malformed frames, allows multiple tabs, and resolves Innings 2 during replay', async () => {
    const mutableEnv = env as unknown as {
      CORS_ORIGIN: string;
      WS_MAX_CONNECTIONS_PER_IP: number;
    };
    const origCors = mutableEnv.CORS_ORIGIN;
    const origIpCap = mutableEnv.WS_MAX_CONNECTIONS_PER_IP;
    mutableEnv.CORS_ORIGIN = 'https://krikbuzz-frontend-swart.vercel.app';

    const { server, runtime, port } = await startTestServer();
    try {
      vi.spyOn(userRepository, 'findById').mockResolvedValue(makeUser());
      vi.spyOn(matchRepository, 'findById').mockResolvedValue(makeMatch());
      vi.spyOn(inningsRepository, 'findByMatchId').mockResolvedValue([
        {
          id: 'inn-1',
          matchId: 'demo',
          inningsNumber: 1,
          battingTeam: 'India',
          bowlingTeam: 'Australia',
          totalRuns: 150,
          totalWickets: 4,
          legalBalls: 120,
          extras: 5,
          status: 'COMPLETED',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'inn-2',
          matchId: 'demo',
          inningsNumber: 2,
          battingTeam: 'Australia',
          bowlingTeam: 'India',
          totalRuns: 12,
          totalWickets: 0,
          legalBalls: 6,
          extras: 0,
          status: 'IN_PROGRESS',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);
      vi.spyOn(ballRepository, 'findByMatchSinceSeq').mockResolvedValue([
        { ...makeBallRow(121), inningsId: 'inn-2' },
      ]);

      const token = signAccessToken({ id: 'user-1', role: 'FAN' });

      // Untrusted browser Origin must be rejected (403)
      await expect(
        new Promise((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=120`, {
            headers: {
              Authorization: `Bearer ${token}`,
              Origin: 'https://evil.example.com',
            },
          });
          ws.on('open', () => resolve('opened'));
          ws.on('unexpected-response', (_req, res) => reject(res.statusCode));
        }),
      ).rejects.toBe(403);

      // Multiple tabs (3 sockets for same user) with trusted Origin resolve inningsNumber=2 and reply to ping
      const tab1Msgs: Record<string, unknown>[] = [];
      const tab2Msgs: Record<string, unknown>[] = [];
      const tabs = await Promise.all([0, 1, 2].map((tabIdx) =>
        new Promise<WebSocket>((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=120`, {
            headers: {
              Authorization: `Bearer ${token}`,
              Origin: 'https://krikbuzz-frontend-swart.vercel.app',
            },
          });
          ws.on('open', () => resolve(ws));
          ws.on('error', reject);
          ws.on('message', (raw) => {
            const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
            if (tabIdx === 0) tab1Msgs.push(parsed);
            if (tabIdx === 1) tab2Msgs.push(parsed);
          });
        }),
      ));

      await new Promise((r) => setTimeout(r, 40));
      expect(tab1Msgs[0]?.['inningsNumber']).toBe(2);
      expect(tab2Msgs[0]?.['inningsNumber']).toBe(2);

      // Send malformed frame + ping frame
      tabs[0]!.send('not-valid-json');
      tabs[0]!.send(JSON.stringify({ type: 'ping' }));
      await new Promise((r) => setTimeout(r, 30));
      expect(tab1Msgs.some((m) => m['type'] === 'pong')).toBe(true);

      // Per-IP cap rejection when exceeded
      mutableEnv.WS_MAX_CONNECTIONS_PER_IP = 3;
      const tokenOther = signAccessToken({ id: 'user-2', role: 'FAN' });
      const closedCode = await new Promise<number>((resolve) => {
        const ws4 = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=120`, {
          headers: { Authorization: `Bearer ${tokenOther}` },
        });
        ws4.on('close', (code) => resolve(code));
      });
      expect(closedCode).toBe(1008);

      for (const ws of tabs) ws.close();
    } finally {
      mutableEnv.CORS_ORIGIN = origCors;
      mutableEnv.WS_MAX_CONNECTIONS_PER_IP = origIpCap;
      await stopTestServer(server, runtime);
    }
  });
});
