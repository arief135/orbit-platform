import { parseOutbound, type NormalizedInbound, type NormalizedOutbound } from '../contracts/messages';
import type { BotHandler } from './types';

/**
 * Reference bot implementation (R-05): returns what it received.
 * A button press has no outbound equivalent, so it echoes as text.
 */
export class EchoHandler implements BotHandler {
  async handle(inbound: NormalizedInbound): Promise<NormalizedOutbound> {
    const { type, payload } =
      inbound.type === 'button'
        ? { type: 'text' as const, payload: { text: inbound.payload.label ?? inbound.payload.button_id } }
        : inbound;

    return parseOutbound({
      bot_id: inbound.bot_id,
      channel: inbound.channel,
      sender_id: inbound.sender_id,
      type,
      payload,
      timestamp: new Date().toISOString(),
      message_id: `echo:${inbound.message_id}`,
    });
  }
}
