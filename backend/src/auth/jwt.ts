import type { UserRole } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  iss: string;
  aud: string;
  iat?: number;
  exp?: number;
}

function getJwtSecret(): string {
  const secret = process.env['JWT_SECRET'] ?? env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET environment variable must be set and at least 32 characters long');
  }
  return secret;
}

export function signAccessToken(user: { id: string; role: UserRole }): string {
  const secret = getJwtSecret();
  const options: SignOptions = {
    subject: user.id,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as NonNullable<SignOptions['expiresIn']>,
    algorithm: 'HS256',
  };

  return jwt.sign({ role: user.role }, secret, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const secret = getJwtSecret();

  try {
    const decoded = jwt.verify(token, secret, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ['HS256'],
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      (decoded['role'] !== 'FAN' && decoded['role'] !== 'ADMIN')
    ) {
      throw new UnauthorizedError('Invalid authentication token');
    }

    return decoded as AccessTokenPayload;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
}
