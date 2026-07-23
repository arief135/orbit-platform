import { describe, expect, it } from 'vitest';
import { degradeToText, type ChannelAdapter } from '../../src/adapters/adapter';
import {
  MessageTypeSchema,
  NormalizedInboundSchema,
  parseOutbound,
  type MessageType,
  type NormalizedOutbound,
} from '../../src/contracts/messages';

export interface ConformanceFixtures {
  /** Raw platform payloads keyed by the inbound type they should normalize to. */
  inbound: Partial<Record<MessageType, unknown>>;
  /** A channel-plausible sender_id to address outbound messages to. */
  peerId: string;
}

const OUTBOUND_PAYLOADS: Record<MessageType, unknown> = {
  text: { text: 'hello' },
  image: { url: 'https://example.com/a.png', caption: 'a picture' },
  button: {
    text: 'Pick one:',
    buttons: [
      { id: 'hours', label: 'Opening hours' },
      { id: 'location', label: 'Location' },
    ],
  },
  location: { latitude: -6.2, longitude: 106.8, label: 'HQ' },
  file: { url: 'https://example.com/f.pdf', filename: 'f.pdf' },
};

/**
 * Adapter conformance suite (R-10). Runs against any ChannelAdapter; every
 * shipped adapter must pass. Covers normalization validity, idempotency-key
 * stability, full outbound coverage, and graceful degradation (R-12).
 */
export function runConformanceSuite(
  name: string,
  adapter: ChannelAdapter<never, unknown>,
  fixtures: ConformanceFixtures,
): void {
  const cast = adapter as ChannelAdapter<unknown, unknown>;

  const outboundOf = (type: MessageType): NormalizedOutbound =>
    parseOutbound({
      bot_id: 'bot-conf',
      channel: adapter.channel,
      sender_id: fixtures.peerId,
      type,
      payload: OUTBOUND_PAYLOADS[type],
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: `conf-${type}`,
    });

  describe(`${name} adapter conformance (R-10)`, () => {
    it('declares a capability for every message type', () => {
      for (const type of MessageTypeSchema.options) {
        expect(typeof adapter.capabilities[type], `capabilities.${type}`).toBe('boolean');
      }
    });

    for (const [type, raw] of Object.entries(fixtures.inbound)) {
      it(`normalizes an inbound ${type} payload to a valid contract message`, () => {
        const inbound = cast.toNormalized(raw, 'bot-conf');
        expect(() => NormalizedInboundSchema.parse(inbound)).not.toThrow();
        expect(inbound.type).toBe(type);
        expect(inbound.channel).toBe(adapter.channel);
        expect(inbound.sender_id.startsWith(`${adapter.channel}:`)).toBe(true);
      });

      it(`produces a stable message_id for a redelivered ${type} payload`, () => {
        expect(cast.toNormalized(raw, 'bot-conf').message_id).toBe(
          cast.toNormalized(raw, 'bot-conf').message_id,
        );
      });
    }

    for (const type of MessageTypeSchema.options) {
      it(`renders an outbound ${type} message without erroring (R-12)`, () => {
        expect(cast.toPlatform(outboundOf(type))).toBeTruthy();
      });
    }

    it('degrades unsupported outbound types to text rather than erroring (R-12)', () => {
      for (const type of MessageTypeSchema.options) {
        if (adapter.capabilities[type]) continue;
        const rendered = JSON.stringify(cast.toPlatform(outboundOf(type)));
        expect(rendered, `${type} should degrade to its text fallback`).toContain(
          JSON.stringify(degradeToText(outboundOf(type))).slice(1, -1),
        );
      }
    });

    it('renders buttons as a numbered list when the channel lacks buttons (R-12)', () => {
      if (adapter.capabilities.button) return;
      const rendered = JSON.stringify(cast.toPlatform(outboundOf('button')));
      expect(rendered).toContain('1. Opening hours');
      expect(rendered).toContain('2. Location');
    });
  });
}
