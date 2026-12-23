import { z } from 'zod';

export const askQuestionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Question must be at least 2 characters long')
    .max(300, 'Question must be at most 300 characters long'),
});

export const inningsSummaryParamsSchema = z.object({
  id: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid match ID format'),
  inningsNumber: z.coerce.number().int().min(1).max(4),
});
