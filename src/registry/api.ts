import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import { isAuthorized } from './auth';
import { BotRepository, CreateBotSchema, UpdateBotSchema } from './bots';

export interface ApiOptions {
  db: Database;
  /** Valid management API keys. With none configured, every request is rejected (fail closed). */
  apiKeys: readonly string[];
}

export function buildApp({ db, apiKeys }: ApiOptions): FastifyInstance {
  const app = Fastify();
  const bots = new BotRepository(db);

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

  return app;
}
