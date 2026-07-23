import { describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../src/contracts/messages';
import { EchoHandler } from '../../src/handlers/echo';
import { RetryingDispatcher, type OutboundDispatcher } from '../../src/ops/dispatch';
import { createTelemetry } from '../../src/ops/telemetry';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { RateLimitedError, TokenBucketLimiter } from '../../src/router/ratelimit';
import { Router, StaticHandlerResolver } from '../../src/router/router';

const BOT = 'load-bot';
const inbound = (id: number): NormalizedInbound =>
  parseInbound({
    bot_id: BOT,
    channel: 'web',
    sender_id: `web:u${id % 17}`,
    type: 'text',
    payload: { text: `msg ${id}` },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `load-${id}`,
  });

describe('observability and graceful degradation under load (R-42, R-43)', () => {
  it('every message is accounted for: processed, deduped, or rate-limited — none silent', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const telemetry = createTelemetry({ stream: { write: (l) => void lines.push(JSON.parse(l)) } });
    const limiter = new TokenBucketLimiter(
      { perBot: { capacity: 220, refillPerSecond: 0 }, perChannel: { capacity: 220, refillPerSecond: 0 } },
      () => 0,
    );
    const router = new Router(
      new StaticHandlerResolver(new Map([[BOT, new EchoHandler()]])),
      new InMemoryDedupeStore(),
      { limiter, telemetry },
    );

    const UNIQUE = 300;
    const DUPES = 40;
    const sends = [
      ...Array.from({ length: UNIQUE }, (_, i) => inbound(i)),
      ...Array.from({ length: DUPES }, (_, i) => inbound(i)), // replayed ids
    ];
    const results = await Promise.allSettled(sends.map((msg) => router.dispatch(msg)));

    const replied = results.filter((r) => r.status === 'fulfilled' && r.value !== null).length;
    const consumed = results.filter((r) => r.status === 'fulfilled' && r.value === null).length;
    const rejected = results.filter(
      (r) => r.status === 'rejected' && r.reason instanceof RateLimitedError,
    ).length;
    const otherFailures = results.length - replied - consumed - rejected;

    const metrics = telemetry.metrics.snapshot();
    expect(metrics.received).toBe(UNIQUE + DUPES);
    expect(metrics.processed).toBe(replied);
    expect(metrics.deduped).toBe(consumed);
    expect(metrics.rate_limited).toBe(rejected);
    expect(otherFailures).toBe(0);
    // The accounting invariant: nothing disappears without a category (R-43).
    expect(metrics.processed + metrics.deduped + metrics.rate_limited + metrics.failed).toBe(
      metrics.received,
    );
    // Degradation actually engaged and successes actually happened.
    expect(metrics.rate_limited).toBeGreaterThan(0);
    expect(metrics.processed).toBe(220);
    // Every rejection was explicit and logged.
    expect(lines.filter((l) => l['event'] === 'rate_limited')).toHaveLength(rejected);
  });

  it('a round trip is traceable end to end by trace_id (R-42)', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const telemetry = createTelemetry({ stream: { write: (l) => void lines.push(JSON.parse(l)) } });
    const router = new Router(
      new StaticHandlerResolver(new Map([[BOT, new EchoHandler()]])),
      new InMemoryDedupeStore(),
      { telemetry },
    );

    await router.dispatch(inbound(9001));

    const received = lines.find((l) => l['event'] === 'received' && l['message_id'] === 'load-9001');
    const processed = lines.find((l) => l['event'] === 'processed' && l['message_id'] === 'load-9001');
    expect(received).toBeDefined();
    expect(processed).toBeDefined();
    expect(processed!['trace_id']).toBe(received!['trace_id']);
    expect(processed!['outbound_message_id']).toBe('echo:load-9001');
    expect(typeof processed!['duration_ms']).toBe('number');
  });

  it('failed sends surface in dead-letter accounting, not silence', async () => {
    const telemetry = createTelemetry({ stream: { write: () => {} } });
    const db = openDatabase(':memory:');
    const broken: OutboundDispatcher = {
      deliver: async () => {
        throw new Error('channel down');
      },
    };
    const dispatcher = new RetryingDispatcher(broken, db, {
      attempts: 2,
      baseDelayMs: 1,
      sleep: async () => {},
      onDeadLetter: () => telemetry.metrics.increment('dead_lettered'),
    });

    const router = new Router(
      new StaticHandlerResolver(new Map([[BOT, new EchoHandler()]])),
      new InMemoryDedupeStore(),
      { telemetry },
    );
    for (let i = 0; i < 5; i++) {
      const out = await router.dispatch(inbound(8000 + i));
      await dispatcher.deliver(out!);
    }

    expect(telemetry.metrics.snapshot().dead_lettered).toBe(5);
    expect(db.prepare('SELECT COUNT(*) AS c FROM dead_letters').get()).toEqual({ c: 5 });
  });
});
