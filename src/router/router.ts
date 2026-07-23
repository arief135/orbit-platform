import { randomUUID } from 'node:crypto';
import type { NormalizedInbound, NormalizedOutbound } from '../contracts/messages';
import type { BotHandler } from '../handlers/types';
import type { Telemetry } from '../ops/telemetry';
import type { DedupeStore } from './dedupe';
import type { TokenBucketLimiter } from './ratelimit';

export interface HandlerResolver {
  resolve(botId: string): BotHandler | undefined;
}

export class StaticHandlerResolver implements HandlerResolver {
  constructor(private handlers: Map<string, BotHandler>) {}

  resolve(botId: string): BotHandler | undefined {
    return this.handlers.get(botId);
  }
}

/** Consumes an inbound message before it reaches the bot (e.g. human control, R-30). */
export interface InboundInterceptor {
  intercept(inbound: NormalizedInbound): boolean | Promise<boolean>;
}

/** Receives every accepted message for logging/analytics (R-33). */
export interface TrafficSink {
  log(direction: 'in' | 'out', msg: NormalizedInbound | NormalizedOutbound): void;
}

/**
 * Dispatches a normalized inbound message to its bot handler and returns the
 * outbound reply to the caller (the originating adapter). Returns null for a
 * replayed `message_id` — a redelivered webhook must cause no duplicate
 * side effects (R-06) — or when an interceptor consumed the message.
 */
export interface RouterOptions {
  interceptor?: InboundInterceptor;
  traffic?: TrafficSink;
  /** Per-bot and per-channel inbound limits; over-limit dispatch throws RateLimitedError (R-40). */
  limiter?: TokenBucketLimiter;
  /** Structured logs + counters covering every round trip (R-42). */
  telemetry?: Telemetry;
}

export class Router {
  constructor(
    private resolver: HandlerResolver,
    private dedupe: DedupeStore,
    private opts: RouterOptions = {},
  ) {}

  async dispatch(inbound: NormalizedInbound): Promise<NormalizedOutbound | null> {
    const t = this.opts.telemetry;
    const trace = {
      trace_id: randomUUID(),
      bot_id: inbound.bot_id,
      channel: inbound.channel,
      message_id: inbound.message_id,
    };
    const started = Date.now();
    t?.metrics.increment('received');
    t?.logger.info({ ...trace, event: 'received', type: inbound.type });

    // Dedupe first: a redelivered webhook must not consume rate-limit tokens.
    if (!this.dedupe.claim(inbound.message_id)) {
      t?.metrics.increment('deduped');
      t?.logger.info({ ...trace, event: 'deduped' });
      return null;
    }
    try {
      this.opts.limiter?.check(inbound);
    } catch (err) {
      t?.metrics.increment('rate_limited');
      t?.logger.warn({ ...trace, event: 'rate_limited', reason: (err as Error).message });
      throw err;
    }
    // An interceptor that consumes the message logs it itself (e.g. transcript).
    if (this.opts.interceptor && (await this.opts.interceptor.intercept(inbound))) {
      t?.metrics.increment('intercepted');
      t?.logger.info({ ...trace, event: 'intercepted' });
      return null;
    }
    this.opts.traffic?.log('in', inbound);

    const handler = this.resolver.resolve(inbound.bot_id);
    if (!handler) {
      t?.metrics.increment('failed');
      t?.logger.error({ ...trace, event: 'failed', reason: 'no handler' });
      throw new Error(`No handler registered for bot ${inbound.bot_id}`);
    }

    try {
      const outbound = await handler.handle(inbound);
      this.opts.traffic?.log('out', outbound);
      t?.metrics.increment('processed');
      t?.logger.info({
        ...trace,
        event: 'processed',
        outbound_message_id: outbound.message_id,
        duration_ms: Date.now() - started,
      });
      return outbound;
    } catch (err) {
      t?.metrics.increment('failed');
      t?.logger.error({ ...trace, event: 'failed', reason: (err as Error).message });
      throw err;
    }
  }
}
