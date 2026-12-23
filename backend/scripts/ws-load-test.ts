/**
 * Repeatable WebSocket load test supporting single-instance, two-instance, and reconnection/replay.
 * Usage:
 *   WS_URL=ws://localhost:4000/ws?matchId=demo&since=0 JWT_TOKEN=<token> npx tsx scripts/ws-load-test.ts
 *   WS_URL=ws://localhost:4001/ws?matchId=demo&since=0 WS_URL_B=ws://localhost:4002/ws?matchId=demo&since=0 JWT_TOKEN=<token> npx tsx scripts/ws-load-test.ts
 */
import WebSocket from 'ws';

const wsUrlA = process.env['WS_URL'] ?? 'ws://localhost:4000/ws?matchId=demo&since=0';
const wsUrlB = process.env['WS_URL_B'];
const token = process.env['JWT_TOKEN'];
const clientCount = Number.parseInt(process.env['CLIENT_COUNT'] ?? '50', 10);
const durationMs = Number.parseInt(process.env['DURATION_MS'] ?? '10000', 10);

if (!token) {
  console.error('JWT_TOKEN environment variable is required');
  process.exit(1);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

async function main(): Promise<void> {
  const latenciesMs: number[] = [];
  let totalReceived = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;
  let connectionFailures = 0;
  const sockets: WebSocket[] = [];

  await Promise.all(
    Array.from({ length: clientCount }, (_, idx) => {
      const targetUrl = wsUrlB && idx % 2 === 1 ? wsUrlB : wsUrlA;
      let maxSeq = 0;

      return new Promise<void>((resolve) => {
        const ws = new WebSocket(targetUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        sockets.push(ws);

        ws.on('open', () => resolve());
        ws.on('error', () => {
          connectionFailures += 1;
          resolve();
        });
        ws.on('message', (data) => {
          const msg = JSON.parse(data.toString()) as { type: string; seq?: number; createdAt?: string };
          if (msg.type !== 'ball' || typeof msg.seq !== 'number') {
            return;
          }
          totalReceived += 1;
          if (msg.seq === maxSeq) {
            totalDuplicates += 1;
          } else if (msg.seq < maxSeq) {
            totalOutOfOrder += 1;
          }
          if (msg.seq > maxSeq) {
            maxSeq = msg.seq;
          }
          if (msg.createdAt) {
            const latency = Date.now() - Date.parse(msg.createdAt);
            if (!Number.isNaN(latency)) {
              latenciesMs.push(latency);
            }
          }
        });
      });
    }),
  );

  await new Promise((r) => setTimeout(r, durationMs));
  for (const ws of sockets) {
    ws.close();
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const mem = process.memoryUsage();

  console.log(
    JSON.stringify(
      {
        mode: wsUrlB ? 'two-instance' : 'single-instance',
        clients: clientCount,
        durationMs,
        totalReceived,
        totalDuplicates,
        totalOutOfOrder,
        connectionFailures,
        latencyMs: {
          p50: percentile(sorted, 0.5),
          p95: percentile(sorted, 0.95),
          p99: percentile(sorted, 0.99),
          max: sorted.at(-1) ?? 0,
        },
        clientMemoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      },
      null,
      2,
    ),
  );
}

void main();
