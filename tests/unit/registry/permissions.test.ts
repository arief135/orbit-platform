import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../../src/registry/api';
import type { Bot } from '../../../src/registry/bots';
import { openDatabase } from '../../../src/registry/db';

const ADMIN = 'bootstrap-admin-key';
const VIEWER = 'viewer-key-1234567890';
const EDITOR_A = 'editor-a-key-1234567890';

const header = (key: string) => ({ authorization: `Bearer ${key}` });

describe('roles and per-bot permissions (R-39)', () => {
  let app: FastifyInstance;
  let botA: string;
  let botB: string;

  beforeEach(async () => {
    app = buildApp({ db: openDatabase(':memory:'), apiKeys: [ADMIN], credentialSecret: 's' });

    for (const name of ['A', 'B'] as const) {
      const created = await app.inject({
        method: 'POST',
        url: '/api/bots',
        payload: { name: `Bot ${name}`, type: 'flow' },
        headers: header(ADMIN),
      });
      if (name === 'A') botA = created.json<Bot>().id;
      else botB = created.json<Bot>().id;
    }

    await app.inject({
      method: 'POST',
      url: '/api/keys',
      payload: { key: VIEWER, role: 'viewer', bot_ids: null },
      headers: header(ADMIN),
    });
    await app.inject({
      method: 'POST',
      url: '/api/keys',
      payload: { key: EDITOR_A, role: 'editor', bot_ids: [botA] },
      headers: header(ADMIN),
    });
  });
  afterEach(() => app.close());

  it('only admins can mint API keys', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/keys',
      payload: { key: 'sneaky-key-1234567890', role: 'admin', bot_ids: null },
      headers: header(EDITOR_A),
    });
    expect(res.statusCode).toBe(403);
  });

  it('a viewer can read but never write', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/bots', headers: header(VIEWER) })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/bots',
          payload: { name: 'Nope', type: 'flow' },
          headers: header(VIEWER),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: `/api/bots/${botA}`,
          payload: { name: 'Nope' },
          headers: header(VIEWER),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/bots/${botA}`, headers: header(VIEWER) })).statusCode,
    ).toBe(403);
  });

  it('a bot-scoped editor works inside its scope and is blocked outside it', async () => {
    const okWrite = await app.inject({
      method: 'PATCH',
      url: `/api/bots/${botA}`,
      payload: { name: 'Renamed by editor' },
      headers: header(EDITOR_A),
    });
    expect(okWrite.statusCode).toBe(200);

    const blockedWrite = await app.inject({
      method: 'PATCH',
      url: `/api/bots/${botB}`,
      payload: { name: 'Should not happen' },
      headers: header(EDITOR_A),
    });
    expect(blockedWrite.statusCode).toBe(403);

    const blockedRead = await app.inject({ method: 'GET', url: `/api/bots/${botB}`, headers: header(EDITOR_A) });
    expect(blockedRead.statusCode).toBe(403);

    const blockedAnalytics = await app.inject({
      method: 'GET',
      url: `/api/analytics/${botB}/summary`,
      headers: header(EDITOR_A),
    });
    expect(blockedAnalytics.statusCode).toBe(403);
  });

  it('the bot list is filtered to the principal scope', async () => {
    const listed = await app.inject({ method: 'GET', url: '/api/bots', headers: header(EDITOR_A) });
    const ids = listed.json<Bot[]>().map((b) => b.id);
    expect(ids).toEqual([botA]);
  });

  it('an unknown key is 401, not 403', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/bots', headers: header('who-dis-1234567890') });
    expect(res.statusCode).toBe(401);
  });

  it('the admin remains unaffected', async () => {
    const res = await app.inject({ method: 'DELETE', url: `/api/bots/${botB}`, headers: header(ADMIN) });
    expect(res.statusCode).toBe(204);
  });
});
