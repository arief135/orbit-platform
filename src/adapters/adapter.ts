import type {
  Channel,
  MessageType,
  NormalizedInbound,
  NormalizedOutbound,
} from '../contracts/messages';

/**
 * The contract every channel adapter must satisfy (R-07). Adapters depend on
 * /contracts only (R-11) — this file must never import from engine, registry,
 * sessions, router, or handlers.
 */

/** Which outbound message types the channel renders natively. */
export type AdapterCapabilities = Record<MessageType, boolean>;

export interface ChannelAdapter<TInboundRaw = unknown, TOutboundRaw = unknown> {
  readonly channel: Channel;
  readonly capabilities: AdapterCapabilities;
  /** Platform-native payload → normalized inbound. Throws on unrecognizable payloads. */
  toNormalized(raw: TInboundRaw, botId: string): NormalizedInbound;
  /**
   * Normalized outbound → platform-native send payload. Must not throw for any
   * valid outbound of this channel: unsupported types degrade gracefully (R-12).
   */
  toPlatform(outbound: NormalizedOutbound): TOutboundRaw;
}

/**
 * Shared fallback: renders any outbound as plain text for channels without
 * native support for its type. Buttons become a numbered list; replying with
 * the number selects the option (flows should match on "1", "2", …).
 */
export function degradeToText(outbound: NormalizedOutbound): string {
  switch (outbound.type) {
    case 'text':
      return outbound.payload.text;
    case 'button':
      return [
        outbound.payload.text,
        ...outbound.payload.buttons.map((b, i) => `${i + 1}. ${b.label}`),
      ].join('\n');
    case 'image':
      return outbound.payload.caption
        ? `${outbound.payload.caption}: ${outbound.payload.url}`
        : outbound.payload.url;
    case 'location':
      return outbound.payload.label
        ? `${outbound.payload.label} (${outbound.payload.latitude}, ${outbound.payload.longitude})`
        : `(${outbound.payload.latitude}, ${outbound.payload.longitude})`;
    case 'file':
      return outbound.payload.filename
        ? `${outbound.payload.filename}: ${outbound.payload.url}`
        : outbound.payload.url;
  }
}
