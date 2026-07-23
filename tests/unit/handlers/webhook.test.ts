import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  parseInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../../src/contracts/messages';
import { signPayload, verifySignature } from '../../../src/contracts/signature';
import { WebhookHandler } from '../../../src/handlers/webhook';

const SECRET = 'shared-webhook-secret';
let stub: FastifyInstance;
let baseUrl: string;

/** A developer's bot service: verifies signatures and answers in kind. */
beforeAll(async () => {
  stub = Fastify();
  stub.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, payload, done) =>
    done(null, payload),
  );

  stub.post('/bot', async (req, reply) => {
    const raw = req.body as string;
    const ok = verifySignature(
      raw,
      SECRET,
      req.headers['x-orbit-timestamp'] as string,
      req.headers['x-orbit-signature'] as string | undefined,
    );
    if (!ok) return reply.code(401).send({ error: 'bad signature' });

    const inbound = parseInbound(JSON.parse(raw));
    const reply_text =
      inbound.type === 'text' ? `You said: ${inbound.payload.text}` : `Received a ${inbound.type}`;
    return {
      bot_id: inbound.bot_id,
      channel: inbound.channel,
      sender_id: inbound.sender_id,
      type: 'text',
      payload: { text: reply_text },
      timestamp: new Date().toISOString(),
      message_id: `dev:${inbound.message_id}`,
      render_hints: {},
    } satisfies NormalizedOutbound;
  });

  stub.post('/slow', async (req, reply) => {
    await new Promise((r) => setTimeout(r, 400));
    return reply.send({});
  });

  stub.post('/malformed', async () => ({ not: 'an outbound message' }));

  baseUrl = await stub.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(() => stub.close());

let counter = 0;
const say = (text: string): NormalizedInbound =>
  parseInbound({
    bot_id: 'hook-bot',
    channel: 'telegram',
    sender_id: 'telegram:12345',
    type: 'text',
    payload: { text },
    timestamp: '2026-07-23T10:00:00.000Z',
    message_id: `wh-${++counter}`,
  });

describe('webhook bot type (R-26)', () => {
  it('forwards the normalized message and relays the reply across a conversation', async () => {
    const handler = new WebhookHandler({ url: `${baseUrl}/bot`, secret: SECRET });

    const first = await handler.handle(say('hello'));
    expect(first.payload).toEqual({ text: 'You said: hello' });

    const second = await handler.handle(say('how are you?'));
    expect(second.payload).toEqual({ text: 'You said: how are you?' });
    expect(second.channel).toBe('telegram');
    expect(second.sender_id).toBe('telegram:12345');
  });
});

describe('signed webhook requests (R-27)', () => {
  it('the receiver accepts a correctly signed request', async () => {
    const handler = new WebhookHandler({ url: `${baseUrl}/bot`, secret: SECRET });
    const out = await handler.handle(say('signed'));
    expect(out.payload).toEqual({ text: 'You said: signed' });
  });

  it('a wrong secret is rejected by the receiver and falls back', async () => {
    const handler = new WebhookHandler({ url: `${baseUrl}/bot`, secret: 'wrong-secret' });
    const out = await handler.handle(say('forged'));
    expect((out.payload as { text: string }).text).toContain('could not process');
    expect(out.message_id).toMatch(/^webhook-fallback:/);
  });

  it('verifySignature rejects tampered bodies and missing signatures', () => {
    const body = JSON.stringify({ a: 1 });
    const ts = '2026-07-23T10:00:00.000Z';
    const sig = signPayload(body, SECRET, ts);

    expect(verifySignature(body, SECRET, ts, sig)).toBe(true);
    expect(verifySignature(JSON.stringify({ a: 2 }), SECRET, ts, sig)).toBe(false);
    expect(verifySignature(body, SECRET, '2027-01-01T00:00:00Z', sig)).toBe(false);
    expect(verifySignature(body, SECRET, ts, undefined)).toBe(false);
  });
});

describe('webhook failure modes fail closed', () => {
  it('timeout produces the fallback reply, not an exception', async () => {
    const handler = new WebhookHandler({ url: `${baseUrl}/slow`, secret: SECRET, timeout_ms: 50 });
    const out = await handler.handle(say('too slow'));
    expect(out.message_id).toMatch(/^webhook-fallback:/);
  });

  it('a malformed response produces the fallback reply', async () => {
    const handler = new WebhookHandler({ url: `${baseUrl}/malformed`, secret: SECRET });
    const out = await handler.handle(say('garbage back'));
    expect(out.message_id).toMatch(/^webhook-fallback:/);
  });

  it('an unreachable URL produces the configured fallback text', async () => {
    const handler = new WebhookHandler({
      url: 'http://127.0.0.1:9/nowhere',
      secret: SECRET,
      timeout_ms: 200,
      fallback_text: 'The bot is napping.',
    });
    const out = await handler.handle(say('anyone home?'));
    expect(out.payload).toEqual({ text: 'The bot is napping.' });
  });
});
