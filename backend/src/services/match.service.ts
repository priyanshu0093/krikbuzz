import crypto from 'node:crypto';
import type { Ball, InningsStatus, Match, MatchStatus, Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import { withTransaction } from '../database/transaction.js';
import { CACHE_KEYS, redisCache } from '../redis/redisCache.js';
import {
  ballRepository,
  inningsRepository,
  matchRepository,
  type ListMatchesFilter,
} from '../repositories/index.js';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '../utils/errors.js';
import { computeMatchScoreboard, type MatchScoreboard } from './scoreboard.service.js';

export interface CreateMatchInput {
  id?: string;
  title: string;
  description?: string | null;
  teamA: string;
  teamB: string;
  teamAPlayers?: string[];
  teamBPlayers?: string[];
  venue?: string | null;
  startTime?: string;
  oversPerInnings?: number;
}

export interface UpdateMatchInput {
  title?: string;
  description?: string | null;
  teamA?: string;
  teamB?: string;
  teamAPlayers?: string[];
  teamBPlayers?: string[];
  venue?: string | null;
  startTime?: string | null;
  oversPerInnings?: number;
  currentInnings?: number;
}

export interface CreateInningsInput {
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  status?: InningsStatus;
}

export class MatchService {
  private readonly matchesListCache = new Map<
    string,
    { expiresAt: number; value: { matches: Match[]; total: number; page: number; limit: number } }
  >();
  private readonly scoreboardMemCache = new Map<
    string,
    { expiresAt: number; value: MatchScoreboard }
  >();
  private readonly ballsZeroMemCache = new Map<
    string,
    { expiresAt: number; value: { balls: Array<Ball & { inningsNumber: number }>; hasMore: boolean; nextSeq: number } }
  >();

  invalidateMatchCaches(matchId?: string): void {
    this.matchesListCache.clear();
    if (matchId) {
      this.scoreboardMemCache.delete(matchId);
      for (const key of this.ballsZeroMemCache.keys()) {
        if (key.startsWith(`${matchId}:`)) {
          this.ballsZeroMemCache.delete(key);
        }
      }
    } else {
      this.scoreboardMemCache.clear();
      this.ballsZeroMemCache.clear();
    }
  }

  private getDb(client?: PrismaClient): PrismaClient {
    return client ?? getPrismaClient();
  }

  async listMatches(
    filter: ListMatchesFilter = {},
    client?: PrismaClient,
  ): Promise<{ matches: Match[]; total: number; page: number; limit: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const cacheKey = !client
      ? JSON.stringify({
          status: filter.status ?? null,
          team: filter.team ?? null,
          page,
          limit,
          sortBy: filter.sortBy ?? 'startTime',
          sortOrder: filter.sortOrder ?? 'desc',
        })
      : null;

    if (cacheKey) {
      const hit = this.matchesListCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const db = this.getDb(client);
    const result = await matchRepository.findMany({ ...filter, page, limit }, db);
    const response = {
      matches: result.matches,
      total: result.total,
      page,
      limit,
    };

    if (cacheKey) {
      if (this.matchesListCache.size > 50) {
        this.matchesListCache.clear();
      }
      this.matchesListCache.set(cacheKey, {
        expiresAt: Date.now() + 2000,
        value: response,
      });
    }

    return response;
  }

  async getMatchById(matchId: string, client?: PrismaClient) {
    const db = this.getDb(client);
    const match = await matchRepository.findByIdWithInnings(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }
    return match;
  }

  async getMatchScoreboard(matchId: string, client?: PrismaClient): Promise<MatchScoreboard> {
    if (!client) {
      const memHit = this.scoreboardMemCache.get(matchId);
      if (memHit && memHit.expiresAt > Date.now()) {
        return memHit.value;
      }
      const cached = await redisCache.get<MatchScoreboard>(CACHE_KEYS.matchScoreboard(matchId));
      if (cached) {
        this.scoreboardMemCache.set(matchId, { expiresAt: Date.now() + 2500, value: cached });
        return cached;
      }
    }

    const db = this.getDb(client);
    const [match, allBalls] = await Promise.all([
      matchRepository.findByIdWithInnings(matchId, db),
      ballRepository.findAllByMatch(matchId, db),
    ]);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const ballsByInningsId = new Map<string, Ball[]>();
    for (const ball of allBalls) {
      const list = ballsByInningsId.get(ball.inningsId) ?? [];
      list.push(ball);
      ballsByInningsId.set(ball.inningsId, list);
    }

    const scoreboard = computeMatchScoreboard(match, match.innings, ballsByInningsId);
    if (!client) {
      this.scoreboardMemCache.set(matchId, { expiresAt: Date.now() + 2500, value: scoreboard });
      void redisCache.set(CACHE_KEYS.matchScoreboard(matchId), scoreboard, 5);
    }
    return scoreboard;
  }

  async getBallsSince(
    matchId: string,
    sinceSeq: number,
    limit = 200,
    client?: PrismaClient,
  ): Promise<{ balls: Array<Ball & { inningsNumber: number }>; hasMore: boolean; nextSeq: number }> {
    const zeroCacheKey =
      !client && process.env['NODE_ENV'] !== 'test' && sinceSeq === 0
        ? `${matchId}:${limit}`
        : null;
    if (zeroCacheKey) {
      const hit = this.ballsZeroMemCache.get(zeroCacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const db = this.getDb(client);
    const [rows, inningsList] = await Promise.all([
      ballRepository.findByMatchSinceSeq(matchId, sinceSeq, limit + 1, db),
      db.innings.findMany({
        where: { matchId },
        select: { id: true, inningsNumber: true },
      }),
    ]);
    if (rows.length === 0 && inningsList.length === 0) {
      const match = await matchRepository.findById(matchId, db);
      if (!match) {
        throw new NotFoundError(`Match not found: ${matchId}`);
      }
    }
    const inningsNumberById = new Map(inningsList.map((i) => [i.id, i.inningsNumber]));
    const hasMore = rows.length > limit;
    const rawBalls = hasMore ? rows.slice(0, limit) : rows;
    const balls = rawBalls.map((b) => ({
      ...b,
      inningsNumber: inningsNumberById.get(b.inningsId) ?? 1,
    }));
    const lastBall = balls.at(-1);

    const response = {
      balls,
      hasMore,
      nextSeq: lastBall ? lastBall.seq : sinceSeq,
    };

    if (zeroCacheKey && response.balls.length > 0) {
      if (this.ballsZeroMemCache.size > 40) {
        this.ballsZeroMemCache.clear();
      }
      this.ballsZeroMemCache.set(zeroCacheKey, {
        expiresAt: Date.now() + 2000,
        value: response,
      });
    }

    return response;
  }

  async createMatch(input: CreateMatchInput, client?: PrismaClient) {
    const db = this.getDb(client);
    const matchId = input.id ?? `match_${crypto.randomBytes(6).toString('hex')}`;

    const existing = await matchRepository.findById(matchId, db);
    if (existing) {
      throw new ConflictError(`Match with ID '${matchId}' already exists`);
    }

    return withTransaction(
      async (tx) => {
        const match = await matchRepository.upsert(
          {
            id: matchId,
            title: input.title,
            description: input.description ?? null,
            teamA: input.teamA,
            teamB: input.teamB,
            ...(input.teamAPlayers ? { teamAPlayers: input.teamAPlayers } : {}),
            ...(input.teamBPlayers ? { teamBPlayers: input.teamBPlayers } : {}),
            status: 'SCHEDULED',
            currentInnings: 1,
            venue: input.venue ?? null,
            startTime: input.startTime ? new Date(input.startTime) : null,
            oversPerInnings: input.oversPerInnings ?? 20,
          },
          tx,
        );

        const innings1 = await inningsRepository.upsert(
          {
            matchId: match.id,
            inningsNumber: 1,
            battingTeam: input.teamA,
            bowlingTeam: input.teamB,
            status: 'NOT_STARTED',
          },
          tx,
        );

        const innings2 = await inningsRepository.upsert(
          {
            matchId: match.id,
            inningsNumber: 2,
            battingTeam: input.teamB,
            bowlingTeam: input.teamA,
            status: 'NOT_STARTED',
          },
          tx,
        );

        return { ...match, innings: [innings1, innings2] };
      },
      undefined,
      db,
    ).then((created) => {
      if (!client) this.invalidateMatchCaches();
      return created;
    });
  }

  async updateMatchConfig(
    matchId: string,
    input: UpdateMatchInput,
    client?: PrismaClient,
  ): Promise<Match> {
    const db = this.getDb(client);
    const existing = await matchRepository.findById(matchId, db);
    if (!existing) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    if (existing.status === 'COMPLETED') {
      throw new UnprocessableEntityError('Cannot modify configuration of a completed match');
    }

    const updateData: Prisma.MatchUpdateInput = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.teamA !== undefined ? { teamA: input.teamA } : {}),
      ...(input.teamB !== undefined ? { teamB: input.teamB } : {}),
      ...(input.teamAPlayers !== undefined ? { teamAPlayers: input.teamAPlayers } : {}),
      ...(input.teamBPlayers !== undefined ? { teamBPlayers: input.teamBPlayers } : {}),
      ...(input.venue !== undefined ? { venue: input.venue } : {}),
      ...(input.startTime !== undefined
        ? { startTime: input.startTime ? new Date(input.startTime) : null }
        : {}),
      ...(input.oversPerInnings !== undefined ? { oversPerInnings: input.oversPerInnings } : {}),
      ...(input.currentInnings !== undefined ? { currentInnings: input.currentInnings } : {}),
    };

    const updated = await matchRepository.update(matchId, updateData, db);
    if (!client) this.invalidateMatchCaches(matchId);
    return updated;
  }

  async startMatch(matchId: string, client?: PrismaClient): Promise<Match> {
    const db = this.getDb(client);
    const existing = await matchRepository.findById(matchId, db);
    if (!existing) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    if (existing.status === 'COMPLETED') {
      throw new UnprocessableEntityError('Cannot start a match that is already COMPLETED');
    }
    if (existing.status === 'LIVE') {
      return existing;
    }

    return withTransaction(
      async (tx) => {
        const updated = await matchRepository.updateStatus(matchId, 'LIVE', 1, tx);
        const firstInnings = await inningsRepository.findByMatchAndNumber(matchId, 1, tx);
        if (firstInnings && firstInnings.status === 'NOT_STARTED') {
          await tx.innings.update({
            where: { id: firstInnings.id },
            data: { status: 'IN_PROGRESS' },
          });
        }
        return updated;
      },
      undefined,
      db,
    ).then((updated) => {
      if (!client) this.invalidateMatchCaches(matchId);
      return updated;
    });
  }

  async completeMatch(matchId: string, client?: PrismaClient): Promise<Match> {
    const db = this.getDb(client);
    const existing = await matchRepository.findById(matchId, db);
    if (!existing) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    if (existing.status === 'SCHEDULED') {
      throw new UnprocessableEntityError('Cannot complete a match that has not started');
    }
    if (existing.status === 'COMPLETED') {
      return existing;
    }

    return withTransaction(
      async (tx) => {
        await tx.innings.updateMany({
          where: { matchId, status: 'IN_PROGRESS' },
          data: { status: 'COMPLETED' },
        });
        return matchRepository.updateStatus(matchId, 'COMPLETED' as MatchStatus, undefined, tx);
      },
      undefined,
      db,
    ).then((updated) => {
      if (!client) this.invalidateMatchCaches(matchId);
      return updated;
    });
  }

  async createInnings(matchId: string, input: CreateInningsInput, client?: PrismaClient) {
    const db = this.getDb(client);
    const match = await matchRepository.findById(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const existingInnings = await inningsRepository.findByMatchAndNumber(
      matchId,
      input.inningsNumber,
      db,
    );
    if (existingInnings) {
      throw new ConflictError(
        `Innings ${input.inningsNumber} already exists for match '${matchId}'`,
      );
    }

    return inningsRepository.upsert(
      {
        matchId,
        inningsNumber: input.inningsNumber,
        battingTeam: input.battingTeam,
        bowlingTeam: input.bowlingTeam,
        status: input.status ?? 'NOT_STARTED',
      },
      db,
    );
  }
}

export const matchService = new MatchService();
