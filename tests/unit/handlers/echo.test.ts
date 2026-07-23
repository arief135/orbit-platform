import { describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../../src/contracts/messages';
import { EchoHandler } from '../../../src/handlers/echo';

const inbound = (overrides: Partial<NormalizedInbound> = {}): NormalizedInbound =>
  parseInbound({
    bot_id: 'bot-1',
    channel: 'web',
    sender_id: 'web:user-1',
    type: 'text',
    payload: { text: 'hello' },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: 'm-1',
    ...overrides,
  });

describe('EchoHandler (R-05)', () => {
  const handler = new EchoHandler();

  it('echoes a text message back to the sender', async () => {
    const out = await handler.handle(inbound());
    expect(out.bot_id).toBe('bot-1');
    expect(out.channel).toBe('web');
    expect(out.sender_id).toBe('web:user-1');
    expect(out.type).toBe('text');
    expect(out.payload).toEqual({ text: 'hello' });
  });

  it('produces a distinct message_id from the inbound one', async () => {
    const out = await handler.handle(inbound());
    expect(out.message_id).not.toBe('m-1');
  });

  it('echoes media payloads unchanged', async () => {
    const msg = inbound({ type: 'image', payload: { url: 'https://x/a.png', caption: 'c' } });
    const out = await handler.handle(msg);
    expect(out.type).toBe('image');
    expect(out.payload).toEqual(msg.payload);
  });

  it('echoes a button press as text', async () => {
    const msg = inbound({ type: 'button', payload: { button_id: 'opt-1', label: 'Option 1' } });
    const out = await handler.handle(msg);
    expect(out.type).toBe('text');
    expect(out.payload).toEqual({ text: 'Option 1' });
  });
});
