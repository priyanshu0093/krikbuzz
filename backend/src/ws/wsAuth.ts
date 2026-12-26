import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { PrismaClient, UserRole } from '@prisma/client';
import { verifyAccessToken } from '../auth/jwt.js';
import { env } from '../config/env.js';
import { matchRepository, userRepository } from '../repositories/index.js';
import { logger } from '../utils/logger.js';

function getAllowedWsOrigins(): Set<string> | '*' {
  const raw = env.CORS_ORIGIN.trim();
  if (raw === '*') return '*';
  return new Set(
    raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );
}

function extractClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export const WS_TICKET_COOKIE_NAME = 'kb_ws_ticket';
const WS_TICKET_TTL_MS = 30_000;

interface TicketEntry {
  userId: string;
  role: UserRole;
  expiresAt: number;
}

const ticketStore = new Map<string, TicketEntry>();

export function issueWsTicket(user: { id: string; role: UserRole }): string {
  const ticket = crypto.randomBytes(32).toString('base64url');
  ticketStore.set(ticket, {
    userId: user.id,
    role: user.role,
    expiresAt: Date.now() + WS_TICKET_TTL_MS,
  });

  // Opportunistic cleanup of expired tickets
  const now = Date.now();
  for (const [key, entry] of ticketStore.entries()) {
    if (entry.expiresAt <= now) {
      ticketStore.delete(key);
    }
  }

  return ticket;
}

function consumeWsTicket(ticket: string): TicketEntry | null {
  const entry = ticketStore.get(ticket);
  if (!entry) {
    return null;
  }
  ticketStore.delete(ticket); // Single-use
  if (entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(value);
    }
  }
  return result;
}

export interface WsAuthenticatedClient {
  userId: string;
  role: UserRole;
  matchId: string;
  since: number;
  ip: string;
}

export class WsHandshakeError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function authenticateWsUpgrade(
  req: IncomingMessage,
  client?: PrismaClient,
): Promise<WsAuthenticatedClient> {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname !== '/ws') {
    throw new WsHandshakeError(404, 'Not found');
  }

  const originHeader = req.headers['origin'];
  if (typeof originHeader === 'string' && originHeader.trim().length > 0) {
    const allowedOrigins = getAllowedWsOrigins();
    if (allowedOrigins !== '*' && !allowedOrigins.has(originHeader.trim())) {
      logger.warn({ origin: originHeader }, 'Rejected WebSocket upgrade from untrusted origin');
      throw new WsHandshakeError(403, 'Untrusted WebSocket origin');
    }
  }

  const matchId = url.searchParams.get('matchId')?.trim();
  if (!matchId || !/^[A-Za-z0-9_-]{1,64}$/.test(matchId)) {
    throw new WsHandshakeError(400, 'Invalid or missing matchId query parameter');
  }

  const sinceRaw = url.searchParams.get('since') ?? '0';
  if (!/^\d+$/.test(sinceRaw)) {
    throw new WsHandshakeError(400, 'Invalid since query parameter');
  }
  const since = Number.parseInt(sinceRaw, 10);

  // Never accept JWTs from query parameters
  let userId: string | null = null;
  let role: UserRole | null = null;

  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        userId = payload.sub;
        role = payload.role;
      } catch {
        throw new WsHandshakeError(401, 'Invalid or expired authentication token');
      }
    }
  } else {
    const cookies = parseCookies(req.headers['cookie']);
    const ticket = cookies[WS_TICKET_COOKIE_NAME];
    if (ticket) {
      const entry = consumeWsTicket(ticket);
      if (!entry) {
        throw new WsHandshakeError(401, 'Invalid or expired WebSocket ticket');
      }
      userId = entry.userId;
      role = entry.role;
    }
  }

  if (!userId || !role) {
    throw new WsHandshakeError(401, 'Authentication required');
  }

  const user = await userRepository.findById(userId, client);
  if (!user || !user.isActive) {
    logger.warn({ userId }, 'Rejected WebSocket connection for inactive or missing user');
    throw new WsHandshakeError(401, 'Account is inactive or no longer exists');
  }

  if (user.role !== 'FAN' && user.role !== 'ADMIN') {
    throw new WsHandshakeError(403, 'Insufficient permissions');
  }

  const match = await matchRepository.findById(matchId, client);
  if (!match) {
    throw new WsHandshakeError(404, `Match not found: ${matchId}`);
  }

  return {
    userId: user.id,
    role: user.role,
    matchId: match.id,
    since,
    ip: extractClientIp(req),
  };
}
