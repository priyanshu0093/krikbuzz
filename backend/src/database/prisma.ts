import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export interface ManagedPrismaClient {
  prisma: PrismaClient;
  pool: Pool;
  disconnect: () => Promise<void>;
}

let singleton: ManagedPrismaClient | null = null;

function resolveDatabaseUrl(overrideUrl?: string): string {
  const url =
    overrideUrl ??
    (process.env['NODE_ENV'] === 'test' ? process.env['TEST_DATABASE_URL'] : undefined) ??
    process.env['DATABASE_URL'] ??
    env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is required to connect to PostgreSQL');
  }
  return url;
}

export function createManagedPrismaClient(connectionString?: string): ManagedPrismaClient {
  const url = resolveDatabaseUrl(connectionString);

  const pool = new Pool({
    connectionString: url,
    max: env.DB_POOL_MAX,
    idleTimeoutMillis: env.DB_POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: env.DB_POOL_CONNECTION_TIMEOUT_MS,
  });

  pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected PostgreSQL pool error');
  });

  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({
    adapter,
    log:
      env.NODE_ENV === 'development'
        ? [
            { emit: 'event', level: 'warn' },
            { emit: 'event', level: 'error' },
          ]
        : [{ emit: 'event', level: 'error' }],
  });

  prisma.$on('error', (event) => {
    logger.error({ target: event.target, message: event.message }, 'Prisma error event');
  });

  if (env.NODE_ENV === 'development') {
    prisma.$on('warn', (event) => {
      logger.warn({ target: event.target, message: event.message }, 'Prisma warning event');
    });
  }

  const disconnect = async (): Promise<void> => {
    await prisma.$disconnect();
    await pool.end();
  };

  return { prisma, pool, disconnect };
}

export function getPrismaClient(): PrismaClient {
  if (!singleton) {
    singleton = createManagedPrismaClient();
  }
  return singleton.prisma;
}

export async function connectDatabase(): Promise<void> {
  const client = getPrismaClient();
  await client.$queryRaw`SELECT 1`;
  logger.info('PostgreSQL database connection established');
}

export async function disconnectDatabase(): Promise<void> {
  if (!singleton) {
    return;
  }
  const current = singleton;
  singleton = null;
  await current.disconnect();
  logger.info('PostgreSQL database connection closed cleanly');
}

export async function checkDatabaseHealth(client: PrismaClient = getPrismaClient()): Promise<boolean> {
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    logger.error({ err }, 'Database health check failed');
    return false;
  }
}
