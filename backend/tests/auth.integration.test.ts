import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createManagedPrismaClient, type ManagedPrismaClient } from '../src/database/prisma.js';

const testDbUrl = process.env['TEST_DATABASE_URL'];
const describeIfDb = testDbUrl ? describe : describe.skip;
const TEST_JWT_SECRET = 'integration-test-jwt-secret-at-least-32-chars';

describeIfDb('Auth Integration Tests (PostgreSQL)', () => {
  let managed: ManagedPrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = testDbUrl;
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    managed = createManagedPrismaClient(testDbUrl);
    app = createApp();
  });

  beforeEach(async () => {
    await managed.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE "refresh_tokens", "users" CASCADE;
    `);
  });

  afterAll(async () => {
    if (managed) {
      await managed.disconnect();
    }
  });

  it('signs up a new FAN, sets HttpOnly refresh cookie, and prevents public ADMIN registration', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      email: 'Fan@Example.com',
      password: 'SecurePassword123!',
      name: 'Cricket Fan',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Cricket Fan',
      email: 'fan@example.com',
      role: 'FAN',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers['set-cookie']?.[0]).toContain('HttpOnly');
  });

  it('rejects duplicate email signup with 409', async () => {
    await request(app).post('/api/auth/signup').send({
      email: 'dup@example.com',
      password: 'SecurePassword123!',
      name: 'First Fan',
    });

    const dup = await request(app).post('/api/auth/signup').send({
      email: 'DUP@example.com',
      password: 'SecurePassword123!',
      name: 'Second Fan',
    });

    expect(dup.status).toBe(409);
  });

  it('logs in valid users and prevents enumeration on invalid credentials', async () => {
    await request(app).post('/api/auth/signup').send({
      email: 'login@example.com',
      password: 'SecurePassword123!',
      name: 'Login Fan',
    });

    const ok = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'SecurePassword123!',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toEqual(expect.any(String));
    expect(ok.body.user.email).toBe('login@example.com');

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'WrongPassword123!',
    });
    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword123!',
    });

    expect(badPass.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(badPass.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('protects /api/auth/me and rejects expired tokens', async () => {
    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'me@example.com',
      password: 'SecurePassword123!',
      name: 'Me Fan',
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signup.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('me@example.com');

    const expired = jwt.sign({ role: 'FAN' }, TEST_JWT_SECRET, {
      subject: signup.body.user.id,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      expiresIn: '-5s',
    });
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);
  });

  it('rotates refresh tokens, detects reuse by revoking the token family, and supports logout', async () => {
    const agent = request.agent(app);

    const signup = await agent.post('/api/auth/signup').send({
      email: 'rotate@example.com',
      password: 'SecurePassword123!',
      name: 'Rotate Fan',
    });
    const initialCookies = signup.headers['set-cookie'];

    const refreshed = await agent.post('/api/auth/refresh').send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.token).toEqual(expect.any(String));

    // Reuse the old (already rotated) cookie -> must trigger family revocation
    const reuseAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', initialCookies ?? [])
      .send({});
    expect(reuseAttempt.status).toBe(401);

    // Even the newer rotated token in the same family must now be revoked
    const afterReuse = await agent.post('/api/auth/refresh').send({});
    expect(afterReuse.status).toBe(401);

    // Fresh login + logout revokes session
    await agent.post('/api/auth/login').send({
      email: 'rotate@example.com',
      password: 'SecurePassword123!',
    });
    const logoutRes = await agent.post('/api/auth/logout').send({});
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.post('/api/auth/refresh').send({});
    expect(afterLogout.status).toBe(401);
  });

  it('rejects inactive accounts on login, /me, and refresh', async () => {
    const agent = request.agent(app);
    const signup = await agent.post('/api/auth/signup').send({
      email: 'inactive@example.com',
      password: 'SecurePassword123!',
      name: 'Inactive Fan',
    });

    await managed.prisma.user.update({
      where: { id: signup.body.user.id },
      data: { isActive: false },
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signup.body.token}`);
    expect(meRes.status).toBe(401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'inactive@example.com',
      password: 'SecurePassword123!',
    });
    expect(loginRes.status).toBe(401);

    const refreshRes = await agent.post('/api/auth/refresh').send({});
    expect(refreshRes.status).toBe(401);
  });
});
