import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../src/auth/jwt.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { env } from '../src/config/env.js';
import { authenticate, requireAdmin, requireFan } from '../src/middleware/auth.middleware.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { userRepository } from '../src/repositories/index.js';
import { loginSchema, signupSchema } from '../src/validation/auth.validation.js';

const TEST_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters-long';

describe('Auth Security Units (Password, JWT, Validation, RBAC)', () => {
  beforeAll(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  describe('Argon2id password hashing', () => {
    it('hashes passwords with Argon2id and verifies matching plaintext', async () => {
      const hash = await hashPassword('SecurePassword123!');
      expect(hash).toMatch(/^\$argon2id\$/);
      expect(hash).not.toContain('SecurePassword123!');
      expect(await verifyPassword(hash, 'SecurePassword123!')).toBe(true);
      expect(await verifyPassword(hash, 'WrongPassword123!')).toBe(false);
    });
  });

  describe('JWT signing and verification', () => {
    it('signs and verifies access tokens with sub, role, iss, and aud', () => {
      const token = signAccessToken({ id: 'user-123', role: 'FAN' });
      const payload = verifyAccessToken(token);

      expect(payload.sub).toBe('user-123');
      expect(payload.role).toBe('FAN');
      expect(payload.iss).toBe(env.JWT_ISSUER);
      expect(payload.aud).toBe(env.JWT_AUDIENCE);
    });

    it('rejects expired access tokens', () => {
      const expiredToken = jwt.sign({ role: 'FAN' }, TEST_JWT_SECRET, {
        subject: 'user-123',
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        expiresIn: '-10s',
      });

      expect(() => verifyAccessToken(expiredToken)).toThrow('Invalid or expired authentication token');
    });

    it('rejects tokens signed with wrong secret or wrong issuer', () => {
      const wrongSecret = jwt.sign({ role: 'FAN' }, 'another-secret-at-least-32-characters-long', {
        subject: 'user-123',
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      });
      expect(() => verifyAccessToken(wrongSecret)).toThrow();

      const wrongIssuer = jwt.sign({ role: 'FAN' }, TEST_JWT_SECRET, {
        subject: 'user-123',
        issuer: 'evil-issuer',
        audience: env.JWT_AUDIENCE,
      });
      expect(() => verifyAccessToken(wrongIssuer)).toThrow();
    });
  });

  describe('Validation schemas', () => {
    it('rejects missing fields, invalid email, and weak passwords', () => {
      expect(signupSchema.safeParse({}).success).toBe(false);
      expect(
        signupSchema.safeParse({
          email: 'not-an-email',
          password: 'SecurePassword123!',
          name: 'Fan',
        }).success,
      ).toBe(false);
      expect(
        signupSchema.safeParse({
          email: 'fan@example.com',
          password: 'weak',
          name: 'Fan',
        }).success,
      ).toBe(false);
      expect(loginSchema.safeParse({ email: 'fan@example.com', password: '' }).success).toBe(false);
    });
  });

  describe('RBAC & authenticate middleware', () => {
    const testApp = express();
    testApp.get('/fan-only', authenticate, requireFan, (req, res) => {
      res.json({ ok: true, role: req.user?.role });
    });
    testApp.get('/admin-only', authenticate, requireAdmin, (req, res) => {
      res.json({ ok: true, role: req.user?.role });
    });
    testApp.use(errorHandler);

    it('returns 401 when token is missing, invalid, or passed only in query string', async () => {
      const missing = await request(testApp).get('/fan-only');
      expect(missing.status).toBe(401);

      const invalid = await request(testApp)
        .get('/fan-only')
        .set('Authorization', 'Bearer not.a.jwt');
      expect(invalid.status).toBe(401);

      const token = signAccessToken({ id: 'fan-1', role: 'FAN' });
      const queryAttempt = await request(testApp).get(`/fan-only?token=${token}`);
      expect(queryAttempt.status).toBe(401);
    });

    it('enforces FAN and ADMIN authorization correctly', async () => {
      const findSpy = vi.spyOn(userRepository, 'findById');

      findSpy.mockResolvedValueOnce({
        id: 'fan-1',
        name: 'Fan User',
        email: 'fan@example.com',
        passwordHash: 'hash',
        role: 'FAN',
        avatarUrl: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const fanToken = signAccessToken({ id: 'fan-1', role: 'FAN' });
      const fanRes = await request(testApp)
        .get('/fan-only')
        .set('Authorization', `Bearer ${fanToken}`);
      expect(fanRes.status).toBe(200);
      expect(fanRes.body.role).toBe('FAN');

      findSpy.mockResolvedValueOnce({
        id: 'fan-1',
        name: 'Fan User',
        email: 'fan@example.com',
        passwordHash: 'hash',
        role: 'FAN',
        avatarUrl: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const fanToAdmin = await request(testApp)
        .get('/admin-only')
        .set('Authorization', `Bearer ${fanToken}`);
      expect(fanToAdmin.status).toBe(403);

      findSpy.mockResolvedValueOnce({
        id: 'admin-1',
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash: 'hash',
        role: 'ADMIN',
        avatarUrl: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const adminToken = signAccessToken({ id: 'admin-1', role: 'ADMIN' });
      const adminRes = await request(testApp)
        .get('/admin-only')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.role).toBe('ADMIN');

      findSpy.mockRestore();
    });
  });
});
