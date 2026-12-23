import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { simulatorLease } from '../redis/simulatorLease.js';
import { matchRepository } from '../repositories/index.js';
import {
  predictionService,
  type LeaderboardUpdateEvent,
} from '../services/prediction.service.js';
import { ConflictError, NotFoundError, UnprocessableEntityError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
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
    const liveMatches = await matchRepository.findLatest({ status: 'LIVE', limit: 50 }, client);
    const started: string[] = [];

    for (const match of liveMatches) {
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

    return started;
  }

  async stopAll(): Promise<void> {
    const matchIds = Array.from(this.entries.keys());
    await Promise.all(matchIds.map((id) => this.stop(id)));
  }

  private scheduleNextTick(entry: SimulatorEntry, client?: PrismaClient): void {
    if (entry.state !== 'running') {
      return;
    }

    entry.timer = setTimeout(() => {
      entry.inFlight = this.runTick(entry, client).finally(() => {
        entry.inFlight = null;
        if (entry.state === 'running') {
          this.scheduleNextTick(entry, client);
        }
      });
    }, entry.intervalMs);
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
        entry.state = 'stopped';
        this.entries.delete(entry.matchId);
        await simulatorLease.release(entry.matchId, this.instanceId);
        logger.info({ matchId: entry.matchId }, 'Simulator stopped on match completion');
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
