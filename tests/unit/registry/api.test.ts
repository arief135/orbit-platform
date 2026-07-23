import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../../src/registry/api';
import { openDatabase } from '../../../src/registry/db';
import type { Bot } from '../../../src/registry/bots';

const API_KEY = 'test-api-key';
const auth = { authorization: `Bearer ${API_KEY}` };

describe('bot management API', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({ db: openDatabase(':memory:'), apiKeys: [API_KEY], credentialSecret: 'test-secret' });
  });
  afterEach(() => app.close());

  const createBot = async (body: unknown = { name: 'FAQ Bot', type: 'flow' }) =>
    app.inject({ method: 'POST', url: '/api/bots', payload: body as object, headers: auth });

  describe('full CRUD lifecycle (R-13)', () => {
    it('creates, reads, updates, and deletes a bot', async () => {
      const created = await createBot();
      expect(created.statusCode).toBe(201);
      const bot = created.json<Bot>();
      expect(bot).toMatchObject({ name: 'FAQ Bot', type: 'flow', config: {} });

      const fetched = await app.inject({ method: 'GET', url: `/api/bots/${bot.id}`, headers: auth });
      expect(fetched.json<Bot>()).toEqual(bot);

      const listed = await app.inject({ method: 'GET', url: '/api/bots', headers: auth });
      expect(listed.json<Bot[]>()).toHaveLength(1);

      const updated = await app.inject({
        method: 'PATCH',
        url: `/api/bots/${bot.id}`,
        payload: { name: 'Support Bot' },
        headers: auth,
      });
      expect(updated.json<Bot>().name).toBe('Support Bot');

      const deleted = await app.inject({ method: 'DELETE', url: `/api/bots/${bot.id}`, headers: auth });
      expect(deleted.statusCode).toBe(204);
      const gone = await app.inject({ method: 'GET', url: `/api/bots/${bot.id}`, headers: auth });
      expect(gone.statusCode).toBe(404);
    });

    it('returns 400 for an invalid create body', async () => {
      expect((await createBot({ name: '' })).statusCode).toBe(400);
      expect((await createBot({ name: 'x', type: 'psychic' })).statusCode).toBe(400);
    });

    it('returns 404 for operations on a missing bot', async () => {
      const gets = await app.inject({ method: 'GET', url: '/api/bots/nope', headers: auth });
      expect(gets.statusCode).toBe(404);
      const patches = await app.inject({
        method: 'PATCH',
        url: '/api/bots/nope',
        payload: { name: 'x' },
        headers: auth,
      });
      expect(patches.statusCode).toBe(404);
      const deletes = await app.inject({ method: 'DELETE', url: '/api/bots/nope', headers: auth });
      expect(deletes.statusCode).toBe(404);
    });
  });

  describe('unique stable IDs (R-14)', () => {
    it('IDs are unique under concurrent creation', async () => {
      const responses = await Promise.all(
        Array.from({ length: 50 }, (_, i) => createBot({ name: `bot-${i}`, type: 'flow' })),
      );
      const ids = responses.map((r) => r.json<Bot>().id);
      expect(new Set(ids).size).toBe(50);
    });

    it('the ID is stable across reads and updates', async () => {
      const bot = (await createBot()).json<Bot>();
      await app.inject({
        method: 'PATCH',
        url: `/api/bots/${bot.id}`,
        payload: { name: 'renamed' },
        headers: auth,
      });
      const after = await app.inject({ method: 'GET', url: `/api/bots/${bot.id}`, headers: auth });
      expect(after.json<Bot>().id).toBe(bot.id);
    });
  });

  describe('bot type declaration (R-17)', () => {
    it('accepts flow and webhook types and persists them', async () => {
      const flow = (await createBot({ name: 'a', type: 'flow' })).json<Bot>();
      const webhook = (await createBot({ name: 'b', type: 'webhook' })).json<Bot>();
      expect(flow.type).toBe('flow');
      expect(webhook.type).toBe('webhook');
    });

    it('rejects a bot with no type', async () => {
      expect((await createBot({ name: 'x' })).statusCode).toBe(400);
    });
  });
});
