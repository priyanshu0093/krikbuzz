import { z } from 'zod';

export const submitPredictionSchema = z.object({
  innings: z.coerce.number().int().min(1, 'innings must be at least 1'),
  over: z.coerce.number().int().min(0, 'over must be a non-negative integer'),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

export const leaderboardQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const predictionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
