import { describe, expect, it } from 'vitest';
import {
  deserializeInbound,
  deserializeOutbound,
  parseInbound,
  parseOutbound,
  serializeInbound,
  serializeOutbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../../src/contracts/messages';

const validInbound: NormalizedInbound = {
  bot_id: 'bot-1',
  channel: 'telegram',
  sender_id: 'telegram:12345',
  type: 'text',
  payload: { text: 'hello' },
  timestamp: '2026-07-23T10:00:00.000Z',
  message_id: 'tg-msg-1',
};

const validOutbound: NormalizedOutbound = {
  bot_id: 'bot-1',
  channel: 'telegram',
  sender_id: 'telegram:12345',
  type: 'button',
  payload: {
    text: 'Pick one:',
    buttons: [
      { id: 'hours', label: 'Opening hours' },
      { id: 'location', label: 'Location' },
    ],
  },
  timestamp: '2026-07-23T10:00:01.000Z',
  message_id: 'out-1',
  render_hints: { quick_replies: true },
};

describe('NormalizedInbound schema (R-01)', () => {
  it('accepts a valid text message', () => {
    expect(parseInbound(validInbound)).toEqual(validInbound);
  });

  it.each(['bot_id', 'channel', 'sender_id', 'type', 'payload', 'timestamp', 'message_id'])(
    'rejects when required field %s is missing',
    (field) => {
      const { [field as keyof NormalizedInbound]: _omitted, ...rest } = validInbound;
      expect(() => parseInbound(rest)).toThrow();
    },
  );

  it('rejects an unknown channel', () => {
    expect(() => parseInbound({ ...validInbound, channel: 'discord' })).toThrow();
  });

  it('rejects a sender_id not namespaced by its channel', () => {
    expect(() => parseInbound({ ...validInbound, sender_id: '12345' })).toThrow();
    expect(() => parseInbound({ ...validInbound, sender_id: 'slack:U123' })).toThrow();
    expect(() => parseInbound({ ...validInbound, sender_id: 'telegram:' })).toThrow();
  });

  it('rejects a payload that does not match the type', () => {
    expect(() => parseInbound({ ...validInbound, type: 'location' })).toThrow();
    expect(() =>
      parseInbound({ ...validInbound, payload: { text: 'hi', extra: 'nope' } }),
    ).toThrow();
  });

  it('rejects a non-ISO timestamp', () => {
    expect(() => parseInbound({ ...validInbound, timestamp: 'yesterday' })).toThrow();
  });

  it('accepts every message type with its matching payload', () => {
    const variants: Array<Pick<NormalizedInbound, 'type' | 'payload'>> = [
      { type: 'text', payload: { text: 'hi' } },
      { type: 'image', payload: { url: 'https://x/img.png', caption: 'cap' } },
      { type: 'button', payload: { button_id: 'opt-1', label: 'Option 1' } },
      { type: 'location', payload: { latitude: -6.2, longitude: 106.8 } },
      { type: 'file', payload: { url: 'https://x/f.pdf', filename: 'f.pdf' } },
    ];
    for (const v of variants) {
      expect(() => parseInbound({ ...validInbound, ...v })).not.toThrow();
    }
  });
});

describe('NormalizedOutbound schema (R-02)', () => {
  it('accepts a valid button prompt with render_hints', () => {
    expect(parseOutbound(validOutbound)).toEqual(validOutbound);
  });

  it('defaults render_hints to an empty object', () => {
    const { render_hints: _hints, ...withoutHints } = validOutbound;
    expect(parseOutbound(withoutHints).render_hints).toEqual({});
  });

  it('rejects a button prompt with no buttons', () => {
    expect(() =>
      parseOutbound({ ...validOutbound, payload: { text: 'Pick:', buttons: [] } }),
    ).toThrow();
  });

  it('rejects an inbound-shaped button press payload', () => {
    expect(() =>
      parseOutbound({ ...validOutbound, payload: { button_id: 'x' } }),
    ).toThrow();
  });
});

describe('round-trip serialization (R-03)', () => {
  it('inbound survives serialize → deserialize without loss', () => {
    expect(deserializeInbound(serializeInbound(validInbound))).toEqual(validInbound);
  });

  it('outbound survives serialize → deserialize without loss', () => {
    expect(deserializeOutbound(serializeOutbound(validOutbound))).toEqual(validOutbound);
  });

  it('round-trips every inbound message type without loss', () => {
    const variants: Array<Pick<NormalizedInbound, 'type' | 'payload'>> = [
      { type: 'text', payload: { text: 'hi' } },
      { type: 'image', payload: { url: 'https://x/img.png' } },
      { type: 'button', payload: { button_id: 'opt-1' } },
      { type: 'location', payload: { latitude: 0, longitude: 0, label: 'origin' } },
      { type: 'file', payload: { url: 'https://x/f.pdf', mime_type: 'application/pdf', size_bytes: 10 } },
    ];
    for (const v of variants) {
      const msg = parseInbound({ ...validInbound, ...v });
      expect(deserializeInbound(serializeInbound(msg))).toEqual(msg);
    }
  });
});
