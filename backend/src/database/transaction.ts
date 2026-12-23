import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from './prisma.js';

export type PrismaTransactionClient = Prisma.TransactionClient;
export type DbClient = PrismaClient | PrismaTransactionClient;

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

export async function withTransaction<T>(
  fn: (tx: PrismaTransactionClient) => Promise<T>,
  options?: TransactionOptions,
  client: PrismaClient = getPrismaClient(),
): Promise<T> {
  return client.$transaction(fn, {
    maxWait: options?.maxWait ?? 5_000,
    timeout: options?.timeout ?? 10_000,
    ...(options?.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
  });
}
