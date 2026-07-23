import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import { AnalyticsService } from '../ops/analytics';
import type { HandoffService } from '../ops/handoff';
import type { SandboxService } from '../ops/sandbox';
import type { Metrics } from '../ops/telemetry';
import { AuthService, permits, type Principal } from './auth';
import { BindCredentialsSchema, BindingRepository, ChannelParamSchema } from './bindings';
import { BotRepository, CreateBotSchema, UpdateBotSchema } from './bots';

declare module 'fastify' {
  interface FastifyRequest {
    principal: Principal;
  }
}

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
  /** Enables GET /api/metrics (R-42). */
  metrics?: Metrics;
  /** Serves the dashboard (R-44) from this directory at `/`. */
  dashboardDir?: string;
  /** Invoked for every registered route; the docs coverage test uses this (R-51). */
  routeCollector?: (method: string, path: string) => void;
}

export function buildApp({
  db,
  apiKeys,
  credentialSecret,
  handoffs,
  sandbox,
  metrics,
  dashboardDir,
  routeCollector,
}: ApiOptions): FastifyInstance {
  const app = Fastify();
  const bots = new BotRepository(db);
  const bindings = new BindingRepository(db, credentialSecret);

  if (routeCollector) {
    app.addHook('onRoute', (route) => {
      for (const method of Array.isArray(route.method) ? route.method : [route.method]) {
        if (method !== 'HEAD' && method !== 'OPTIONS') routeCollector(method, route.path);
      }
    });
  }

  if (dashboardDir) {
    app.register(fastifyStatic, { root: dashboardDir });
  }

  const auth = new AuthService(db, apiKeys);
  app.decorateRequest('principal');
  app.addHook('onRequest', async (req, reply) => {
    // Only the API is key-guarded; dashboard assets are public and log in in-app.
    if (!req.url.startsWith('/api/')) return;
    const principal = auth.resolve(req.headers.authorization);
    if (!principal) return reply.code(401).send({ error: 'unauthorized' });
    req.principal = principal;
  });

  /** Who am I: lets the dashboard adapt to the caller's role (R-50). */
  app.get('/api/me', async (req) => req.principal);

  const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T | undefined => {
    const result = schema.safeParse(body ?? {});
    return result.success ? result.data : undefined;
  };

  /** Route guard (R-39): replies 403 and returns false when not permitted. */
  const allow = (req: FastifyRequest, reply: FastifyReply, action: 'read' | 'write', botId?: string): boolean => {
    if (permits(req.principal, action, botId)) return true;
    reply.code(403).send({ error: 'forbidden' });
    return false;
  };

  app.post('/api/keys', async (req, reply) => {
    if (req.principal.role !== 'admin') return reply.code(403).send({ error: 'forbidden' });
    const body = parseBody(
      z
        .object({
          key: z.string().min(16),
          role: z.enum(['admin', 'editor', 'viewer']),
          bot_ids: z.array(z.string().min(1)).nullable().default(null),
        })
        .strict(),
      req.body,
    );
    if (!body) return reply.code(400).send({ error: 'invalid key definition' });
    return reply.code(201).send(auth.createKey(body.key, body.role, body.bot_ids));
  });

  app.post('/api/bots', async (req, reply) => {
    if (!allow(req, reply, 'write')) return;
    const input = parseBody(CreateBotSchema, req.body);
    if (!input) return reply.code(400).send({ error: 'invalid bot definition' });
    return reply.code(201).send(bots.create(input));
  });

  app.get('/api/bots', async (req) =>
    bots.list().filter((bot) => permits(req.principal, 'read', bot.id)),
  );

  app.get('/api/bots/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!allow(req, reply, 'read', id)) return;
    const bot = bots.get(id);
    return bot ?? reply.code(404).send({ error: 'bot not found' });
  });

  app.patch('/api/bots/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!allow(req, reply, 'write', id)) return;
    const input = parseBody(UpdateBotSchema, req.body);
    if (!input) return reply.code(400).send({ error: 'invalid bot update' });
    const bot = bots.update(id, input);
    return bot ?? reply.code(404).send({ error: 'bot not found' });
  });

  app.delete('/api/bots/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!allow(req, reply, 'write', id)) return;
    const deleted = bots.delete(id);
    return deleted ? reply.code(204).send() : reply.code(404).send({ error: 'bot not found' });
  });

  app.post('/api/bots/:id/publish', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!allow(req, reply, 'write', id)) return;
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    try {
      return bots.publish(id);
    } catch (err) {
      return reply.code(400).send({ error: `draft failed validation: ${(err as Error).message}` });
    }
  });

  app.post('/api/bots/:id/rollback', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!allow(req, reply, 'write', id)) return;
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
    if (!allow(req, reply, 'read', id)) return;
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    return bots.versions(id);
  });

  app.put('/api/bots/:id/channels/:channel', async (req, reply) => {
    const { id, channel } = req.params as { id: string; channel: string };
    if (!allow(req, reply, 'write', id)) return;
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
    if (!allow(req, reply, 'read', id)) return;
    if (!bots.get(id)) return reply.code(404).send({ error: 'bot not found' });
    return bindings.list(id);
  });

  app.delete('/api/bots/:id/channels/:channel', async (req, reply) => {
    const { id, channel } = req.params as { id: string; channel: string };
    if (!allow(req, reply, 'write', id)) return;
    const parsedChannel = ChannelParamSchema.safeParse(channel);
    if (!parsedChannel.success) return reply.code(400).send({ error: 'unknown channel' });
    const removed = bindings.unbind(id, parsedChannel.data);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'binding not found' });
  });

  const analytics = new AnalyticsService(db);
  for (const [path, query] of [
    ['summary', (botId: string) => analytics.summary(botId)],
    ['dropoff', (botId: string) => analytics.dropoff(botId)],
    ['unmatched', (botId: string) => analytics.unmatched(botId)],
  ] as const) {
    app.get(`/api/analytics/:botId/${path}`, async (req, reply) => {
      const { botId } = req.params as { botId: string };
      if (!allow(req, reply, 'read', botId)) return;
      return query(botId);
    });
  }

  if (metrics) {
    app.get('/api/metrics', async () => metrics.snapshot());
  }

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
      if (!allow(req, reply, 'write', handoffs.get(id)?.bot_id)) return;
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
      if (!allow(req, reply, 'write', handoffs.get(id)?.bot_id)) return;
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
