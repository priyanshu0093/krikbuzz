import type { NextFunction, Request, Response } from 'express';

const MAX_LATENCY_SAMPLES = 500;

class ApiMetricsTracker {
  private totalRequests = 0;
  private error4xx = 0;
  private error5xx = 0;
  private totalLatencyMs = 0;
  private readonly recentLatencies: number[] = [];

  record(statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    this.totalLatencyMs += durationMs;
    if (statusCode >= 500) {
      this.error5xx += 1;
    } else if (statusCode >= 400) {
      this.error4xx += 1;
    }

    this.recentLatencies.push(durationMs);
    if (this.recentLatencies.length > MAX_LATENCY_SAMPLES) {
      this.recentLatencies.shift();
    }
  }

  getSnapshot() {
    const sorted = [...this.recentLatencies].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const totalErrors = this.error4xx + this.error5xx;

    return {
      totalRequests: this.totalRequests,
      error4xx: this.error4xx,
      error5xx: this.error5xx,
      errorRate:
        this.totalRequests === 0 ? 0 : Number((totalErrors / this.totalRequests).toFixed(4)),
      avgLatencyMs:
        this.totalRequests === 0 ? 0 : Number((this.totalLatencyMs / this.totalRequests).toFixed(2)),
      p95LatencyMs: Number(p95.toFixed(2)),
    };
  }
}

export const apiMetricsTracker = new ApiMetricsTracker();

export function apiMetricsMiddleware(_req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    apiMetricsTracker.record(res.statusCode, durationMs);
  });
  next();
}
