import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseInbound, type NormalizedInbound } from '../../src/contracts/messages';
import { FlowRegistry } from '../../src/engine/definition';
import { FlowHandler } from '../../src/handlers/flow';
import { RecordingDispatcher } from '../../src/ops/dispatch';
import { HandoffService, type Handoff } from '../../src/ops/handoff';
import { buildApp } from '../../src/registry/api';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

const BOT = 'support-bot';
const auth = { authorization: 'Bearer test-key' };

let counter = 0;
const say = (text: string): NormalizedInbound =>
  parseInbound({
    bot_id: BOT,
    channel: 'telegram',
    sender_id: 'telegram:12345',
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `ho-${++counter}`,
  });

describe('human handoff (R-30, R-31, R-32)', () => {
  let router: Router;
  let handoffs: HandoffService;
  let dispatcher: RecordingDispatcher;
  let app: FastifyInstance;

  beforeEach(() => {
    const db = openDatabase(':memory:');
    const sessions = new SessionStore(db, { ttlSeconds: 300 });
    dispatcher = new RecordingDispatcher();
    handoffs = new HandoffService(db, dispatcher, (key) => sessions.delete(key));

    const flows = new FlowRegistry();
    flows.publish(BOT, JSON.parse(readFileSync(join(__dirname, '../fixtures/flows/support.json'), 'utf8')));
    const handler = new FlowHandler(flows, sessions, { onEscalate: (key) => handoffs.open(key) });
    router = new Router(new StaticHandlerResolver(new Map([[BOT, handler]])), new InMemoryDedupeStore(), {
      interceptor: handoffs,
    });
    app = buildApp({ db, apiKeys: ['test-key'], credentialSecret: 's', handoffs });
  });
  afterEach(() => app.close());

  const escalate = async () => {
    await router.dispatch(say('hi'));
    return (await router.dispatch(say('2')))!;
  };

  it('a conversation escalates from bot to human (R-30)', async () => {
    const out = await escalate();
    expect((out.payload as { text: string }).text).toContain('Connecting you to a human agent');

    const open = (await app.inject({ method: 'GET', url: '/api/handoffs', headers: auth })).json<Handoff[]>();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ bot_id: BOT, channel: 'telegram', sender_id: 'telegram:12345' });
  });

  it('while escalated, user messages reach the transcript, not the bot', async () => {
    await escalate();
    const consumed = await router.dispatch(say('my order is broken'));
    expect(consumed).toBeNull();

    const id = handoffs.listOpen()[0]!.id;
    const detail = await app.inject({ method: 'GET', url: `/api/handoffs/${id}`, headers: auth });
    const transcript = detail.json<{ transcript: Array<{ direction: string; payload: unknown }> }>().transcript;
    expect(transcript).toEqual([
      expect.objectContaining({ direction: 'in', payload: { text: 'my order is broken' } }),
    ]);
  });

  it('agent replies route back through the original channel (R-31)', async () => {
    await escalate();
    await router.dispatch(say('my order is broken'));

    const id = handoffs.listOpen()[0]!.id;
    const reply = await app.inject({
      method: 'POST',
      url: `/api/handoffs/${id}/reply`,
      payload: { text: 'Hi, agent Sam here — checking now.' },
      headers: auth,
    });
    expect(reply.statusCode).toBe(200);

    expect(dispatcher.delivered).toHaveLength(1);
    expect(dispatcher.delivered[0]).toMatchObject({
      channel: 'telegram',
      sender_id: 'telegram:12345',
      payload: { text: 'Hi, agent Sam here — checking now.' },
    });
  });

  it('control returns to the bot and the flow answers again (R-32)', async () => {
    await escalate();
    const id = handoffs.listOpen()[0]!.id;

    const done = await app.inject({ method: 'POST', url: `/api/handoffs/${id}/return`, headers: auth });
    expect(done.statusCode).toBe(204);
    expect(handoffs.listOpen()).toHaveLength(0);

    const back = await router.dispatch(say('hello again'));
    expect(back).not.toBeNull();
    expect((back!.payload as { text: string }).text).toContain('Reply 1 for opening hours');
  });

  it('replying to a closed handoff is a 404', async () => {
    await escalate();
    const id = handoffs.listOpen()[0]!.id;
    await app.inject({ method: 'POST', url: `/api/handoffs/${id}/return`, headers: auth });
    const reply = await app.inject({
      method: 'POST',
      url: `/api/handoffs/${id}/reply`,
      payload: { text: 'too late' },
      headers: auth,
    });
    expect(reply.statusCode).toBe(404);
  });
});
