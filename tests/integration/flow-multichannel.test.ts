import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { SlackAdapter, type SlackInbound, type SlackSend } from '../../src/adapters/slack/slack';
import { TelegramAdapter, type TelegramUpdate } from '../../src/adapters/telegram/telegram';
import { FlowRegistry } from '../../src/engine/definition';
import { FlowHandler } from '../../src/handlers/flow';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const BOT = 'bot-1';

const fixture = <T>(dir: string, name: string): T =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures', dir, name), 'utf8'));

/**
 * The agnostic promise (R-09): the *same* flow bot, unchanged, drives a
 * conversation arriving from Slack exactly as it does from Telegram. No bot
 * logic knows which channel it is on.
 */
describe('one flow bot, two channels, zero bot-logic changes', () => {
  let router: Router;

  beforeEach(() => {
    const db = openDatabase(':memory:');
    const flows = new FlowRegistry();
    flows.publish(BOT, fixture('flows', 'store-info.json'));
    const handler = new FlowHandler(flows, new SessionStore(db, { ttlSeconds: 300 }));
    router = new Router(new StaticHandlerResolver(new Map([[BOT, handler]])), new InMemoryDedupeStore());
  });

  it('runs the flow over the Telegram adapter', async () => {
    const telegram = new TelegramAdapter();
    const first = await router.dispatch(
      telegram.toNormalized(fixture<TelegramUpdate>('telegram', 'update_text.json'), BOT),
    );
    const greeting = telegram.toPlatform(first!);
    expect(greeting.method).toBe('sendMessage');
    expect(greeting.reply_markup).toBeDefined();

    const press = telegram.toNormalized(
      fixture<TelegramUpdate>('telegram', 'update_callback_query.json'),
      BOT,
    );
    const reply = telegram.toPlatform((await router.dispatch(press))!);
    expect(reply).toMatchObject({ method: 'sendMessage' });
    expect(reply.text).toContain('09:00');
  });

  it('runs the same flow over the Slack adapter', async () => {
    const slack = new SlackAdapter();
    const first = await router.dispatch(
      slack.toNormalized(fixture<SlackInbound>('slack', 'event_message.json'), BOT),
    );
    const greeting: SlackSend = slack.toPlatform(first!);
    expect(greeting.method).toBe('chat.postMessage');
    expect(greeting.channel).toBe('D024BE91L');
    expect(greeting.blocks).toBeDefined();

    const press = slack.toNormalized(fixture<SlackInbound>('slack', 'block_actions.json'), BOT);
    const reply = slack.toPlatform((await router.dispatch(press))!);
    expect(reply.text).toContain('09:00');
  });

  it('keeps Telegram and Slack conversations independent for the same bot', async () => {
    const telegram = new TelegramAdapter();
    const slack = new SlackAdapter();

    await router.dispatch(telegram.toNormalized(fixture<TelegramUpdate>('telegram', 'update_text.json'), BOT));
    await router.dispatch(slack.toNormalized(fixture<SlackInbound>('slack', 'event_message.json'), BOT));

    // The Slack user answers; the Telegram user's menu must still be pending.
    const slackReply = (await router.dispatch(
      slack.toNormalized(fixture<SlackInbound>('slack', 'block_actions.json'), BOT),
    ))!;
    expect((slackReply.payload as { text: string }).text).toContain('09:00');

    const telegramPress = telegram.toNormalized(
      fixture<TelegramUpdate>('telegram', 'update_callback_query.json'),
      BOT,
    );
    const telegramReply = (await router.dispatch(telegramPress))!;
    expect((telegramReply.payload as { text: string }).text).toContain('09:00');
  });
});
