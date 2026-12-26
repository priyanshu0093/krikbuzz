import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { getPrismaClient } from '../database/prisma.js';
import { simulatorLease } from '../redis/simulatorLease.js';
import { matchRepository } from '../repositories/index.js';
import {
  predictionService,
  type LeaderboardUpdateEvent,
} from '../services/prediction.service.js';
import { ConflictError, NotFoundError, UnprocessableEntityError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  EXTRA_SIMULATOR_SLOT_IDS,
  getActiveDailyFixtures,
  getIstDateAndSessionKey,
  pickRandomMatchFormat,
} from './dailyFixtures.js';
import type { BallEventPayload } from './deliveryGenerator.js';
import { simulateSingleDelivery, StaleSimulatorError } from './matchSimulator.js';

export type SimulatorState = 'running' | 'paused' | 'stopped';

export interface SimulatorStatus {
  matchId: string;
  state: SimulatorState;
  intervalMs: number;
  lastSeq: number | null;
  lastTickAt: string | null;
  consecutiveErrors: number;
  alreadyRunning?: boolean;
}

interface SimulatorEntry {
  matchId: string;
  state: SimulatorState;
  intervalMs: number;
  fenceToken: number | null;
  timer: NodeJS.Timeout | null;
  inFlight: Promise<void> | null;
  lastSeq: number | null;
  lastTickAt: string | null;
  consecutiveErrors: number;
}

export type BallPersistedListener = (event: BallEventPayload) => void;
export type LeaderboardUpdatedListener = (event: LeaderboardUpdateEvent) => void;

export class SimulatorManager {
  public readonly instanceId = crypto.randomUUID();
  private readonly entries = new Map<string, SimulatorEntry>();
  private readonly listeners = new Set<BallPersistedListener>();
  private readonly leaderboardListeners = new Set<LeaderboardUpdatedListener>();
  private lastRotatedSessionKey: string | null = null;

