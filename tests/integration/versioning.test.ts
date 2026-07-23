import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../src/contracts/messages';
import { buildApp } from '../../src/registry/api';
import { BotRepository, type Bot, type BotVersion } from '../../src/registry/bots';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { DbHandlerResolver } from '../../src/router/resolve';
import { Router } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const auth = { authorization: 'Bearer test-key' };
const flowJson = () =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/flows/store-info.json'), 'utf8'));

let counter = 0;
const say = (botId: string, text: string): NormalizedInbound =>
  parseInbound({
    bot_id: botId,
    channel: 'web',
    sender_id: 'web:u1',
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `v-${++counter}`,
  });

describe('versioning and draft/published separation (R-36, R-37, R-38)', () => {
  let app: FastifyInstance;
  let router: Router;
  let botId: string;

  beforeEach(async () => {
    const db = openDatabase(':memory:');
    app = buildApp({ db, apiKeys: ['test-key'], credentialSecret: 's' });
    router = new Router(
      new DbHandlerResolver(new BotRepository(db), new SessionStore(db, { ttlSeconds: 300 })),
      new InMemoryDedupeStore(),
    );
    const created = await app.inject({
      method: 'POST',
      url: '/api/bots',
      payload: { name: 'Store Bot', type: 'flow', config: { flow: flowJson() } },
      headers: auth,
    });
    botId = created.json<Bot>().id;
  });
  afterEach(() => app.close());

  const publish = () => app.inject({ method: 'POST', url: `/api/bots/${botId}/publish`, headers: auth });
  const hoursReply = async () => {
    await router.dispatch(say(botId, 'hi'));
    const out = await router.dispatch(say(botId, '1'));
    return (out!.payload as { text: string }).text;
  };
  const setDraftHours = (text: string) => {
    const flow = flowJson();
    flow.nodes.hours.text = text;
    return app.inject({
      method: 'PATCH',
      url: `/api/bots/${botId}`,
      payload: { config: { flow } },
      headers: auth,
    });
  };

  it('an unpublished bot serves no traffic', async () => {
    await expect(router.dispatch(say(botId, 'hi'))).rejects.toThrow(/No handler registered/);
  });

  it('editing a draft does not affect live conversations (R-36, R-37)', async () => {
    expect((await publish()).json<BotVersion>().version).toBe(1);
    expect(await hoursReply()).toContain('09:00–17:00');

    await setDraftHours('We are open 24/7 now!');
    expect(await hoursReply()).toContain('09:00–17:00');

    expect((await publish()).json<BotVersion>().version).toBe(2);
    expect(await hoursReply()).toContain('24/7');
  });

  it('rollback restores the previous version (R-38)', async () => {
    await publish();
    await setDraftHours('We are open 24/7 now!');
    await publish();
    expect(await hoursReply()).toContain('24/7');

    const rolled = await app.inject({
      method: 'POST',
      url: `/api/bots/${botId}/rollback`,
      payload: {},
      headers: auth,
    });
    expect(rolled.json<{ version: number }>().version).toBe(1);
    expect(await hoursReply()).toContain('09:00–17:00');

    const versions = await app.inject({ method: 'GET', url: `/api/bots/${botId}/versions`, headers: auth });
    expect(versions.json<BotVersion[]>().map((v) => v.version)).toEqual([1, 2]);
  });

  it('an invalid draft cannot be published and live behavior is untouched (R-25 gate)', async () => {
    await publish();
    const flow = flowJson();
    flow.start = 'ghost';
    await app.inject({
      method: 'PATCH',
      url: `/api/bots/${botId}`,
      payload: { config: { flow } },
      headers: auth,
    });

    const failed = await publish();
    expect(failed.statusCode).toBe(400);
    expect(failed.json<{ error: string }>().error).toContain('node "ghost" does not exist');
    expect(await hoursReply()).toContain('09:00–17:00');
  });

  it('a webhook bot publish validates its config too', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/bots',
      payload: { name: 'Hook Bot', type: 'webhook', config: { webhook: { url: 'https://x' } } },
      headers: auth,
    });
    const hookId = created.json<Bot>().id;
    const failed = await app.inject({ method: 'POST', url: `/api/bots/${hookId}/publish`, headers: auth });
    expect(failed.statusCode).toBe(400);
  });
});
