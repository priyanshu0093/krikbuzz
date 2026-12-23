import type { PrismaClient, User, UserRole } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import { withTransaction } from '../database/transaction.js';
import { refreshTokenRepository, userRepository } from '../repositories/index.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { signAccessToken } from './jwt.js';
import { hashPassword, verifyPassword } from './password.js';
import {
  generateRawRefreshToken,
  generateTokenFamilyId,
  getRefreshTokenExpiresAt,
  hashRefreshToken,
} from './refreshToken.js';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthResult {
  token: string;
  user: SafeUser;
  refreshToken: string;
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export function serializeSafeUser(user: Pick<User, 'id' | 'name' | 'email' | 'role'>): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export class AuthService {
  private getDb(client?: PrismaClient): PrismaClient {
    return client ?? getPrismaClient();
  }

  async signup(input: SignupInput, client?: PrismaClient): Promise<AuthResult> {
    const db = this.getDb(client);
    const normalizedEmail = input.email.trim().toLowerCase();

    const existing = await userRepository.findByEmail(normalizedEmail, db);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateRawRefreshToken();
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const familyId = generateTokenFamilyId();
    const expiresAt = getRefreshTokenExpiresAt();

    const user = await withTransaction(
      async (tx) => {
        const createdUser = await userRepository.create(
          {
            name: input.name.trim(),
            email: normalizedEmail,
            passwordHash,
            role: 'FAN', // Public signup always creates FAN accounts
          },
          tx,
        );

        await refreshTokenRepository.create(
          {
            userId: createdUser.id,
            familyId,
            tokenHash,
            expiresAt,
          },
          tx,
        );

        return createdUser;
      },
      undefined,
      db,
    );

    const token = signAccessToken({ id: user.id, role: user.role });

    return {
      token,
      user: serializeSafeUser(user),
      refreshToken: rawRefreshToken,
    };
  }

  async login(input: LoginInput, client?: PrismaClient): Promise<AuthResult> {
    const db = this.getDb(client);
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await userRepository.findByEmail(normalizedEmail, db);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordValid = await verifyPassword(user.passwordHash, input.password);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('Account is inactive');
    }

    const rawRefreshToken = generateRawRefreshToken();
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const familyId = generateTokenFamilyId();
    const expiresAt = getRefreshTokenExpiresAt();

    await refreshTokenRepository.create(
      {
        userId: user.id,
        familyId,
        tokenHash,
        expiresAt,
      },
      db,
    );

    const token = signAccessToken({ id: user.id, role: user.role });

    return {
      token,
      user: serializeSafeUser(user),
      refreshToken: rawRefreshToken,
    };
  }

  async refresh(rawRefreshToken: string, client?: PrismaClient): Promise<AuthResult> {
    const db = this.getDb(client);
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing = await refreshTokenRepository.findByTokenHash(tokenHash, db);

    if (!existing) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    if (existing.revokedAt !== null || existing.replacedByTokenId !== null) {
      await refreshTokenRepository.revokeFamily(existing.familyId, db);
      logger.warn(
        { userId: existing.userId, familyId: existing.familyId },
        'Refresh token reuse detected; revoked token family',
      );
      throw new UnauthorizedError('Refresh token reuse detected; session revoked');
    }

    if (existing.expiresAt <= new Date()) {
      await refreshTokenRepository.revokeById(existing.id, db);
      throw new UnauthorizedError('Refresh token expired');
    }

    const user = await userRepository.findById(existing.userId, db);
    if (!user || !user.isActive) {
      await refreshTokenRepository.revokeFamily(existing.familyId, db);
      throw new UnauthorizedError('Account is inactive');
    }

    const nextRawRefreshToken = generateRawRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRawRefreshToken);
    const nextExpiresAt = getRefreshTokenExpiresAt();

    await withTransaction(
      async (tx) => {
        const nextRecord = await refreshTokenRepository.create(
          {
            userId: user.id,
            familyId: existing.familyId,
            tokenHash: nextTokenHash,
            expiresAt: nextExpiresAt,
          },
          tx,
        );

        await refreshTokenRepository.markRotated(existing.id, nextRecord.id, tx);
      },
      undefined,
      db,
    );

    const token = signAccessToken({ id: user.id, role: user.role });

    return {
      token,
      user: serializeSafeUser(user),
      refreshToken: nextRawRefreshToken,
    };
  }

  async logout(rawRefreshToken?: string, client?: PrismaClient): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const db = this.getDb(client);
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const existing = await refreshTokenRepository.findByTokenHash(tokenHash, db);

    if (existing && existing.revokedAt === null) {
      await refreshTokenRepository.revokeFamily(existing.familyId, db);
    }
  }

  async getMe(userId: string, client?: PrismaClient): Promise<SafeUser> {
    const db = this.getDb(client);
    const user = await userRepository.findById(userId, db);

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Account is inactive or no longer exists');
    }

    return serializeSafeUser(user);
  }
}

export const authService = new AuthService();
