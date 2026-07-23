import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WebSend } from '../../src/adapters/web/web';
import { FlowRegistry } from '../../src/engine/definition';
import { FlowHandler } from '../../src/handlers/flow';
import { SandboxService } from '../../src/ops/sandbox';
import { buildApp } from '../../src/registry/api';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const BOT = 'bot-1';
const auth = { authorization: 'Bearer test-key' };

describe('in-app sandbox (R-35)', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    const db = openDatabase(':memory:');
    const flows = new FlowRegistry();
    flows.publish(BOT, JSON.parse(readFileSync(join(__dirname, '../fixtures/flows/store-info.json'), 'utf8')));
    const handler = new FlowHandler(flows, new SessionStore(db, { ttlSeconds: 300 }));
    const router = new Router(new StaticHandlerResolver(new Map([[BOT, handler]])), new InMemoryDedupeStore());
    app = buildApp({ db, apiKeys: ['test-key'], credentialSecret: 's', sandbox: new SandboxService(router) });
  });
  afterEach(() => app.close());

  const send = async (body: Record<string, string>) =>
    (
      await app.inject({
        method: 'POST',
        url: `/api/sandbox/${BOT}/messages`,
        payload: body,
        headers: auth,
      })
    ).json<WebSend>();

  it('walks a full flow conversation in-app with no real channel', async () => {
    const greeting = await send({ sender: 'tester', text: 'hi' });
    expect(greeting.type).toBe('button');
    expect(greeting.payload).toMatchObject({ text: expect.stringContaining('Reply 1 for opening hours') });

    const invalid = await send({ sender: 'tester', text: 'what?' });
    expect((invalid.payload as { text: string }).text).toContain("didn't get that");

    const hours = await send({ sender: 'tester', text: '1' });
    expect(hours.type).toBe('text');
    expect((hours.payload as { text: string }).text).toContain('09:00');
  });

  it('supports button presses like a real channel client', async () => {
    await send({ sender: 'presser', text: 'hi' });
    const reply = await send({ sender: 'presser', button_id: 'location' });
    expect((reply.payload as { text: string }).text).toContain('Jl. Sudirman');
  });

  it('keeps sandbox users isolated from each other', async () => {
    await send({ sender: 'one', text: 'hi' });
    const other = await send({ sender: 'two', text: 'hi' });
    expect(other.type).toBe('button');
  });

  it('rejects a message with neither text nor button_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/sandbox/${BOT}/messages`,
      payload: { sender: 'tester' },
      headers: auth,
    });
    expect(res.statusCode).toBe(400);
  });
});
