import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import { AnalyticsService } from '../ops/analytics';
import type { HandoffService } from '../ops/handoff';
import type { SandboxService } from '../ops/sandbox';
import { isAuthorized } from './auth';
import { BindCredentialsSchema, BindingRepository, ChannelParamSchema } from './bindings';
import { BotRepository, CreateBotSchema, UpdateBotSchema } from './bots';

export interface ApiOptions {
  db: Database;
  /** Valid management API keys. With none configured, every request is rejected (fail closed). */
  apiKeys: readonly string[];
  /** Secret for credential encryption at rest, from env/secret store (R-20). */
  credentialSecret: string;
  /** Enables the /api/handoffs inbox routes (R-30–R-32). */
  handoffs?: HandoffService;
  /** Enables the /api/sandbox routes (R-35). */
  sandbox?: SandboxService;
}

export function buildApp({ db, apiKeys, credentialSecret, handoffs, sandbox }: ApiOptions): FastifyInstance {
  const app = Fastify();
  const bots = new BotRepository(db);
  const bindings = new BindingRepository(db, credentialSecret);

  app.addHook('onRequest', async (req, reply) => {
    if (!isAuthorized(req.headers.authorization, apiKeys)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T | undefined => {
    const result = schema.safeParse(body ?? {});
    return result.success ? result.data : undefined;
  };

  app.post('/api/bots', async (req, reply) => {
    const input = parseBody(CreateBotSchema, req.body);
    if (!input) return reply.code(400).send({ error: 'invalid bot definition' });
    return reply.code(201).send(bots.create(input));
  });

  app.get('/api/bots', async () => bots.list());

  app.get('/api/bots/:id', async (req, reply) => {
    const bot = bots.get((req.params as { id: string }).id);
    return bot ?? reply.code(404).send({ error: 'bot not found' });
  });

  app.patch('/api/bots/:id', async (req, reply) => {
    const input = parseBody(UpdateBotSchema, req.body);
    if (!input) return reply.code(400).send({ error: 'invalid bot update' });
    const bot = bots.update((req.params as { id: string }).id, input);
    return bot ?? reply.code(404).send({ error: 'bot not found' });
  });

  app.delete('/api/bots/:id', async (req, reply) => {
    const deleted = bots.delete((req.params as { id: string }).id);
    return deleted ? reply.code(204).send() : reply.code(404).send({ error: 'bot not found' });
  });

  app.post('/api/bots/:id/publish', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    try {
      return bots.publish(id);
    } catch (err) {
      return reply.code(400).send({ error: `draft failed validation: ${(err as Error).message}` });
    }
  });

  app.post('/api/bots/:id/rollback', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    const body = parseBody(z.object({ version: z.number().int().positive().optional() }).strict(), req.body);
    if (!body) return reply.code(400).send({ error: 'invalid rollback request' });
    try {
      return { version: bots.rollback(id, body.version) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/bots/:id/versions', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    return bots.versions(id);
  });

  app.put('/api/bots/:id/channels/:channel', async (req, reply) => {
    const { id, channel } = req.params as { id: string; channel: string };
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    const parsedChannel = ChannelParamSchema.safeParse(channel);
    if (!parsedChannel.success) return reply.code(400).send({ error: 'unknown channel' });
    const body = parseBody(BindCredentialsSchema, req.body);
    if (!body) return reply.code(400).send({ error: 'invalid credentials payload' });

    bindings.bind(id, parsedChannel.data, body.credentials);
    // Respond with the masked view only — plaintext never leaves the API (R-20).
    return reply.code(200).send(bindings.list(id).find((b) => b.channel === parsedChannel.data));
  });

  app.get('/api/bots/:id/channels', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    return bindings.list(id);
  });

  app.delete('/api/bots/:id/channels/:channel', async (req, reply) => {
    const { id, channel } = req.params as { id: string; channel: string };
    const parsedChannel = ChannelParamSchema.safeParse(channel);
    if (!parsedChannel.success) return reply.code(400).send({ error: 'unknown channel' });
    const removed = bindings.unbind(id, parsedChannel.data);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'binding not found' });
  });

  const analytics = new AnalyticsService(db);
  app.get('/api/analytics/:botId/summary', async (req) =>
    analytics.summary((req.params as { botId: string }).botId),
  );
  app.get('/api/analytics/:botId/dropoff', async (req) =>
    analytics.dropoff((req.params as { botId: string }).botId),
  );
  app.get('/api/analytics/:botId/unmatched', async (req) =>
    analytics.unmatched((req.params as { botId: string }).botId),
  );

  if (sandbox) {
    const SandboxMessageSchema = z
      .object({
        sender: z.string().min(1),
        text: z.string().min(1).optional(),
        button_id: z.string().min(1).optional(),
      })
      .strict()
      .refine((m) => m.text !== undefined || m.button_id !== undefined, {
        message: 'text or button_id required',
      });

    app.post('/api/sandbox/:botId/messages', async (req, reply) => {
      const body = parseBody(SandboxMessageSchema, req.body);
      if (!body) return reply.code(400).send({ error: 'sandbox message requires sender and text or button_id' });
      const outbound = await sandbox.send((req.params as { botId: string }).botId, body);
      return outbound ?? reply.code(202).send({ note: 'message consumed (duplicate or human-controlled)' });
    });
  }

  if (handoffs) {
    app.get('/api/handoffs', async () => handoffs.listOpen());

    app.get('/api/handoffs/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const handoff = handoffs.get(id);
      if (!handoff) return reply.code(404).send({ error: 'handoff not found' });
      return { ...handoff, transcript: handoffs.transcript(id) };
    });

    app.post('/api/handoffs/:id/reply', async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = parseBody(z.object({ text: z.string().min(1) }).strict(), req.body);
      if (!body) return reply.code(400).send({ error: 'reply requires text' });
      try {
        return await handoffs.reply(id, body.text);
      } catch {
        return reply.code(404).send({ error: 'no open handoff' });
      }
    });

    app.post('/api/handoffs/:id/return', async (req, reply) => {
      const { id } = req.params as { id: string };
      try {
        handoffs.returnToBot(id);
        return reply.code(204).send();
      } catch {
        return reply.code(404).send({ error: 'no open handoff' });
      }
    });
  }

  return app;
}