  onBallPersisted(listener: BallPersistedListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onLeaderboardUpdated(listener: LeaderboardUpdatedListener): () => void {
    this.leaderboardListeners.add(listener);
    return () => {
      this.leaderboardListeners.delete(listener);
    };
  }

  private emitLeaderboardUpdated(event: LeaderboardUpdateEvent): void {
    for (const listener of this.leaderboardListeners) {
      try {
        listener(event);
      } catch (err) {
        logger.error({ err, matchId: event.matchId }, 'Leaderboard listener error');
      }
    }
  }

  private emitBallPersisted(event: BallEventPayload): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        logger.error({ err, matchId: event.matchId, seq: event.seq }, 'Ball listener error');
      }
    }
  }

  async start(
    matchId: string,
    options: { intervalMs?: number; client?: PrismaClient } = {},
  ): Promise<SimulatorStatus> {
    const existing = this.entries.get(matchId);
    if (existing && existing.state === 'running') {
      return {
        ...this.toStatus(existing),
        alreadyRunning: true,
      };
    }

    if (existing && existing.state === 'paused') {
      return this.resume(matchId, options);
    }

    const match = await matchRepository.findById(matchId, options.client);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }
    if (match.status !== 'LIVE') {
      throw new UnprocessableEntityError(
        `Cannot start simulator for match '${matchId}' with status ${match.status}`,
      );
    }

    const lease = await simulatorLease.acquire(matchId, this.instanceId, 15_000);
    if (!lease.acquired) {
      throw new ConflictError(`Simulator for match '${matchId}' is owned by another instance`);
    }

    if (lease.fenceToken !== null && options.client) {
      await options.client.$executeRaw`
        UPDATE "matches"
        SET "simulator_owner" = ${this.instanceId}, "simulator_fence_token" = ${lease.fenceToken}
        WHERE "id" = ${matchId} AND "simulator_fence_token" < ${lease.fenceToken}
      `;
    } else if (lease.fenceToken !== null) {
      const { getPrismaClient } = await import('../database/prisma.js');
      await getPrismaClient().$executeRaw`
        UPDATE "matches"
        SET "simulator_owner" = ${this.instanceId}, "simulator_fence_token" = ${lease.fenceToken}
        WHERE "id" = ${matchId} AND "simulator_fence_token" < ${lease.fenceToken}
      `;
    }

    const intervalMs = options.intervalMs ?? env.SIMULATOR_INTERVAL_MS;
    const entry: SimulatorEntry = {
      matchId,
      state: 'running',
      intervalMs,
      fenceToken: lease.fenceToken,
      timer: null,
      inFlight: null,
      lastSeq: null,
      lastTickAt: null,
      consecutiveErrors: 0,
    };

    this.entries.set(matchId, entry);
    this.scheduleNextTick(entry, options.client);

    logger.info({ matchId, intervalMs }, 'Simulator started');
    return this.toStatus(entry);
  }

  async stop(matchId: string): Promise<SimulatorStatus> {
    const entry = this.entries.get(matchId);
    if (!entry) {
      return {
        matchId,
        state: 'stopped',
        intervalMs: env.SIMULATOR_INTERVAL_MS,
        lastSeq: null,
        lastTickAt: null,
        consecutiveErrors: 0,
      };
    }

    entry.state = 'stopped';
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }

    if (entry.inFlight) {
      await entry.inFlight;
    }

    const status = this.toStatus(entry);
    this.entries.delete(matchId);
    await simulatorLease.release(matchId, this.instanceId);
    logger.info({ matchId }, 'Simulator stopped');
    return status;
  }

  pause(matchId: string): SimulatorStatus {
    const entry = this.entries.get(matchId);
    if (!entry || entry.state === 'stopped') {
      throw new UnprocessableEntityError(`Simulator is not running for match '${matchId}'`);
    }

    entry.state = 'paused';
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }

    logger.info({ matchId }, 'Simulator paused');
    return this.toStatus(entry);
  }

  async resume(
    matchId: string,
    options: { intervalMs?: number; client?: PrismaClient } = {},
  ): Promise<SimulatorStatus> {
    const entry = this.entries.get(matchId);
    if (!entry) {
      return this.start(matchId, options);
    }

    if (entry.state === 'running') {
      return {
        ...this.toStatus(entry),
        alreadyRunning: true,
      };
    }

    entry.state = 'running';
    if (options.intervalMs) {
      entry.intervalMs = options.intervalMs;
    }
    this.scheduleNextTick(entry, options.client);

    logger.info({ matchId }, 'Simulator resumed');
    return this.toStatus(entry);
  }

  getStatus(matchId: string): SimulatorStatus {
    const entry = this.entries.get(matchId);
    if (!entry) {
      return {
        matchId,
        state: 'stopped',
        intervalMs: env.SIMULATOR_INTERVAL_MS,
        lastSeq: null,
        lastTickAt: null,
        consecutiveErrors: 0,
      };
    }
    return this.toStatus(entry);
  }

  async recoverLiveMatches(client?: PrismaClient): Promise<string[]> {
    if (env.SIMULATOR_AUTO_START_DEMO) {
      await this.syncDailyFixturesIfNeeded(client);
    }

    const liveMatches = await matchRepository.findLatest({ status: 'LIVE', limit: 50 }, client);
    const started: string[] = [];

    for (const match of liveMatches) {
      if (match.source === 'EXTERNAL') {
        continue;
      }
      if (match.id === 'demo' && !env.SIMULATOR_AUTO_START_DEMO) {
        continue;
      }
      try {
        await predictionService.settleUnsettledCompletedOvers(match.id, client);
        await this.start(match.id, { ...(client ? { client } : {}) });
        started.push(match.id);
      } catch (err) {
        logger.error({ err, matchId: match.id }, 'Failed to recover simulator for live match');
      }
    }

    if (env.SIMULATOR_AUTO_START_DEMO) {
      const db = client ?? getPrismaClient();
      const completedSims = await db.match.findMany({
        where: { source: 'SIMULATOR', status: 'COMPLETED' },
        select: { id: true },
      });
      for (const sim of completedSims) {
        if (!started.includes(sim.id)) {
          try {
            await this.resetSimulatorMatchForLoop(sim.id, client);
            await this.start(sim.id, { ...(client ? { client } : {}) });
            started.push(sim.id);
            logger.info({ matchId: sim.id }, 'Restarted completed simulator match for continuous live loop');
          } catch (err) {
            logger.error({ err, matchId: sim.id }, 'Failed to restart completed simulator match');
          }
        }
      }
    }

    return started;
  }

  async syncDailyFixturesIfNeeded(client?: PrismaClient): Promise<boolean> {
    const { sessionKey } = getIstDateAndSessionKey();
    if (this.lastRotatedSessionKey === sessionKey) {
      return false;
    }

    const activeFixtures = getActiveDailyFixtures();
    const activeSlotIds = new Set(activeFixtures.map((f) => f.slotId));
    const db = client ?? getPrismaClient();

    const demoFormat = pickRandomMatchFormat(20);
    await db.match.updateMany({
      where: { id: 'demo', source: 'SIMULATOR' },
      data: {
        title: `India vs Australia — ${demoFormat.label}`,
        description: `Australia tour of India 2026 • ${demoFormat.label}`,
        oversPerInnings: demoFormat.oversPerInnings,
      },
    });

    for (const fixture of activeFixtures) {
      const existing = await db.match.findUnique({ where: { id: fixture.slotId } });
      const needsUpdate =
        !existing ||
        existing.status !== 'LIVE' ||
        existing.title !== fixture.title ||
        existing.description !== fixture.description ||
        existing.teamA !== fixture.teamA ||
        existing.teamB !== fixture.teamB;

      if (!needsUpdate) {
        continue;
      }

      await db.$transaction(async (tx) => {
        await tx.match.upsert({
          where: { id: fixture.slotId },
          create: {
            id: fixture.slotId,
            title: fixture.title,
            description: fixture.description,
            teamA: fixture.teamA,
            teamB: fixture.teamB,
            teamAPlayers: fixture.teamAPlayers,
            teamBPlayers: fixture.teamBPlayers,
            venue: fixture.venue,
            oversPerInnings: fixture.oversPerInnings,
            status: 'LIVE',
            source: 'SIMULATOR',
            currentInnings: 1,
          },
          update: {
            title: fixture.title,
            description: fixture.description,
            teamA: fixture.teamA,
            teamB: fixture.teamB,
            teamAPlayers: fixture.teamAPlayers,
            teamBPlayers: fixture.teamBPlayers,
            venue: fixture.venue,
            oversPerInnings: fixture.oversPerInnings,
            status: 'LIVE',
            currentInnings: 1,
          },
        });

        await tx.ball.deleteMany({ where: { matchId: fixture.slotId } });
        await tx.predictionSettlement.deleteMany({ where: { matchId: fixture.slotId } });

        await tx.innings.upsert({
          where: { matchId_inningsNumber: { matchId: fixture.slotId, inningsNumber: 1 } },
          create: {
            matchId: fixture.slotId,
            inningsNumber: 1,
            battingTeam: fixture.teamA,
            bowlingTeam: fixture.teamB,
            status: 'IN_PROGRESS',
          },
          update: {
            battingTeam: fixture.teamA,
            bowlingTeam: fixture.teamB,
            status: 'IN_PROGRESS',
            totalRuns: 0,
            totalWickets: 0,
            legalBalls: 0,
            extras: 0,
          },
        });

        await tx.innings.upsert({
          where: { matchId_inningsNumber: { matchId: fixture.slotId, inningsNumber: 2 } },
          create: {
            matchId: fixture.slotId,
            inningsNumber: 2,
            battingTeam: fixture.teamB,
            bowlingTeam: fixture.teamA,
            status: 'NOT_STARTED',
          },
          update: {
            battingTeam: fixture.teamB,
            bowlingTeam: fixture.teamA,
            status: 'NOT_STARTED',
            totalRuns: 0,
            totalWickets: 0,
            legalBalls: 0,
            extras: 0,
          },
        });
      });

      logger.info(
        { matchId: fixture.slotId, title: fixture.title, sessionKey },
        'Activated daily simulator fixture',
      );
    }

    for (const slotId of EXTRA_SIMULATOR_SLOT_IDS) {
      if (!activeSlotIds.has(slotId)) {
        await this.stop(slotId);
        await db.match.updateMany({
          where: { id: slotId, source: 'SIMULATOR', status: 'LIVE' },
          data: { status: 'COMPLETED' },
        });
      }
    }

    this.lastRotatedSessionKey = sessionKey;
    return true;
  }

  private async resetSimulatorMatchForLoop(matchId: string, client?: PrismaClient): Promise<void> {
    const db = client ?? getPrismaClient();
    await db.$transaction(async (tx) => {
      await tx.ball.deleteMany({ where: { matchId } });
      await tx.predictionSettlement.deleteMany({ where: { matchId } });
      await tx.innings.updateMany({
        where: { matchId, inningsNumber: 1 },
        data: { status: 'IN_PROGRESS', totalRuns: 0, totalWickets: 0, legalBalls: 0, extras: 0 },
      });
      await tx.innings.updateMany({
        where: { matchId, inningsNumber: { gt: 1 } },
        data: { status: 'NOT_STARTED', totalRuns: 0, totalWickets: 0, legalBalls: 0, extras: 0 },
      });
      await tx.match.update({
        where: { id: matchId },
        data: { status: 'LIVE', currentInnings: 1 },
      });
    });
  }

  async stopAll(): Promise<void> {
    const matchIds = Array.from(this.entries.keys());
    await Promise.all(matchIds.map((id) => this.stop(id)));
  }

  private computeNextDelayMs(baseIntervalMs: number): number {
    if (baseIntervalMs <= 3000) {
      return baseIntervalMs;
    }
    // Natural +/-35% variation per delivery (e.g. 45s base -> ~29s to ~61s per ball)
    const factor = 0.65 + Math.random() * 0.7;
    return Math.round(baseIntervalMs * factor);
  }

  private scheduleNextTick(entry: SimulatorEntry, client?: PrismaClient): void {
    if (entry.state !== 'running') {
      return;
    }

    const delayMs = this.computeNextDelayMs(entry.intervalMs);
    entry.timer = setTimeout(() => {
      entry.inFlight = this.runTick(entry, client).finally(() => {
        entry.inFlight = null;
        if (entry.state === 'running') {
          this.scheduleNextTick(entry, client);
        }
      });
    }, delayMs);
  }

  private async runTick(entry: SimulatorEntry, client?: PrismaClient): Promise<void> {
    if (entry.state !== 'running') {
      return;
    }

    try {
      if (entry.fenceToken !== null) {
        const renewed = await simulatorLease.renew(entry.matchId, this.instanceId, 15_000);
        if (!renewed) {
          entry.state = 'stopped';
          this.entries.delete(entry.matchId);
          return;
        }
      }

      const result = await simulateSingleDelivery(entry.matchId, {
        ...(client ? { client } : {}),
        ...(entry.fenceToken !== null ? { fenceToken: entry.fenceToken } : {}),
      });
      entry.consecutiveErrors = 0;
      entry.lastTickAt = new Date().toISOString();

      if (result.event) {
        entry.lastSeq = result.event.seq;
        this.emitBallPersisted(result.event);
      }

      if (result.leaderboardEvent) {
        this.emitLeaderboardUpdated(result.leaderboardEvent);
      }

      if (result.matchCompleted) {
        if (
          (entry.matchId === 'demo' || entry.matchId.startsWith('sim-')) &&
          env.SIMULATOR_AUTO_START_DEMO
        ) {
          await this.resetSimulatorMatchForLoop(entry.matchId, client);
          logger.info({ matchId: entry.matchId }, 'Simulator match completed; looped back to Innings 1');
        } else {
          entry.state = 'stopped';
          this.entries.delete(entry.matchId);
          await simulatorLease.release(entry.matchId, this.instanceId);
          logger.info({ matchId: entry.matchId }, 'Simulator stopped on match completion');
        }
      }
    } catch (err) {
      entry.consecutiveErrors += 1;
      logger.error(
        {
          err,
          matchId: entry.matchId,
          consecutiveErrors: entry.consecutiveErrors,
        },
        'Simulator tick failed',
      );

      if (
        err instanceof NotFoundError ||
        err instanceof UnprocessableEntityError ||
        err instanceof StaleSimulatorError
      ) {
        entry.state = 'stopped';
        this.entries.delete(entry.matchId);
        await simulatorLease.release(entry.matchId, this.instanceId);
      }
    }
  }

  private toStatus(entry: SimulatorEntry): SimulatorStatus {
    return {
      matchId: entry.matchId,
      state: entry.state,
      intervalMs: entry.intervalMs,
      lastSeq: entry.lastSeq,
      lastTickAt: entry.lastTickAt,
      consecutiveErrors: entry.consecutiveErrors,
    };
  }
}

export const simulatorManager = new SimulatorManager();
