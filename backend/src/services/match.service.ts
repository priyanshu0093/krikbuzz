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
  private getDb(client?: PrismaClient): PrismaClient {
    return client ?? getPrismaClient();
  }

  async listMatches(
    filter: ListMatchesFilter = {},
    client?: PrismaClient,
  ): Promise<{ matches: Match[]; total: number; page: number; limit: number }> {
    const db = this.getDb(client);
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const result = await matchRepository.findMany({ ...filter, page, limit }, db);
    return {
      matches: result.matches,
      total: result.total,
      page,
      limit,
    };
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
      const cached = await redisCache.get<MatchScoreboard>(CACHE_KEYS.matchScoreboard(matchId));
      if (cached) {
        return cached;
      }
    }

    const db = this.getDb(client);
    const match = await matchRepository.findByIdWithInnings(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const allBalls = await ballRepository.findAllByMatch(matchId, db);
    const ballsByInningsId = new Map<string, Ball[]>();
    for (const ball of allBalls) {
      const list = ballsByInningsId.get(ball.inningsId) ?? [];
      list.push(ball);
      ballsByInningsId.set(ball.inningsId, list);
    }

    const scoreboard = computeMatchScoreboard(match, match.innings, ballsByInningsId);
    if (!client) {
      await redisCache.set(CACHE_KEYS.matchScoreboard(matchId), scoreboard, 5);
    }
    return scoreboard;
  }

  async getBallsSince(
    matchId: string,
    sinceSeq: number,
    limit = 200,
    client?: PrismaClient,
  ): Promise<{ balls: Ball[]; hasMore: boolean; nextSeq: number }> {
    const db = this.getDb(client);
    const match = await matchRepository.findById(matchId, db);
    if (!match) {
      throw new NotFoundError(`Match not found: ${matchId}`);
    }

    const rows = await ballRepository.findByMatchSinceSeq(matchId, sinceSeq, limit + 1, db);
    const hasMore = rows.length > limit;
    const balls = hasMore ? rows.slice(0, limit) : rows;
    const lastBall = balls.at(-1);

    return {
      balls,
      hasMore,
      nextSeq: lastBall ? lastBall.seq : sinceSeq,
    };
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
    );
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

    return matchRepository.update(matchId, updateData, db);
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
    );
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
    );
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
