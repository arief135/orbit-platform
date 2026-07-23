import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { degradeToText, type ChannelAdapter } from '../../../src/adapters/adapter';
import { TelegramAdapter, type TelegramUpdate } from '../../../src/adapters/telegram/telegram';
import { NormalizedInboundSchema, parseOutbound } from '../../../src/contracts/messages';

describe('formal adapter interface (R-07)', () => {
  it('TelegramAdapter satisfies ChannelAdapter and converts both directions', () => {
    const adapter: ChannelAdapter<TelegramUpdate, unknown> = new TelegramAdapter();
    expect(adapter.channel).toBe('telegram');
    expect(adapter.capabilities.button).toBe(true);

    const update: TelegramUpdate = JSON.parse(
      readFileSync(join(__dirname, '../../fixtures/telegram/update_text.json'), 'utf8'),
    );
    const inbound = adapter.toNormalized(update, 'bot-1');
    expect(() => NormalizedInboundSchema.parse(inbound)).not.toThrow();
    expect(inbound.channel).toBe(adapter.channel);

    const send = adapter.toPlatform(
      parseOutbound({
        bot_id: 'bot-1',
        channel: 'telegram',
        sender_id: inbound.sender_id,
        type: 'text',
        payload: { text: 'ok' },
        timestamp: '2026-07-23T10:00:00.000Z',
        message_id: 'out-1',
      }),
    );
    expect(send).toMatchObject({ method: 'sendMessage' });
  });

  it('degradeToText renders buttons as a numbered list', () => {
    const out = parseOutbound({
      bot_id: 'bot-1',
      channel: 'web',
      sender_id: 'web:u1',
      type: 'button',
      payload: {
        text: 'Pick one:',
        buttons: [
          { id: 'hours', label: 'Opening hours' },
          { id: 'location', label: 'Location' },
        ],
      },
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: 'out-2',
    });
    expect(degradeToText(out)).toBe('Pick one:\n1. Opening hours\n2. Location');
  });
});
