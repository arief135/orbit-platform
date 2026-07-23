import Fastify, { type FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../../src/contracts/messages';
import { FlowRegistry, validateFlow } from '../../../src/engine/definition';
import { FlowHandler } from '../../../src/handlers/flow';
import { HttpIntegrationClient, type IntegrationClient } from '../../../src/integrations/client';
import { openDatabase } from '../../../src/registry/db';
import { SessionStore } from '../../../src/sessions/store';

const flowJson = () =>
  JSON.parse(readFileSync(join(__dirname, '../../fixtures/flows/order-status.json'), 'utf8'));

const BOT = 'order-bot';
let counter = 0;
const say = (text: string): NormalizedInbound =>
  parseInbound({
    bot_id: BOT,
    channel: 'web',
    sender_id: 'web:u1',
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `int-${++counter}`,
  });

class StubClient implements IntegrationClient {
  constructor(private outcome: () => Promise<unknown>) {}
  call(): Promise<unknown> {
    return this.outcome();
  }
}

const makeHandler = (client: IntegrationClient) => {
  const flows = new FlowRegistry();
  flows.publish(BOT, flowJson());
  return new FlowHandler(flows, new SessionStore(openDatabase(':memory:'), { ttlSeconds: 300 }), {
    integrations: client,
  });
};

const text = (out: { payload: unknown }) => (out.payload as { text: string }).text;

describe('flow step calls an external API and branches on the result (R-28)', () => {
  it('returns live data in the conversation and branches on the response field', async () => {
    const handler = makeHandler(
      new StubClient(async () => ({ id: 'ORD-7', status: 'shipped', carrier: 'JNE' })),
    );
    await handler.handle(say('hi'));
    const out = await handler.handle(say('1'));
    expect(text(out)).toContain('order ORD-7 shipped via JNE');
  });

  it('branches to a different node for a different response value', async () => {
    const handler = makeHandler(new StubClient(async () => ({ id: 'ORD-8', status: 'processing' })));
    await handler.handle(say('hi'));
    const out = await handler.handle(say('1'));
    expect(text(out)).toContain('ORD-8 is still processing');
  });

  it('unlisted response values follow the default branch', async () => {
    const handler = makeHandler(new StubClient(async () => ({ id: 'ORD-9', status: 'lost' })));
    await handler.handle(say('hi'));
    const out = await handler.handle(say('1'));
    expect(text(out)).toContain('Order status: lost');
  });
});

describe('integration failures route to the fallback branch (R-29)', () => {
  for (const [name, outcome] of [
    ['timeout', () => Promise.reject(new Error('TimeoutError'))],
    ['HTTP error', () => Promise.reject(new Error('integration returned 500'))],
    ['malformed response', () => Promise.reject(new SyntaxError('Unexpected token'))],
  ] as const) {
    it(`${name} falls back and never crashes the conversation`, async () => {
      const handler = makeHandler(new StubClient(outcome));
      await handler.handle(say('hi'));
      const out = await handler.handle(say('1'));
      expect(text(out)).toContain('order lookup is unavailable');

      // The conversation is alive: the flow ended cleanly and restarts.
      const again = await handler.handle(say('hello'));
      expect(text(again)).toContain('Reply 1 to check');
    });
  }
});

describe('integration node validation', () => {
  it('rejects dangling branch and failure targets with specific errors', () => {
    const flow = flowJson();
    flow.nodes.fetch.on_failure = 'ghost';
    flow.nodes.fetch.branch.cases.shipped = 'nowhere';
    expect(() => validateFlow(flow)).toThrow(/nodes\.fetch\.on_failure: node "ghost" does not exist/);
    expect(() => validateFlow(flow)).toThrow(/nodes\.fetch\.branch\.cases\.shipped: node "nowhere" does not exist/);
  });
});

describe('HttpIntegrationClient', () => {
  let stub: FastifyInstance;
  let baseUrl: string;

  beforeAll(async () => {
    stub = Fastify();
    stub.get('/ok', async () => ({ status: 'shipped' }));
    stub.get('/error', async (_req, reply) => reply.code(502).send('bad gateway'));
    stub.get('/garbage', async (_req, reply) => reply.type('application/json').send('{not json'));
    stub.get('/slow', async () => {
      await new Promise((r) => setTimeout(r, 400));
      return {};
    });
    baseUrl = await stub.listen({ port: 0, host: '127.0.0.1' });
  });
  afterAll(() => stub.close());

  it('returns parsed JSON on success', async () => {
    const client = new HttpIntegrationClient();
    await expect(client.call({ url: `${baseUrl}/ok`, method: 'GET' })).resolves.toEqual({
      status: 'shipped',
    });
  });

  it.each(['error', 'garbage'])('throws on /%s', async (path) => {
    const client = new HttpIntegrationClient();
    await expect(client.call({ url: `${baseUrl}/${path}`, method: 'GET' })).rejects.toThrow();
  });

  it('throws on timeout', async () => {
    const client = new HttpIntegrationClient();
    await expect(
      client.call({ url: `${baseUrl}/slow`, method: 'GET', timeout_ms: 50 }),
    ).rejects.toThrow();
  });
});
