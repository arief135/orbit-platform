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

/**
 * Dispatches a normalized inbound message to its bot handler and returns the
 * outbound reply to the caller (the originating adapter). Returns null for a
 * replayed `message_id` — a redelivered webhook must cause no duplicate
 * side effects (R-06).
 */
export class Router {
  constructor(
    private resolver: HandlerResolver,
    private dedupe: DedupeStore,
  ) {}

  async dispatch(inbound: NormalizedInbound): Promise<NormalizedOutbound | null> {
    if (!this.dedupe.claim(inbound.message_id)) return null;

    const handler = this.resolver.resolve(inbound.bot_id);
    if (!handler) throw new Error(`No handler registered for bot ${inbound.bot_id}`);

    return handler.handle(inbound);
  }
}
