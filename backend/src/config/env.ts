import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  DATABASE_URL: z.string().url().optional(),
  TEST_DATABASE_URL: z.string().url().optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
  DB_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).default(5_000),
  REDIS_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  REDIS_URL: z.string().url().optional(),

  // JWT & Session Configuration
  JWT_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
  JWT_ISSUER: z.string().min(1).default('krikbuzz-live'),
  JWT_AUDIENCE: z.string().min(1).default('krikbuzz-live-api'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  REFRESH_COOKIE_NAME: z.string().min(1).default('kb_refresh_token'),

  // Argon2id Parameters
  ARGON2_MEMORY_COST: z.coerce.number().int().min(4096).default(65_536),
  ARGON2_TIME_COST: z.coerce.number().int().min(1).default(3),
  ARGON2_PARALLELISM: z.coerce.number().int().min(1).default(1),

  // Auth Rate Limiting
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),

  // Cricket Simulator
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(200).max(120_000).default(2500),
  SIMULATOR_AUTO_START_DEMO: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  // WebSocket Configuration
  WS_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  WS_MAX_MESSAGE_BYTES: z.coerce.number().int().min(1024).max(1_048_576).default(16_384),
  WS_MAX_CONNECTIONS_PER_USER: z.coerce.number().int().min(1).max(1000).default(10),
  WS_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).max(10_000).default(100),
  WS_MAX_BUFFER_SIZE: z.coerce.number().int().min(10).max(10_000).default(500),
  WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(4096).max(10_485_760).default(1_048_576),

  // Chat & AI Moderation
  GEMINI_API_KEY: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  GEMINI_MODERATION_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  MODERATION_TIMEOUT_MS: z.coerce.number().int().min(500).max(15_000).default(4000),
  MODERATION_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(20),
  CHAT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
  CHAT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),

  // AI Intelligence Engine
  GEMINI_AI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(6000),
  AI_QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
  AI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  ASK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(15),
  ASK_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(300_000).default(60_000),
});

export type EnvConfig = z.infer<typeof envSchema>;

function loadEnv(): EnvConfig {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  return parsed.data;
}

export const env: EnvConfig = loadEnv();

export function isRedisEnabled(cfg: EnvConfig = env): boolean {
  if (!cfg.REDIS_URL) {
    return false;
  }
  return cfg.REDIS_ENABLED ?? true;
}
