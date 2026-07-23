import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../../src/registry/api';
import { openDatabase } from '../../../src/registry/db';

describe('management API auth (R-15)', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({ db: openDatabase(':memory:'), apiKeys: ['correct-key'], credentialSecret: 'test-secret' });
  });
  afterEach(() => app.close());

  it('rejects a request with no credentials', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/bots' });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a request with a wrong key', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/bots',
      headers: { authorization: 'Bearer wrong-key' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects a malformed authorization header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/bots',
      headers: { authorization: 'correct-key' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects writes as well as reads', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/bots',
      payload: { name: 'x', type: 'flow' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('accepts a request with a valid key', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/bots',
      headers: { authorization: 'Bearer correct-key' },
    });
    expect(res.statusCode).toBe(200);
  });

  it('rejects everything when no keys are configured (fail closed)', async () => {
    const closed = buildApp({ db: openDatabase(':memory:'), apiKeys: [], credentialSecret: 'test-secret' });
    const res = await closed.inject({
      method: 'GET',
      url: '/api/bots',
      headers: { authorization: 'Bearer correct-key' },
    });
    expect(res.statusCode).toBe(401);
    await closed.close();
  });
});
