import { parseInbound, type NormalizedInbound, type NormalizedOutbound } from '../../src/contracts/messages';
import { degradeToText, type AdapterCapabilities, type ChannelAdapter } from '../../src/adapters/adapter';
import { runConformanceSuite } from './adapter-conformance';

/**
 * A minimal text-only channel (modelled on the web widget's plain-text mode).
 * It supports nothing but text, so it exercises every degradation path of the
 * conformance suite (R-12), which button-capable adapters skip.
 */
class TextOnlyAdapter implements ChannelAdapter<{ user: string; text: string; id: string }, { text: string }> {
  readonly channel = 'web' as const;
  readonly capabilities: AdapterCapabilities = {
    text: true,
    image: false,
    button: false,
    location: false,
    file: false,
  };

  toNormalized(raw: { user: string; text: string; id: string }, botId: string): NormalizedInbound {
    return parseInbound({
      bot_id: botId,
      channel: this.channel,
      sender_id: `web:${raw.user}`,
      type: 'text',
      payload: { text: raw.text },
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: `web:${raw.id}`,
    });
  }

  toPlatform(outbound: NormalizedOutbound): { text: string } {
    return { text: degradeToText(outbound) };
  }
}

runConformanceSuite('TextOnly (degradation reference)', new TextOnlyAdapter(), {
  peerId: 'web:u1',
  inbound: { text: { user: 'u1', text: 'hi', id: 'm1' } },
});
