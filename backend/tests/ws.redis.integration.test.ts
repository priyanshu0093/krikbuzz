import { describe, expect, it } from 'vitest';
import type { BallEventPayload } from '../src/simulator/deliveryGenerator.js';
import { RedisPubSubBridge } from '../src/ws/redisPubSub.js';

const redisUrl = process.env['TEST_REDIS_URL'];
const describeIfRedis = redisUrl ? describe : describe.skip;

describeIfRedis('Redis Pub/Sub Multi-Instance Integration Tests', () => {
  it('forwards ball events from instance A to instance B without echoing back to instance A', async () => {
    const instanceA = new RedisPubSubBridge();
    const instanceB = new RedisPubSubBridge();

    const receivedOnA: BallEventPayload[] = [];
    const receivedOnB: BallEventPayload[] = [];

    await instanceA.connect(redisUrl!, (ev) => receivedOnA.push(ev));
    await instanceB.connect(redisUrl!, (ev) => receivedOnB.push(ev));

    const event: BallEventPayload = {
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      inningsNumber: 1,
      overNumber: 0,
      ballNumber: 1,
      batter: 'Rohit Sharma',
      nonStriker: 'Virat Kohli',
      bowler: 'Mitchell Starc',
      runs: 6,
      extras: 0,
      extraType: 'NONE',
      totalRuns: 6,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      commentary: 'SIX!',
      createdAt: new Date().toISOString(),
    };

    await instanceA.publishBall(event);
    await new Promise((r) => setTimeout(r, 100));

    expect(receivedOnA).toHaveLength(0);
    expect(receivedOnB).toHaveLength(1);
    expect(receivedOnB[0]?.seq).toBe(1);

    await instanceA.disconnect();
    await instanceB.disconnect();
  });
});
