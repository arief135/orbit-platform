import pino, { type Logger } from 'pino';

/**
 * Observability (R-42): structured logs with a per-message trace_id, and
 * in-process counters whose sum accounts for every received message — the
 * invariant the load test asserts (R-43, no silent drops).
 */

export const COUNTERS = [
  'received',
  'processed',
  'deduped',
  'rate_limited',
  'intercepted',
  'failed',
  'dead_lettered',
] as const;
export type CounterName = (typeof COUNTERS)[number];

export class Metrics {
  private counts = new Map<CounterName, number>();

  increment(name: CounterName): void {
    this.counts.set(name, (this.counts.get(name) ?? 0) + 1);
  }

  snapshot(): Record<CounterName, number> {
    return Object.fromEntries(COUNTERS.map((c) => [c, this.counts.get(c) ?? 0])) as Record<
      CounterName,
      number
    >;
  }
}

export interface Telemetry {
  logger: Logger;
  metrics: Metrics;
}

export interface TelemetryOptions {
  /** Destination for log lines; tests pass a capturing stream. */
  stream?: { write(line: string): void };
  level?: string;
}

export function createTelemetry(opts: TelemetryOptions = {}): Telemetry {
  const logger = opts.stream
    ? pino({ level: opts.level ?? 'info', base: undefined }, opts.stream)
    : pino({ level: opts.level ?? 'info', base: undefined });
  return { logger, metrics: new Metrics() };
}
