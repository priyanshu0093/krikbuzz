import type { NextFunction, Request, Response } from 'express';
import { authService } from '../auth/auth.service.js';
import { env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { issueWsTicket, WS_TICKET_COOKIE_NAME } from '../ws/wsAuth.js';

function getCookieSameSite(): 'none' | 'lax' {
  return env.NODE_ENV === 'production' ? 'none' : 'lax';
}

function getAllowedOrigins(): Set<string> | '*' {
  const raw = env.CORS_ORIGIN.trim();
  if (raw === '*') return '*';
  return new Set(
    raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );
}

/**
 * Verifies CSRF safety for cookie-authenticated state-changing endpoints when
 * SameSite=None is used across Vercel <-> Render origins.
 */
function assertCookieCsrfSafe(req: Request): void {
  if (env.NODE_ENV !== 'production') return;
  const hasCookie = typeof req.cookies?.[env.REFRESH_COOKIE_NAME] === 'string';
  if (!hasCookie) return;

  const allowed = getAllowedOrigins();
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  let requestOrigin = originHeader ?? null;
  if (!requestOrigin && refererHeader) {
    try {
      requestOrigin = new URL(refererHeader).origin;
    } catch {
      requestOrigin = null;
    }
  }

  if (allowed !== '*' && requestOrigin && !allowed.has(requestOrigin)) {
    throw new ForbiddenError('Untrusted request origin for cookie session');
  }

  const secFetchSite = req.get('sec-fetch-site');
  const hasCustomHeader = Boolean(req.get('x-requested-with'));
  const isJsonContent = (req.get('content-type') ?? '').toLowerCase().includes('application/json');
  if (secFetchSite === 'cross-site' && !hasCustomHeader && !isJsonContent) {
    throw new ForbiddenError('Missing CSRF protection header for cross-site request');
  }
}

function setRefreshCookie(res: Response, refreshToken: string): void {
  res.cookie(env.REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: getCookieSameSite(),
    path: '/api/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(env.REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: getCookieSameSite(),
    path: '/api/auth',
  });
}

function extractRefreshToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[env.REFRESH_COOKIE_NAME] as unknown;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  const bodyToken = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  if (typeof bodyToken === 'string' && bodyToken.length > 0) {
    return bodyToken;
  }

  return undefined;
}

export async function signup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password, name } = req.body as {
      email: string;
      password: string;
      name: string;
    };

    const result = await authService.signup({ email, password, name });
    setRefreshCookie(res, result.refreshToken);

    res.status(201).json({
      token: result.token,
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as {
      email: string;
      password: string;
    };

    const result = await authService.login({ email, password });
    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      token: result.token,
      user: result.user,
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    assertCookieCsrfSafe(req);
    const rawRefreshToken = extractRefreshToken(req);
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    const result = await authService.refresh(rawRefreshToken);
    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      token: result.token,
      user: result.user,
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    assertCookieCsrfSafe(req);
    const rawRefreshToken = extractRefreshToken(req);
    await authService.logout(rawRefreshToken);
    clearRefreshCookie(res);

    res.status(200).json({ status: 'ok' });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const user = await authService.getMe(req.user.id);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export function createWsTicket(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    const ticket = issueWsTicket({ id: req.user.id, role: req.user.role });
    res.cookie(WS_TICKET_COOKIE_NAME, ticket, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: getCookieSameSite(),
      path: '/ws',
      maxAge: 30_000,
    });
    res.status(200).json({ status: 'ok' });
  } catch (err) {
    next(err);
  }
}
