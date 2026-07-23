import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseInbound, type Channel, type NormalizedInbound } from '../../src/contracts/messages';
import { FlowRegistry } from '../../src/engine/definition';
import { FlowHandler } from '../../src/handlers/flow';
import { DbFlowTelemetry, TrafficLog, type AnalyticsSummary, type DropoffPoint, type UnmatchedInput } from '../../src/ops/analytics';
import { buildApp } from '../../src/registry/api';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const BOT = 'bot-1';
const auth = { authorization: 'Bearer test-key' };

let counter = 0;
const say = (text: string, channel: Channel = 'telegram', user = '12345'): NormalizedInbound =>
  parseInbound({
    bot_id: BOT,
    channel,
    sender_id: `${channel}:${user}`,
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `an-${++counter}`,
  });

describe('analytics (R-33, R-34)', () => {
  let router: Router;
  let app: FastifyInstance;

  beforeEach(() => {
    const db = openDatabase(':memory:');
    const flows = new FlowRegistry();
    flows.publish(BOT, JSON.parse(readFileSync(join(__dirname, '../fixtures/flows/store-info.json'), 'utf8')));
    const handler = new FlowHandler(flows, new SessionStore(db, { ttlSeconds: 300 }), {
      telemetry: new DbFlowTelemetry(db),
    });
    router = new Router(
      new StaticHandlerResolver(new Map([[BOT, handler]])),
      new InMemoryDedupeStore(),
      undefined,
      new TrafficLog(db),
    );
    app = buildApp({ db, apiKeys: ['test-key'], credentialSecret: 's' });
  });
  afterEach(() => app.close());

  const seed = async () => {
    // User A (telegram) completes the flow: 2 in, 2 out.
    await router.dispatch(say('hi', 'telegram', 'a'));
    await router.dispatch(say('1', 'telegram', 'a'));
    // User B (web) reaches the menu, sends an unmatched answer, abandons: 2 in, 2 out.
    await router.dispatch(say('hello', 'web', 'b'));
    await router.dispatch(say('42', 'web', 'b'));
  };

  it('reports message volume and per-channel breakdown (R-33)', async () => {
    await seed();
    const res = await app.inject({ method: 'GET', url: `/api/analytics/${BOT}/summary`, headers: auth });
    const summary = res.json<AnalyticsSummary>();
    expect(summary.total).toBe(8);
    expect(summary.inbound).toBe(4);
    expect(summary.outbound).toBe(4);
    expect(summary.by_channel).toEqual({
      telegram: { inbound: 2, outbound: 2 },
      web: { inbound: 2, outbound: 2 },
    });
  });

  it('reports flow drop-off points (R-33)', async () => {
    await seed();
    const res = await app.inject({ method: 'GET', url: `/api/analytics/${BOT}/dropoff`, headers: auth });
    // User A finished (latest event: end). User B is stuck at the menu.
    expect(res.json<DropoffPoint[]>()).toEqual([{ node: 'menu', count: 1 }]);
  });

  it('logs unmatched inputs for review (R-34)', async () => {
    await seed();
    const res = await app.inject({ method: 'GET', url: `/api/analytics/${BOT}/unmatched`, headers: auth });
    const unmatched = res.json<UnmatchedInput[]>();
    expect(unmatched).toHaveLength(1);
    expect(unmatched[0]).toMatchObject({
      channel: 'web',
      sender_id: 'web:b',
      node: 'menu',
      input: '42',
    });
  });

  it('a replayed message is not double-counted', async () => {
    const msg = say('hi', 'telegram', 'c');
    await router.dispatch(msg);
    await router.dispatch(msg);
    const res = await app.inject({ method: 'GET', url: `/api/analytics/${BOT}/summary`, headers: auth });
    expect(res.json<AnalyticsSummary>().by_channel['telegram']).toEqual({ inbound: 1, outbound: 1 });
  });
});
