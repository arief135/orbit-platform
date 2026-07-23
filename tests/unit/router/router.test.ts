import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { toNormalized, toPlatform, type TelegramUpdate } from '../../../src/adapters/telegram/telegram';
import { parseInbound } from '../../../src/contracts/messages';
import { EchoHandler } from '../../../src/handlers/echo';
import { InMemoryDedupeStore } from '../../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../../src/router/router';

const telegramTextUpdate: TelegramUpdate = JSON.parse(
  readFileSync(join(__dirname, '../../fixtures/telegram/update_text.json'), 'utf8'),
);

const makeRouter = (botId = 'bot-1') => {
  const handler = new EchoHandler();
  const spy = vi.spyOn(handler, 'handle');
  const router = new Router(
    new StaticHandlerResolver(new Map([[botId, handler]])),
    new InMemoryDedupeStore(),
  );
  return { router, spy };
};

describe('Router dispatch (R-04)', () => {
  it('routes adapter → handler → adapter for a full round trip', async () => {
    const { router } = makeRouter();
    const inbound = toNormalized(telegramTextUpdate, 'bot-1');
    const outbound = await router.dispatch(inbound);

    expect(outbound).not.toBeNull();
    const send = toPlatform(outbound!);
    expect(send).toEqual({ method: 'sendMessage', chat_id: 5512345678, text: 'hello bot' });
  });

  it('throws for an unknown bot_id', async () => {
    const { router } = makeRouter();
    const inbound = parseInbound({
      bot_id: 'ghost-bot',
      channel: 'web',
      sender_id: 'web:u1',
      type: 'text',
      payload: { text: 'hi' },
      timestamp: '2026-07-23T10:00:00.000Z',
      message_id: 'm-x',
    });
    await expect(router.dispatch(inbound)).rejects.toThrow(/No handler registered/);
  });
});

describe('Idempotency on message_id (R-06)', () => {
  it('a replayed message produces exactly one reply and one handler invocation', async () => {
    const { router, spy } = makeRouter();
    const inbound = toNormalized(telegramTextUpdate, 'bot-1');

    const first = await router.dispatch(inbound);
    const replay = await router.dispatch(inbound);

    expect(first).not.toBeNull();
    expect(replay).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('distinct message_ids are each processed', async () => {
    const { router, spy } = makeRouter();
    const base = toNormalized(telegramTextUpdate, 'bot-1');
    await router.dispatch(base);
    await router.dispatch({ ...base, message_id: 'telegram:update:726180999' });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
