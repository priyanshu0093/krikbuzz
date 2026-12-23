import type { RefreshToken } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface CreateRefreshTokenInput {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

export class RefreshTokenRepository {
  async create(
    input: CreateRefreshTokenInput,
    db: DbClient = getPrismaClient(),
  ): Promise<RefreshToken> {
    return db.refreshToken.create({
      data: {
        userId: input.userId,
        familyId: input.familyId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findByTokenHash(
    tokenHash: string,
    db: DbClient = getPrismaClient(),
  ): Promise<RefreshToken | null> {
    return db.refreshToken.findUnique({ where: { tokenHash } });
  }

  async markRotated(
    id: string,
    replacedByTokenId: string,
    db: DbClient = getPrismaClient(),
  ): Promise<RefreshToken> {
    return db.refreshToken.update({
      where: { id },
      data: {
        revokedAt: new Date(),
        replacedByTokenId,
      },
    });
  }

  async revokeById(id: string, db: DbClient = getPrismaClient()): Promise<RefreshToken> {
    return db.refreshToken.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  async revokeFamily(familyId: string, db: DbClient = getPrismaClient()): Promise<number> {
    const result = await db.refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async revokeAllForUser(userId: string, db: DbClient = getPrismaClient()): Promise<number> {
    const result = await db.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }
}

export const refreshTokenRepository = new RefreshTokenRepository();
