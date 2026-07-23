import { describe, expect, it } from 'vitest';
import { parseInbound, parseOutbound, type NormalizedInbound } from '../../../src/contracts/messages';
import { EchoHandler } from '../../../src/handlers/echo';
import { RecordingDispatcher, RetryingDispatcher, type OutboundDispatcher } from '../../../src/ops/dispatch';
import { openDatabase } from '../../../src/registry/db';
import { InMemoryDedupeStore } from '../../../src/router/dedupe';
import { RateLimitedError, TokenBucketLimiter } from '../../../src/router/ratelimit';
import { Router, StaticHandlerResolver } from '../../../src/router/router';

let counter = 0;
const inbound = (bot = 'bot-1', channel: NormalizedInbound['channel'] = 'telegram'): NormalizedInbound =>
  parseInbound({
    bot_id: bot,
    channel,
    sender_id: `${channel}:1`,
    type: 'text',
    payload: { text: 'hi' },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `rl-${++counter}`,
  });

describe('rate limiting per bot and per channel (R-40)', () => {
  const makeRouter = (limiter: TokenBucketLimiter) =>
    new Router(
      new StaticHandlerResolver(new Map([['bot-1', new EchoHandler()], ['bot-2', new EchoHandler()]])),
      new InMemoryDedupeStore(),
      { limiter },
    );

  it('trips the per-bot limit and recovers after refill', async () => {
    let nowMs = 0;
    const limiter = new TokenBucketLimiter(
      { perBot: { capacity: 3, refillPerSecond: 1 }, perChannel: { capacity: 100, refillPerSecond: 100 } },
      () => nowMs,
    );
    const router = makeRouter(limiter);

    for (let i = 0; i < 3; i++) await router.dispatch(inbound());
    await expect(router.dispatch(inbound())).rejects.toThrow(RateLimitedError);

    nowMs += 1000;
    await expect(router.dispatch(inbound())).resolves.not.toBeNull();
  });

  it('limits per (bot, channel) independently', async () => {
    const limiter = new TokenBucketLimiter(
      { perBot: { capacity: 100, refillPerSecond: 100 }, perChannel: { capacity: 1, refillPerSecond: 0 } },
      () => 0,
    );
    const router = makeRouter(limiter);

    await router.dispatch(inbound('bot-1', 'telegram'));
    await expect(router.dispatch(inbound('bot-1', 'telegram'))).rejects.toThrow(/channel/);
    // A different channel of the same bot still has budget.
    await expect(router.dispatch(inbound('bot-1', 'web'))).resolves.not.toBeNull();
  });

  it('limits bots independently of each other', async () => {
    const limiter = new TokenBucketLimiter(
      { perBot: { capacity: 1, refillPerSecond: 0 }, perChannel: { capacity: 100, refillPerSecond: 100 } },
      () => 0,
    );
    const router = makeRouter(limiter);
    await router.dispatch(inbound('bot-1'));
    await expect(router.dispatch(inbound('bot-1'))).rejects.toThrow(RateLimitedError);
    await expect(router.dispatch(inbound('bot-2'))).resolves.not.toBeNull();
  });
});

describe('retry with backoff and dead-letter (R-41)', () => {
  const outbound = parseOutbound({
    bot_id: 'bot-1',
    channel: 'telegram',
    sender_id: 'telegram:1',
    type: 'text',
    payload: { text: 'out' },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: 'dl-1',
  });

  class FlakyDispatcher implements OutboundDispatcher {
    calls = 0;
    constructor(private failFirst: number) {}
    async deliver(): Promise<void> {
      this.calls++;
      if (this.calls <= this.failFirst) throw new Error(`send failed #${this.calls}`);
    }
  }

  it('retries with exponential backoff and succeeds', async () => {
    const db = openDatabase(':memory:');
    const inner = new FlakyDispatcher(2);
    const delays: number[] = [];
    const dispatcher = new RetryingDispatcher(inner, db, {
      attempts: 4,
      baseDelayMs: 100,
      sleep: async (ms) => void delays.push(ms),
    });

    await dispatcher.deliver(outbound);
    expect(inner.calls).toBe(3);
    expect(delays).toEqual([100, 200]);
    expect(db.prepare('SELECT COUNT(*) AS c FROM dead_letters').get()).toEqual({ c: 0 });
  });

  it('dead-letters after exhausting attempts — never a silent drop', async () => {
    const db = openDatabase(':memory:');
    const inner = new FlakyDispatcher(Infinity);
    const delays: number[] = [];
    let deadLettered = 0;
    const dispatcher = new RetryingDispatcher(inner, db, {
      attempts: 3,
      baseDelayMs: 50,
      sleep: async (ms) => void delays.push(ms),
      onDeadLetter: () => deadLettered++,
    });

    await dispatcher.deliver(outbound);
    expect(inner.calls).toBe(3);
    expect(delays).toEqual([50, 100]);
    expect(deadLettered).toBe(1);

    const row = db.prepare('SELECT * FROM dead_letters').get() as Record<string, unknown>;
    expect(row).toMatchObject({
      bot_id: 'bot-1',
      channel: 'telegram',
      message_id: 'dl-1',
      attempts: 3,
      last_error: 'send failed #3',
    });
  });

  it('a healthy inner dispatcher delivers exactly once with no delays', async () => {
    const db = openDatabase(':memory:');
    const inner = new RecordingDispatcher();
    const dispatcher = new RetryingDispatcher(inner, db, { attempts: 3, baseDelayMs: 50 });
    await dispatcher.deliver(outbound);
    expect(inner.delivered).toHaveLength(1);
  });
});
