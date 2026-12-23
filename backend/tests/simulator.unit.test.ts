import type { Innings, Match } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/auth/jwt.js';
import { matchRepository, userRepository } from '../src/repositories/index.js';
import {
  DEFAULT_DELIVERY_WEIGHTS,
  generateDelivery,
  type DeliveryOutcomeKind,
  type DeliveryWeights,
} from '../src/simulator/deliveryGenerator.js';
import * as matchSimulator from '../src/simulator/matchSimulator.js';
import { SimulatorManager } from '../src/simulator/simulatorManager.js';
import { NotFoundError } from '../src/utils/errors.js';

const TEST_JWT_SECRET = 'simulator-unit-test-jwt-secret-32-chars';

const sampleMatch: Pick<Match, 'teamA' | 'teamB' | 'teamAPlayers' | 'teamBPlayers'> = {
  teamA: 'India',
  teamB: 'Australia',
  teamAPlayers: ['Rohit Sharma', 'Virat Kohli', 'Suryakumar Yadav'],
  teamBPlayers: ['Travis Head', 'Pat Cummins', 'Mitchell Starc'],
};

const sampleInnings: Pick<Innings, 'battingTeam' | 'legalBalls' | 'totalWickets'> = {
  battingTeam: 'India',
  legalBalls: 5,
  totalWickets: 0,
};

function singleOutcomeWeights(target: DeliveryOutcomeKind): DeliveryWeights {
  const w: Record<DeliveryOutcomeKind, number> = {
    DOT: 0,
    ONE: 0,
    TWO: 0,
    THREE: 0,
    FOUR: 0,
    SIX: 0,
    WIDE: 0,
    NO_BALL: 0,
    BYE: 0,
    LEG_BYE: 0,
    WICKET: 0,
  };
  w[target] = 100;
  return w;
}

describe('Cricket Delivery Generator (Unit)', () => {
  it('generates consistent legal deliveries (DOT, ONE, FOUR, SIX, BYE, LEG_BYE)', () => {
    const dot = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('DOT'),
    });
    expect(dot.isLegal).toBe(true);
    expect(dot.runs).toBe(0);
    expect(dot.extras).toBe(0);
    expect(dot.extraType).toBe('NONE');
    expect(dot.overNumber).toBe(0);
    expect(dot.ballNumber).toBe(6);

    const four = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('FOUR'),
    });
    expect(four.isLegal).toBe(true);
    expect(four.runs).toBe(4);

    const bye = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('BYE'),
      rng: () => 0.1,
    });
    expect(bye.isLegal).toBe(true);
    expect(bye.runs).toBe(0);
    expect(bye.extras).toBe(1);
    expect(bye.extraType).toBe('BYE');

    const legBye = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('LEG_BYE'),
      rng: () => 0.1,
    });
    expect(legBye.isLegal).toBe(true);
    expect(legBye.runs).toBe(0);
    expect(legBye.extras).toBe(1);
    expect(legBye.extraType).toBe('LEG_BYE');
  });

  it('generates consistent illegal deliveries (WIDE, NO_BALL) and WICKET deliveries', () => {
    const wide = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('WIDE'),
    });
    expect(wide.isLegal).toBe(false);
    expect(wide.extraType).toBe('WIDE');
    expect(wide.extras).toBe(1);
    expect(wide.isWicket).toBe(false);

    const noBall = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('NO_BALL'),
      rng: () => 0.5,
    });
    expect(noBall.isLegal).toBe(false);
    expect(noBall.extraType).toBe('NO_BALL');
    expect(noBall.extras).toBe(1);
    expect(noBall.isWicket).toBe(false);

    const wicket = generateDelivery(sampleMatch, sampleInnings, {
      weights: singleOutcomeWeights('WICKET'),
      rng: () => 0.2,
    });
    expect(wicket.isLegal).toBe(true);
    expect(wicket.isWicket).toBe(true);
    expect(wicket.wicketType).not.toBeNull();
    expect(wicket.dismissedPlayer).toBeTruthy();

    expect(DEFAULT_DELIVERY_WEIGHTS.DOT).toBeGreaterThan(DEFAULT_DELIVERY_WEIGHTS.WICKET);
  });
});

describe('SimulatorManager Lifecycle & Admin RBAC (Unit + Fake Timers)', () => {
  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('supports start, duplicate start prevention, pause, resume, stop, and <= 3s interval ticks', async () => {
    const manager = new SimulatorManager();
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

    let seqCounter = 1;
    const simSpy = vi.spyOn(matchSimulator, 'simulateSingleDelivery').mockImplementation(async () => ({
      event: {
        type: 'ball',
        seq: seqCounter++,
        matchId: 'demo',
        inningsNumber: 1,
        overNumber: 0,
        ballNumber: 1,
        batter: 'Rohit',
        nonStriker: 'Virat',
        bowler: 'Starc',
        runs: 1,
        extras: 0,
        extraType: 'NONE',
        totalRuns: 1,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        commentary: '1 run',
        createdAt: new Date().toISOString(),
      },
      overCompleted: false,
      inningsCompleted: false,
      matchCompleted: false,
    }));

    const startStatus = await manager.start('demo', { intervalMs: 2500 });
    expect(startStatus.state).toBe('running');

    // Duplicate start returns alreadyRunning without creating a second loop
    const dupStatus = await manager.start('demo', { intervalMs: 2500 });
    expect(dupStatus.alreadyRunning).toBe(true);

    // Advance 3 seconds -> at least 1 delivery generated
    await vi.advanceTimersByTimeAsync(3000);
    expect(simSpy).toHaveBeenCalledTimes(1);

    // Pause -> advancing time does not generate deliveries
    const paused = manager.pause('demo');
    expect(paused.state).toBe('paused');
    await vi.advanceTimersByTimeAsync(6000);
    expect(simSpy).toHaveBeenCalledTimes(1);

    // Resume -> deliveries resume
    const resumed = await manager.resume('demo', { intervalMs: 2500 });
    expect(resumed.state).toBe('running');
    await vi.advanceTimersByTimeAsync(2600);
    expect(simSpy).toHaveBeenCalledTimes(2);

    // Stop -> cleans up
    const stopped = await manager.stop('demo');
    expect(stopped.state).toBe('stopped');
  });

  it('handles transient DB failures gracefully and stops on NotFoundError', async () => {
    const manager = new SimulatorManager();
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

    vi.spyOn(matchSimulator, 'simulateSingleDelivery')
      .mockRejectedValueOnce(new Error('DB connection lost'))
      .mockRejectedValueOnce(new NotFoundError('Match gone'));

    await manager.start('demo', { intervalMs: 1000 });

    await vi.advanceTimersByTimeAsync(1050);
    expect(manager.getStatus('demo').consecutiveErrors).toBe(1);
    expect(manager.getStatus('demo').state).toBe('running');

    await vi.advanceTimersByTimeAsync(1050);
    expect(manager.getStatus('demo').state).toBe('stopped');
  });

  it('enforces ADMIN-only access on POST /api/matches/:id/simulate (FAN receives 403)', async () => {
    vi.useRealTimers();
    const app = createApp();

    vi.spyOn(userRepository, 'findById').mockResolvedValue({
      id: 'fan-1',
      name: 'Fan User',
      email: 'fan@example.com',
      passwordHash: 'hash',
      role: 'FAN',
      avatarUrl: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const unauth = await request(app).post('/api/matches/demo/simulate').send({ action: 'start' });
    expect(unauth.status).toBe(401);

    const fanToken = signAccessToken({ id: 'fan-1', role: 'FAN' });
    const fanRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'start' });
    expect(fanRes.status).toBe(403);
  });
});
