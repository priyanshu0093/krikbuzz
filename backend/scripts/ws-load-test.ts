/**
 * Repeatable WebSocket load & reconnect replay test supporting single-instance,
 * two-instance, and 50 distinct authenticated fan accounts.
 * Usage:
 *   WS_URL=ws://localhost:4000/ws?matchId=demo&since=0 JWT_TOKEN=<token> npx tsx scripts/ws-load-test.ts
 *   API_BASE_URL=http://127.0.0.1:4100 WS_URL=ws://127.0.0.1:4100/ws?matchId=demo&since=0 AUTO_REGISTER=true npx tsx scripts/ws-load-test.ts
 */
import WebSocket from 'ws';

const apiBaseUrl = process.env['API_BASE_URL'] ?? 'http://localhost:4000';
const wsUrlA = process.env['WS_URL'] ?? 'ws://localhost:4000/ws?matchId=demo&since=0';
const wsUrlB = process.env['WS_URL_B'];
const singleToken = process.env['JWT_TOKEN'];
const tokenListRaw = process.env['JWT_TOKENS'];
const autoRegister = process.env['AUTO_REGISTER'] === 'true';
const clientCount = Number.parseInt(process.env['CLIENT_COUNT'] ?? '50', 10);
const durationMs = Number.parseInt(process.env['DURATION_MS'] ?? '10000', 10);

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

async function resolveTokens(count: number): Promise<string[]> {
  if (tokenListRaw) {
    const parsed = tokenListRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }

  if (autoRegister) {
    const prefix = `wsload-${Date.now()}`;
    const tokens: string[] = [];
    const batchSize = 10;
    for (let start = 0; start < count; start += batchSize) {
      const batch = Array.from(
        { length: Math.min(batchSize, count - start) },
        async (_, offset) => {
          const idx = start + offset;
          const res = await fetch(`${apiBaseUrl}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `${prefix}-${idx}@test.local`,
              password: 'LoadTestPassword123!',
              name: `Load Fan ${idx}`,
            }),
          });
          if (!res.ok) {
            throw new Error(`Signup failed for client ${idx}: HTTP ${res.status}`);
          }
          const json = (await res.json()) as { token: string };
          return json.token;
        },
      );
      tokens.push(...(await Promise.all(batch)));
    }
    return tokens;
  }

  if (singleToken) {
    return [singleToken];
  }

  console.error('JWT_TOKEN, JWT_TOKENS, or AUTO_REGISTER=true is required');
  process.exit(1);
}

async function main(): Promise<void> {
  const tokens = await resolveTokens(clientCount);
  const latenciesMs: number[] = [];
  let totalReceived = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;
  let connectionFailures = 0;
  let openedCount = 0;
  const sockets: WebSocket[] = [];
  const seqsPerClient: number[][] = Array.from({ length: clientCount }, () => []);

  await Promise.all(
    Array.from({ length: clientCount }, (_, idx) => {
      const targetUrl = wsUrlB && idx % 2 === 1 ? wsUrlB : wsUrlA;
      const clientToken = tokens[idx % tokens.length]!;
      let maxSeq = 0;

      return new Promise<void>((resolve) => {
        const ws = new WebSocket(targetUrl, {
          headers: { Authorization: `Bearer ${clientToken}` },
        });
        sockets.push(ws);

        ws.on('open', () => {
          openedCount += 1;
          resolve();
        });
        ws.on('error', () => {
          connectionFailures += 1;
          resolve();
        });
        ws.on('close', (code) => {
          if (code === 1008) {
            connectionFailures += 1;
          }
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
          seqsPerClient[idx]?.push(msg.seq);
          if (msg.createdAt) {
            const latency = Date.now() - Date.parse(msg.createdAt);
            if (!Number.isNaN(latency) && latency >= 0) {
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

  // Reconnect replay check using first client's token & earlier seq
  const firstClientSeqs = seqsPerClient[0] ?? [];
  let replayResult: { since: number; replayedSeqs: number[]; inOrderNoDuplicates: boolean } | null = null;
  if (firstClientSeqs.length >= 2) {
    const resumeSince = firstClientSeqs[Math.max(0, firstClientSeqs.length - 3)] ?? 0;
    const replayUrl = new URL(wsUrlA);
    replayUrl.searchParams.set('since', String(resumeSince));
    const replayedSeqs: number[] = [];

    await new Promise<void>((resolve) => {
      const wsReplay = new WebSocket(replayUrl.toString(), {
        headers: { Authorization: `Bearer ${tokens[0]!}` },
      });
      wsReplay.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          replayedSeqs.push(msg.seq);
        }
      });
      setTimeout(() => {
        wsReplay.close();
        resolve();
      }, 1500);
    });

    const isStrictlyIncreasing = replayedSeqs.every(
      (s, i) => s > resumeSince && (i === 0 || s > (replayedSeqs[i - 1] ?? 0)),
    );
    replayResult = {
      since: resumeSince,
      replayedSeqs,
      inOrderNoDuplicates: replayedSeqs.length > 0 && isStrictlyIncreasing,
    };
  }

  const allSeqs = new Set(seqsPerClient.flat());
  let missingAcrossClients = 0;
  for (const list of seqsPerClient) {
    const clientSet = new Set(list);
    for (const seq of allSeqs) {
      if (!clientSet.has(seq) && seq >= (list[0] ?? seq)) {
        missingAcrossClients += 1;
      }
    }
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const avg =
    latenciesMs.length > 0
      ? Math.round(latenciesMs.reduce((sum, v) => sum + v, 0) / latenciesMs.length)
      : 0;
  const mem = process.memoryUsage();

  console.log(
    JSON.stringify(
      {
        mode: wsUrlB ? 'two-instance' : 'single-instance',
        distinctAuthAccounts: tokens.length,
        clientsRequested: clientCount,
        clientsConnected: openedCount,
        connectionSuccessRatePct: Math.round((openedCount / clientCount) * 100),
        durationMs,
        totalReceived,
        totalDuplicates,
        totalOutOfOrder,
        missingAcrossClients,
        connectionFailures,
        latencyMs: {
          avg,
          p50: percentile(sorted, 0.5),
          p95: percentile(sorted, 0.95),
          p99: percentile(sorted, 0.99),
          max: sorted.at(-1) ?? 0,
        },
        reconnectReplay: replayResult,
        clientMemoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      },
      null,
      2,
    ),
  );
}

void main();
