import type { NormalizedInbound, NormalizedOutbound } from '../contracts/messages';

export interface BotHandler {
  handle(inbound: NormalizedInbound): Promise<NormalizedOutbound>;
}
