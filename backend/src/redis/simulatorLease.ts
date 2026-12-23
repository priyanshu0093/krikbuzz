import type { Redis } from 'ioredis';
import { logger } from '../utils/logger.js';

export interface LeaseAcquireResult {
  acquired: boolean;
  ownerId: string;
  fenceToken: number | null;
}

const ACQUIRE_LEASE_LUA = `
local acquired = redis.call("SET", KEYS[1], ARGV[1], "NX", "PX", ARGV[2])
if not acquired then
  return { 0, 0 }
end
local token = redis.call("INCR", KEYS[2])
return { 1, token }
`;

const RENEW_LEASE_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
return 0
`;

const RELEASE_LEASE_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export class DistributedSimulatorLease {
  private client: Redis | null = null;
  private renewalFailures = 0;

  setClient(client: Redis | null): void {
    this.client = client;
  }

  getRenewalFailures(): number {
    return this.renewalFailures;
  }

  private leaseKey(matchId: string): string {
    return `krikbuzz:sim:lease:${matchId}`;
  }

  private fenceKey(matchId: string): string {
    return `krikbuzz:sim:fence:${matchId}`;
  }

  async acquire(
    matchId: string,
    ownerId: string,
    ttlMs = 15_000,
  ): Promise<LeaseAcquireResult> {
    if (!this.client || this.client.status !== 'ready') {
      return { acquired: true, ownerId, fenceToken: null };
    }

    try {
      const res = (await this.client.eval(
        ACQUIRE_LEASE_LUA,
        2,
        this.leaseKey(matchId),
        this.fenceKey(matchId),
        ownerId,
        String(ttlMs),
      )) as [number, number];

      const acquired = Number(res[0]) === 1;
      const fenceToken = acquired ? Number(res[1]) : null;
      return { acquired, ownerId, fenceToken };
    } catch (err) {
      logger.error({ err, matchId, ownerId }, 'Failed to acquire Redis simulator lease');
      return { acquired: false, ownerId, fenceToken: null };
    }
  }

  async renew(matchId: string, ownerId: string, ttlMs = 15_000): Promise<boolean> {
    if (!this.client || this.client.status !== 'ready') {
      return true;
    }

    try {
      const res = (await this.client.eval(
        RENEW_LEASE_LUA,
        1,
        this.leaseKey(matchId),
        ownerId,
        String(ttlMs),
      )) as number;

      const renewed = Number(res) === 1;
      if (!renewed) {
        this.renewalFailures += 1;
        logger.warn({ matchId, ownerId }, 'Simulator lease renewal failed; ownership lost');
      }
      return renewed;
    } catch (err) {
      this.renewalFailures += 1;
      logger.error({ err, matchId, ownerId }, 'Error renewing simulator lease');
      return false;
    }
  }

  async release(matchId: string, ownerId: string): Promise<boolean> {
    if (!this.client || this.client.status !== 'ready') {
      return true;
    }

    try {
      const res = (await this.client.eval(
        RELEASE_LEASE_LUA,
        1,
        this.leaseKey(matchId),
        ownerId,
      )) as number;
      return Number(res) === 1;
    } catch (err) {
      logger.warn({ err, matchId, ownerId }, 'Error releasing simulator lease');
      return false;
    }
  }
}

export const simulatorLease = new DistributedSimulatorLease();
