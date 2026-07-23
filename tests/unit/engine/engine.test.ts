import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../../src/contracts/messages';
import { FlowRegistry } from '../../../src/engine/definition';
import { FlowHandler } from '../../../src/handlers/flow';
import { openDatabase } from '../../../src/registry/db';
import { SessionStore } from '../../../src/sessions/store';

const flowJson = () =>
  JSON.parse(readFileSync(join(__dirname, '../../fixtures/flows/store-info.json'), 'utf8'));

const BOT = 'bot-1';
let counter = 0;

const say = (text: string): NormalizedInbound =>
  parseInbound({
    bot_id: BOT,
    channel: 'telegram',
    sender_id: 'telegram:12345',
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `m-${++counter}`,
  });

const press = (button_id: string): NormalizedInbound =>
  parseInbound({ ...say('x'), type: 'button', payload: { button_id }, message_id: `m-${++counter}` });

describe('flow engine across multiple turns (R-23)', () => {
  let handler: FlowHandler;
  let flows: FlowRegistry;

  beforeEach(() => {
    flows = new FlowRegistry();
    flows.publish(BOT, flowJson());
    handler = new FlowHandler(flows, new SessionStore(openDatabase(':memory:'), { ttlSeconds: 300 }));
  });

  it('greets with the menu prompt on first contact', async () => {
    const out = await handler.handle(say('hi'));
    expect(out.type).toBe('button');
    expect(out.payload).toEqual({
      text: 'Welcome! Reply 1 for opening hours, 2 for our location.',
      buttons: [
        { id: 'hours', label: 'Opening hours' },
        { id: 'location', label: 'Location' },
      ],
    });
  });

  it('runs the "1 for hours, 2 for location" exchange across turns', async () => {
    await handler.handle(say('hi'));
    const out = await handler.handle(say('1'));
    expect(out.type).toBe('text');
    expect(out.payload).toEqual({
      text: 'We are open 09:00–17:00, Monday to Saturday.\n\nAnything else? Just say hi again.',
    });

    // Flow ended → session cleared → next message starts from the top.
    const again = await handler.handle(say('hello again'));
    expect(again.type).toBe('button');
  });

  it('matches by option text and by button press', async () => {
    await handler.handle(say('hi'));
    const byText = await handler.handle(say('LOCATION'));
    expect((byText.payload as { text: string }).text).toContain('Jl. Sudirman');

    await handler.handle(say('hi'));
    const byButton = await handler.handle(press('location'));
    expect((byButton.payload as { text: string }).text).toContain('Jl. Sudirman');
  });

  it('re-prompts on invalid input and stays on the same node', async () => {
    await handler.handle(say('hi'));
    const invalid = await handler.handle(say('42'));
    expect(invalid.type).toBe('button');
    expect((invalid.payload as { text: string }).text).toBe("Sorry, I didn't get that. Reply 1 or 2.");

    // Still at the menu: a valid answer now works.
    const ok = await handler.handle(say('2'));
    expect((ok.payload as { text: string }).text).toContain('Jl. Sudirman');
  });

  it('swapping the flow definition changes behavior with zero code change (R-24)', async () => {
    const variant = flowJson();
    variant.nodes.hours.text = 'We are open 24/7.';
    flows.publish(BOT, variant);

    await handler.handle(say('hi'));
    const out = await handler.handle(say('1'));
    expect((out.payload as { text: string }).text).toContain('We are open 24/7.');
  });

  it('keeps independent sessions for different senders', async () => {
    const other: NormalizedInbound = { ...say('hi'), sender_id: 'telegram:999' };
    await handler.handle(say('hi'));
    await handler.handle({ ...other, message_id: `m-${++counter}` });

    const first = await handler.handle(say('1'));
    expect((first.payload as { text: string }).text).toContain('09:00');
    const second = await handler.handle({ ...say('2'), sender_id: 'telegram:999' });
    expect((second.payload as { text: string }).text).toContain('Jl. Sudirman');
  });
});
