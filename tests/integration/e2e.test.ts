import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SlackAdapter, type SlackInbound } from '../../src/adapters/slack/slack';
import { TelegramAdapter, type TelegramUpdate } from '../../src/adapters/telegram/telegram';
import { FlowRegistry } from '../../src/engine/definition';
import { FlowHandler } from '../../src/handlers/flow';
import { buildApp } from '../../src/registry/api';
import type { Bot } from '../../src/registry/bots';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const fixture = <T>(dir: string, name: string): T =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures', dir, name), 'utf8'));

/**
 * Capstone: the full MVP wired together. A bot is created through the
 * authenticated management API, bound to two channels, given a published flow,
 * and then serves the same conversation from Telegram and Slack — with webhook
 * redelivery proven idempotent.
 */
describe('end-to-end MVP round trip', () => {
  it('create → bind two channels → converse on both → replay is deduped', async () => {
    const db = openDatabase(':memory:');
    const auth = { authorization: 'Bearer e2e-key' };
    const app = buildApp({ db, apiKeys: ['e2e-key'], credentialSecret: 'e2e-secret' });

    const created = await app.inject({
      method: 'POST',
      url: '/api/bots',
      payload: { name: 'Store Info', type: 'flow' },
      headers: auth,
    });
    const bot = created.json<Bot>();

    for (const [channel, credentials] of [
      ['telegram', { bot_token: 'tg-secret-token' }],
      ['slack', { bot_token: 'xoxb-secret-token' }],
    ] as const) {
      const bound = await app.inject({
        method: 'PUT',
        url: `/api/bots/${bot.id}/channels/${channel}`,
        payload: { credentials },
        headers: auth,
      });
      expect(bound.statusCode).toBe(200);
      expect(bound.body).not.toContain('secret-token');
    }

    const flows = new FlowRegistry();
    flows.publish(bot.id, fixture('flows', 'store-info.json'));
    const handler = new FlowHandler(flows, new SessionStore(db, { ttlSeconds: 300 }));
    const router = new Router(
      new StaticHandlerResolver(new Map([[bot.id, handler]])),
      new InMemoryDedupeStore(),
    );

    const telegram = new TelegramAdapter();
    const slack = new SlackAdapter();

    // Telegram user walks the flow.
    const tgHello = telegram.toNormalized(fixture<TelegramUpdate>('telegram', 'update_text.json'), bot.id);
    expect((await router.dispatch(tgHello))!.type).toBe('button');
    const tgPress = telegram.toNormalized(
      fixture<TelegramUpdate>('telegram', 'update_callback_query.json'),
      bot.id,
    );
    const tgReply = telegram.toPlatform((await router.dispatch(tgPress))!);
    expect(tgReply.text).toContain('09:00');

    // Slack user walks the same flow, same bot, no bot-logic changes.
    const slackHello = slack.toNormalized(fixture<SlackInbound>('slack', 'event_message.json'), bot.id);
    expect((await router.dispatch(slackHello))!.type).toBe('button');

    // Slack redelivers the same event: exactly one processing.
    expect(await router.dispatch(slackHello)).toBeNull();

    await app.close();
  });
});
