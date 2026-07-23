import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export const BotTypeSchema = z.enum(['flow', 'webhook']);
export type BotType = z.infer<typeof BotTypeSchema>;

export const CreateBotSchema = z
  .object({
    name: z.string().min(1),
    type: BotTypeSchema,
    config: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type CreateBot = z.infer<typeof CreateBotSchema>;

export const UpdateBotSchema = z
  .object({
    name: z.string().min(1).optional(),
    type: BotTypeSchema.optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type UpdateBot = z.infer<typeof UpdateBotSchema>;

export interface Bot {
  id: string;
  name: string;
  type: BotType;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface BotRow {
  id: string;
  name: string;
  type: BotType;
  config: string;
  created_at: string;
  updated_at: string;
}

const toBot = (row: BotRow): Bot => ({ ...row, config: JSON.parse(row.config) });

export class BotRepository {
  constructor(private db: Database) {}

  create(input: CreateBot): Bot {
    const now = new Date().toISOString();
    const bot: Bot = { id: randomUUID(), ...input, created_at: now, updated_at: now };
    this.db
      .prepare('INSERT INTO bots (id, name, type, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(bot.id, bot.name, bot.type, JSON.stringify(bot.config), bot.created_at, bot.updated_at);
    return bot;
  }

  get(id: string): Bot | undefined {
    const row = this.db.prepare('SELECT * FROM bots WHERE id = ?').get(id) as BotRow | undefined;
    return row && toBot(row);
  }

  list(): Bot[] {
    const rows = this.db.prepare('SELECT * FROM bots ORDER BY created_at').all() as BotRow[];
    return rows.map(toBot);
  }

  update(id: string, input: UpdateBot): Bot | undefined {
    const existing = this.get(id);
    if (!existing) return undefined;
    const next: Bot = { ...existing, ...input, updated_at: new Date().toISOString() };
    this.db
      .prepare('UPDATE bots SET name = ?, type = ?, config = ?, updated_at = ? WHERE id = ?')
      .run(next.name, next.type, JSON.stringify(next.config), next.updated_at, id);
    return next;
  }

  delete(id: string): boolean {
    return this.db.prepare('DELETE FROM bots WHERE id = ?').run(id).changes > 0;
  }
}
