import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { authService } from '../src/auth/auth.service.js';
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

  describe('Cross-site production cookies and CSRF protection', () => {
    it('sets SameSite=None and Secure on refresh and ws-ticket cookies in production and enforces CSRF checks', async () => {
      const mutableEnv = env as unknown as { NODE_ENV: string; CORS_ORIGIN: string };
      const origNodeEnv = mutableEnv.NODE_ENV;
      const origCorsOrigin = mutableEnv.CORS_ORIGIN;
      mutableEnv.NODE_ENV = 'production';
      mutableEnv.CORS_ORIGIN = 'https://krikbuzz-frontend-swart.vercel.app';

      try {
        const app = createApp();
        vi.spyOn(authService, 'login').mockResolvedValue({
          token: 'access-token-123',
          refreshToken: 'refresh-token-123',
          user: {
            id: 'fan-prod-1',
            name: 'Prod Fan',
            email: 'prodfan@example.com',
            role: 'FAN',
            avatarUrl: null,
            isActive: true,
          },
        });
        vi.spyOn(authService, 'refresh').mockResolvedValue({
          token: 'access-token-456',
          refreshToken: 'refresh-token-456',
          user: {
            id: 'fan-prod-1',
            name: 'Prod Fan',
            email: 'prodfan@example.com',
            role: 'FAN',
            avatarUrl: null,
            isActive: true,
          },
        });
        vi.spyOn(authService, 'logout').mockResolvedValue(undefined);
        vi.spyOn(userRepository, 'findById').mockResolvedValue({
          id: 'fan-prod-1',
          name: 'Prod Fan',
          email: 'prodfan@example.com',
          passwordHash: 'hash',
          role: 'FAN',
          avatarUrl: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        const loginRes = await request(app)
          .post('/api/auth/login')
          .send({ email: 'prodfan@example.com', password: 'SecurePassword123!' });
        expect(loginRes.status).toBe(200);
        const loginCookies = loginRes.headers['set-cookie'];
        expect(loginCookies?.[0]).toContain('SameSite=None');
        expect(loginCookies?.[0]).toContain('Secure');
        expect(loginCookies?.[0]).toContain('HttpOnly');

        const fanToken = signAccessToken({ id: 'fan-prod-1', role: 'FAN' });
        const wsTicketRes = await request(app)
          .post('/api/auth/ws-ticket')
          .set('Authorization', `Bearer ${fanToken}`)
          .send({});
        expect(wsTicketRes.status).toBe(200);
        const wsCookies = wsTicketRes.headers['set-cookie'];
        expect(wsCookies?.[0]).toContain('SameSite=None');
        expect(wsCookies?.[0]).toContain('Secure');
        expect(wsCookies?.[0]).toContain('HttpOnly');

        // Untrusted origin on cookie-based refresh must be blocked (403)
        const evilRefresh = await request(app)
          .post('/api/auth/refresh')
          .set('Cookie', `${env.REFRESH_COOKIE_NAME}=refresh-token-123`)
          .set('Origin', 'https://evil.example.com')
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({});
        expect(evilRefresh.status).toBe(403);

        // Cross-site cookie refresh without custom CSRF header or JSON content-type must be blocked (403)
        const noCsrfHeader = await request(app)
          .post('/api/auth/refresh')
          .set('Cookie', `${env.REFRESH_COOKIE_NAME}=refresh-token-123`)
          .set('Origin', 'https://krikbuzz-frontend-swart.vercel.app')
          .set('Sec-Fetch-Site', 'cross-site')
          .send('');
        expect(noCsrfHeader.status).toBe(403);

        // Trusted origin + X-Requested-With passes
        const validRefresh = await request(app)
          .post('/api/auth/refresh')
          .set('Cookie', `${env.REFRESH_COOKIE_NAME}=refresh-token-123`)
          .set('Origin', 'https://krikbuzz-frontend-swart.vercel.app')
          .set('Sec-Fetch-Site', 'cross-site')
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({});
        expect(validRefresh.status).toBe(200);
        expect(validRefresh.body.token).toBe('access-token-456');

        // Untrusted origin on cookie-based logout must be blocked (403)
        const evilLogout = await request(app)
          .post('/api/auth/logout')
          .set('Cookie', `${env.REFRESH_COOKIE_NAME}=refresh-token-456`)
          .set('Origin', 'https://evil.example.com')
          .send({});
        expect(evilLogout.status).toBe(403);
      } finally {
        mutableEnv.NODE_ENV = origNodeEnv;
        mutableEnv.CORS_ORIGIN = origCorsOrigin;
        vi.restoreAllMocks();
      }
    });
  });
});
