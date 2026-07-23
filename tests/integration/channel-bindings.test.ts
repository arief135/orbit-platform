import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/registry/api';
import { BindingRepository } from '../../src/registry/bindings';
import type { Bot } from '../../src/registry/bots';
import { openDatabase } from '../../src/registry/db';

const API_KEY = 'test-api-key';
const SECRET = 'unit-test-secret';
const auth = { authorization: `Bearer ${API_KEY}` };

const TELEGRAM_TOKEN = '7700900123:AAHrx8mJ2vKq33abcdEFGHijkLMNopQR5tu';
const SLACK_TOKEN = 'xoxb-17653672481-19874698323-pdFZKVeTuE8sk7oOcBrzbqgy';

describe('channel bindings and credentials (M-3.4)', () => {
  let app: FastifyInstance;
  let db: ReturnType<typeof openDatabase>;
  let botId: string;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    app = buildApp({ db, apiKeys: [API_KEY], credentialSecret: SECRET });
    const created = await app.inject({
      method: 'POST',
      url: '/api/bots',
      payload: { name: 'Multi Bot', type: 'flow' },
      headers: auth,
    });
    botId = created.json<Bot>().id;
  });
  afterEach(() => app.close());

  const bind = (channel: string, credentials: Record<string, string>) =>
    app.inject({
      method: 'PUT',
      url: `/api/bots/${botId}/channels/${channel}`,
      payload: { credentials },
      headers: auth,
    });

  it('one bot binds to multiple channels simultaneously (R-18, R-19)', async () => {
    expect((await bind('telegram', { bot_token: TELEGRAM_TOKEN })).statusCode).toBe(200);
    expect((await bind('slack', { bot_token: SLACK_TOKEN })).statusCode).toBe(200);

    const listed = await app.inject({ method: 'GET', url: `/api/bots/${botId}/channels`, headers: auth });
    const bindings = listed.json<Array<{ channel: string }>>();
    expect(bindings.map((b) => b.channel).sort()).toEqual(['slack', 'telegram']);

    // Internally, each channel resolves its own plaintext credentials for sends.
    const repo = new BindingRepository(db, SECRET);
    expect(repo.credentialsFor(botId, 'telegram')).toEqual({ bot_token: TELEGRAM_TOKEN });
    expect(repo.credentialsFor(botId, 'slack')).toEqual({ bot_token: SLACK_TOKEN });
  });

  it('credentials are encrypted at rest (R-20)', async () => {
    await bind('telegram', { bot_token: TELEGRAM_TOKEN });
    const row = db
      .prepare('SELECT credentials FROM channel_bindings WHERE bot_id = ?')
      .get(botId) as { credentials: string };
    expect(row.credentials).not.toContain(TELEGRAM_TOKEN);
    expect(row.credentials).not.toContain('bot_token');
  });

  it('the API never returns credentials in plaintext (R-20)', async () => {
    const put = await bind('telegram', { bot_token: TELEGRAM_TOKEN });
    const get = await app.inject({ method: 'GET', url: `/api/bots/${botId}/channels`, headers: auth });

    for (const body of [put.body, get.body]) {
      expect(body).not.toContain(TELEGRAM_TOKEN);
    }
    const masked = get.json<Array<{ credentials: Record<string, string> }>>()[0]!;
    expect(masked.credentials['bot_token']).toBe(`****${TELEGRAM_TOKEN.slice(-4)}`);
  });

  it('rebinding replaces credentials and unbinding removes them', async () => {
    await bind('telegram', { bot_token: TELEGRAM_TOKEN });
    await bind('telegram', { bot_token: 'new-token-9999' });
    const repo = new BindingRepository(db, SECRET);
    expect(repo.credentialsFor(botId, 'telegram')).toEqual({ bot_token: 'new-token-9999' });

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/bots/${botId}/channels/telegram`,
      headers: auth,
    });
    expect(del.statusCode).toBe(204);
    expect(repo.credentialsFor(botId, 'telegram')).toBeUndefined();
  });

  it('rejects bindings for unknown bots and unknown channels', async () => {
    const badBot = await app.inject({
      method: 'PUT',
      url: '/api/bots/ghost/channels/telegram',
      payload: { credentials: { bot_token: 'x' } },
      headers: auth,
    });
    expect(badBot.statusCode).toBe(404);
    expect((await bind('discord', { bot_token: 'x' })).statusCode).toBe(400);
    expect((await bind('telegram', {})).statusCode).toBe(200);
  });
});
