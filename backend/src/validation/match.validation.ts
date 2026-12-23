import { z } from 'zod';

const MATCH_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export const matchIdParamsSchema = z.object({
  id: z.string().trim().regex(MATCH_ID_REGEX, 'Invalid match ID format'),
});

export const listMatchesQuerySchema = z.object({
  status: z.enum(['SCHEDULED', 'LIVE', 'COMPLETED']).optional(),
  team: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(['startTime', 'createdAt', 'title']).default('startTime'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0, 'since must be a non-negative integer').default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const createMatchSchema = z.object({
  id: z.string().trim().regex(MATCH_ID_REGEX, 'Invalid match ID format').optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
  teamA: z.string().trim().min(2).max(100),
  teamB: z.string().trim().min(2).max(100),
  teamAPlayers: z.array(z.string().trim().min(1).max(100)).max(15).optional(),
  teamBPlayers: z.array(z.string().trim().min(1).max(100)).max(15).optional(),
  venue: z.string().trim().max(200).nullable().optional(),
  startTime: z.string().datetime().optional(),
  oversPerInnings: z.coerce.number().int().min(1).max(90).default(20),
});

export const updateMatchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  teamA: z.string().trim().min(2).max(100).optional(),
  teamB: z.string().trim().min(2).max(100).optional(),
  teamAPlayers: z.array(z.string().trim().min(1).max(100)).max(15).optional(),
  teamBPlayers: z.array(z.string().trim().min(1).max(100)).max(15).optional(),
  venue: z.string().trim().max(200).nullable().optional(),
  startTime: z.string().datetime().nullable().optional(),
  oversPerInnings: z.coerce.number().int().min(1).max(90).optional(),
  currentInnings: z.coerce.number().int().min(1).max(4).optional(),
});

export const createInningsSchema = z.object({
  inningsNumber: z.coerce.number().int().min(1).max(4),
  battingTeam: z.string().trim().min(2).max(100),
  bowlingTeam: z.string().trim().min(2).max(100),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
});

export const simulateMatchSchema = z
  .object({
    action: z.enum(['start', 'stop', 'pause', 'resume', 'status']).default('start'),
    intervalMs: z.coerce.number().int().min(200).max(30_000).optional(),
  })
  .default({ action: 'start' });
