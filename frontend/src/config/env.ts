import { z } from 'zod';

const envSchema = z.object({
  VITE_API_BASE_URL: z.string().url().default('http://localhost:4000'),
  VITE_WS_BASE_URL: z.string().min(1).default('ws://localhost:4000'),
});

const parsed = envSchema.safeParse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_WS_BASE_URL: import.meta.env.VITE_WS_BASE_URL,
});

export const frontendEnv = parsed.success
  ? parsed.data
  : {
      VITE_API_BASE_URL: 'http://localhost:4000',
      VITE_WS_BASE_URL: 'ws://localhost:4000',
    };
