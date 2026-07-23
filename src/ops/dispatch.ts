import type { NormalizedOutbound } from '../contracts/messages';

/**
 * Delivers an outbound message to its channel (rendering via the channel
 * adapter and calling the platform API with the bot's bound credentials).
 * Implementations: RecordingDispatcher (tests), RetryingDispatcher (M-6.3).
 */
export interface OutboundDispatcher {
  deliver(outbound: NormalizedOutbound): Promise<void>;
}

export class RecordingDispatcher implements OutboundDispatcher {
  delivered: NormalizedOutbound[] = [];

  async deliver(outbound: NormalizedOutbound): Promise<void> {
    this.delivered.push(outbound);
  }
}
