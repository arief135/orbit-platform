import type { NormalizedInbound, NormalizedOutbound } from '../contracts/messages';
import type { BotHandler } from '../handlers/types';
import type { DedupeStore } from './dedupe';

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
export class Router {
  constructor(
    private resolver: HandlerResolver,
    private dedupe: DedupeStore,
    private interceptor?: InboundInterceptor,
    private traffic?: TrafficSink,
  ) {}

  async dispatch(inbound: NormalizedInbound): Promise<NormalizedOutbound | null> {
    if (!this.dedupe.claim(inbound.message_id)) return null;
    // An interceptor that consumes the message logs it itself (e.g. transcript).
    if (this.interceptor && (await this.interceptor.intercept(inbound))) return null;
    this.traffic?.log('in', inbound);

    const handler = this.resolver.resolve(inbound.bot_id);
    if (!handler) throw new Error(`No handler registered for bot ${inbound.bot_id}`);

    const outbound = await handler.handle(inbound);
    this.traffic?.log('out', outbound);
    return outbound;
  }
}
