import { z } from 'zod';

export const postChatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message text cannot be empty')
    .max(500, 'Message text must be at most 500 characters'),
});

export const chatHistoryQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
