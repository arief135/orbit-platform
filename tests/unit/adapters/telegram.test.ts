import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseOutbound } from '../../../src/contracts/messages';
import { toNormalized, toPlatform, type TelegramUpdate } from '../../../src/adapters/telegram/telegram';

const fixture = (name: string): TelegramUpdate =>
  JSON.parse(readFileSync(join(__dirname, '../../fixtures/telegram', name), 'utf8'));

const BOT = 'bot-1';

describe('Telegram adapter: platform → normalized (R-08)', () => {
  it('converts a text update', () => {
    const n = toNormalized(fixture('update_text.json'), BOT);
    expect(n).toMatchObject({
      bot_id: BOT,
      channel: 'telegram',
      sender_id: 'telegram:5512345678',
      type: 'text',
      payload: { text: 'hello bot' },
      message_id: 'telegram:update:726180231',
    });
    expect(n.timestamp).toBe(new Date(1753264800 * 1000).toISOString());
  });

  it('converts a photo update, picking the largest size', () => {
    const n = toNormalized(fixture('update_photo.json'), BOT);
    expect(n.type).toBe('image');
    expect(n.payload).toEqual({ url: 'telegram:file:AgACAgUAAxkBAAMBig', caption: 'look at this' });
  });

  it('converts a callback_query to a button press', () => {
    const n = toNormalized(fixture('update_callback_query.json'), BOT);
    expect(n.type).toBe('button');
    expect(n.payload).toEqual({ button_id: 'hours' });
    expect(n.sender_id).toBe('telegram:5512345678');
  });

  it('converts a location update', () => {
    const n = toNormalized(fixture('update_location.json'), BOT);
    expect(n.type).toBe('location');
    expect(n.payload).toEqual({ latitude: -6.208763, longitude: 106.845599 });
  });

  it('converts a document update', () => {
    const n = toNormalized(fixture('update_document.json'), BOT);
    expect(n.type).toBe('file');
    expect(n.payload).toEqual({
      url: 'telegram:file:BQACAgUAAxkBAANKdoc',
      filename: 'invoice.pdf',
      mime_type: 'application/pdf',
      size_bytes: 48213,
    });
  });

  it('rejects an update with no recognized content', () => {
    const bare = { update_id: 1, message: { message_id: 1, from: { id: 5 }, chat: { id: 5 }, date: 1753264800 } };
    expect(() => toNormalized(bare, BOT)).toThrow(/no recognized/);
  });
});

describe('Telegram adapter: normalized → platform (R-08)', () => {
  const outbound = (type: string, payload: unknown) =>
    parseOutbound({
      bot_id: BOT,
      channel: 'telegram',
      sender_id: 'telegram:5512345678',
      type,
      payload,
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: 'out-1',
    });

  it('renders text as sendMessage', () => {
    expect(toPlatform(outbound('text', { text: 'hi there' }))).toEqual({
      method: 'sendMessage',
      chat_id: 5512345678,
      text: 'hi there',
    });
  });

  it('renders a button prompt as an inline keyboard', () => {
    const send = toPlatform(
      outbound('button', {
        text: 'Pick one:',
        buttons: [
          { id: 'hours', label: 'Opening hours' },
          { id: 'location', label: 'Location' },
        ],
      }),
    );
    expect(send.method).toBe('sendMessage');
    expect(send.reply_markup).toEqual({
      inline_keyboard: [
        [{ text: 'Opening hours', callback_data: 'hours' }],
        [{ text: 'Location', callback_data: 'location' }],
      ],
    });
  });

  it('renders image, location, and file to their send methods', () => {
    expect(toPlatform(outbound('image', { url: 'https://x/a.png' })).method).toBe('sendPhoto');
    expect(toPlatform(outbound('location', { latitude: 1, longitude: 2 })).method).toBe('sendLocation');
    expect(toPlatform(outbound('file', { url: 'https://x/f.pdf' })).method).toBe('sendDocument');
  });

  it('rejects a non-telegram outbound', () => {
    const msg = parseOutbound({
      bot_id: BOT,
      channel: 'web',
      sender_id: 'web:u1',
      type: 'text',
      payload: { text: 'x' },
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: 'out-2',
    });
    expect(() => toPlatform(msg)).toThrow(/Not a Telegram/);
  });
});
