import type { Prisma, User, UserRole } from '@prisma/client';
import { getPrismaClient } from '../database/prisma.js';
import type { DbClient } from '../database/transaction.js';

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
  avatarUrl?: string | null;
}

export class UserRepository {
  async findById(id: string, db: DbClient = getPrismaClient()): Promise<User | null> {
    return db.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string, db: DbClient = getPrismaClient()): Promise<User | null> {
    return db.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  async create(input: CreateUserInput, db: DbClient = getPrismaClient()): Promise<User> {
    const data: Prisma.UserCreateInput = {
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'FAN',
      ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
    };
    return db.user.create({ data });
  }

  async updateRole(
    id: string,
    role: UserRole,
    db: DbClient = getPrismaClient(),
  ): Promise<User> {
    return db.user.update({
      where: { id },
      data: { role },
    });
  }

  async setActiveStatus(
    id: string,
    isActive: boolean,
    db: DbClient = getPrismaClient(),
  ): Promise<User> {
    return db.user.update({
      where: { id },
      data: { isActive },
    });
  }
}

export const userRepository = new UserRepository();
