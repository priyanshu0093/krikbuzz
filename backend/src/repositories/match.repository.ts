import type { Match, MatchStatus, Prisma } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface UpsertMatchInput {
  id: string;
  title: string;
  description?: string | null;
  teamA: string;
  teamB: string;
  teamAPlayers?: Prisma.InputJsonValue | null;
  teamBPlayers?: Prisma.InputJsonValue | null;
  status?: MatchStatus;
  currentInnings?: number;
  venue?: string | null;
  startTime?: Date | null;
  oversPerInnings?: number;
}

export interface ListMatchesFilter {
  status?: MatchStatus;
  team?: string;
  page?: number;
  limit?: number;
  sortBy?: 'startTime' | 'createdAt' | 'title';
  sortOrder?: 'asc' | 'desc';
}

export class MatchRepository {
  async findById(id: string, db: DbClient = getPrismaClient()): Promise<Match | null> {
    return db.match.findUnique({ where: { id } });
  }

  async findByIdWithInnings(id: string, db: DbClient = getPrismaClient()) {
    return db.match.findUnique({
      where: { id },
      include: {
        innings: {
          orderBy: { inningsNumber: 'asc' },
        },
      },
    });
  }

  async findMany(
    filter: ListMatchesFilter = {},
    db: DbClient = getPrismaClient(),
  ): Promise<{ matches: Match[]; total: number }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.MatchWhereInput = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.team
        ? {
            OR: [
              { teamA: { contains: filter.team, mode: 'insensitive' } },
              { teamB: { contains: filter.team, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const sortBy = filter.sortBy ?? 'startTime';
    const sortOrder = filter.sortOrder ?? 'desc';
    const orderBy: Prisma.MatchOrderByWithRelationInput[] = [
      { [sortBy]: sortOrder },
      { createdAt: 'desc' },
    ];

    const [matches, total] = await Promise.all([
      db.match.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: {
          innings: {
            orderBy: { inningsNumber: 'asc' },
            select: {
              inningsNumber: true,
              battingTeam: true,
              totalRuns: true,
              totalWickets: true,
              legalBalls: true,
              status: true,
            },
          },
        },
      }),
      db.match.count({ where }),
    ]);

    return { matches, total };
  }

  async findLatest(
    options: { status?: MatchStatus; limit?: number } = {},
    db: DbClient = getPrismaClient(),
  ): Promise<Match[]> {
    const { matches } = await this.findMany(
      {
        ...(options.status ? { status: options.status } : {}),
        ...(options.limit ? { limit: options.limit } : {}),
      },
      db,
    );
    return matches;
  }

  async upsert(input: UpsertMatchInput, db: DbClient = getPrismaClient()): Promise<Match> {
    const createData: Prisma.MatchCreateInput = {
      id: input.id,
      title: input.title,
      description: input.description ?? null,
      teamA: input.teamA,
      teamB: input.teamB,
      ...(input.teamAPlayers !== undefined && input.teamAPlayers !== null
        ? { teamAPlayers: input.teamAPlayers }
        : {}),
      ...(input.teamBPlayers !== undefined && input.teamBPlayers !== null
        ? { teamBPlayers: input.teamBPlayers }
        : {}),
      status: input.status ?? 'SCHEDULED',
      currentInnings: input.currentInnings ?? 1,
      venue: input.venue ?? null,
      startTime: input.startTime ?? null,
      oversPerInnings: input.oversPerInnings ?? 20,
    };

    return db.match.upsert({
      where: { id: input.id },
      create: createData,
      update: {
        title: input.title,
        description: input.description ?? null,
        teamA: input.teamA,
        teamB: input.teamB,
        ...(input.teamAPlayers !== undefined && input.teamAPlayers !== null
          ? { teamAPlayers: input.teamAPlayers }
          : {}),
        ...(input.teamBPlayers !== undefined && input.teamBPlayers !== null
          ? { teamBPlayers: input.teamBPlayers }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.currentInnings !== undefined ? { currentInnings: input.currentInnings } : {}),
        venue: input.venue ?? null,
        startTime: input.startTime ?? null,
        ...(input.oversPerInnings !== undefined ? { oversPerInnings: input.oversPerInnings } : {}),
      },
    });
  }

  async update(
    id: string,
    data: Prisma.MatchUpdateInput,
    db: DbClient = getPrismaClient(),
  ): Promise<Match> {
    return db.match.update({
      where: { id },
      data,
    });
  }

  async updateStatus(
    id: string,
    status: MatchStatus,
    currentInnings?: number,
    db: DbClient = getPrismaClient(),
  ): Promise<Match> {
    return db.match.update({
      where: { id },
      data: {
        status,
        ...(currentInnings !== undefined ? { currentInnings } : {}),
      },
    });
  }
}

export const matchRepository = new MatchRepository();
