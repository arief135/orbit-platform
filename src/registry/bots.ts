import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { validateFlow } from '../engine/definition';
import { WebhookConfigSchema } from '../handlers/webhook';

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
  /** The draft configuration — live behavior comes from the published version (R-37). */
  config: Record<string, unknown>;
  published_version: number | null;
  created_at: string;
  updated_at: string;
}

export interface BotVersion {
  version: number;
  created_at: string;
}

interface BotRow {
  id: string;
  name: string;
  type: BotType;
  config: string;
  published_version: number | null;
  created_at: string;
  updated_at: string;
}

const toBot = (row: BotRow): Bot => ({ ...row, config: JSON.parse(row.config) });

export class BotRepository {
  constructor(private db: Database) {}

  create(input: CreateBot): Bot {
    const now = new Date().toISOString();
    const bot: Bot = { id: randomUUID(), ...input, published_version: null, created_at: now, updated_at: now };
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

  /**
   * Snapshot the draft as the next published version (R-36). The draft is
   * validated first — an invalid flow or webhook config never publishes (R-25).
   */
  publish(id: string): BotVersion {
    const bot = this.get(id);
    if (!bot) throw new Error(`No bot ${id}`);
    if (bot.type === 'flow') validateFlow(bot.config['flow']);
    else WebhookConfigSchema.parse(bot.config['webhook']);

    const last = this.db
      .prepare('SELECT MAX(version) AS v FROM bot_versions WHERE bot_id = ?')
      .get(id) as { v: number | null };
    const version: BotVersion = { version: (last.v ?? 0) + 1, created_at: new Date().toISOString() };
    this.db
      .prepare('INSERT INTO bot_versions (bot_id, version, config, created_at) VALUES (?, ?, ?, ?)')
      .run(id, version.version, JSON.stringify(bot.config), version.created_at);
    this.db
      .prepare('UPDATE bots SET published_version = ?, updated_at = ? WHERE id = ?')
      .run(version.version, version.created_at, id);
    return version;
  }

  /** Repoint the published version to an earlier snapshot (R-38). */
  rollback(id: string, version?: number): number {
    const bot = this.get(id);
    if (!bot?.published_version) throw new Error(`Bot ${id} has no published version`);
    const target = version ?? bot.published_version - 1;
    const exists = this.db
      .prepare('SELECT 1 FROM bot_versions WHERE bot_id = ? AND version = ?')
      .get(id, target);
    if (!exists) throw new Error(`Bot ${id} has no version ${target}`);
    this.db
      .prepare('UPDATE bots SET published_version = ?, updated_at = ? WHERE id = ?')
      .run(target, new Date().toISOString(), id);
    return target;
  }

  versions(id: string): BotVersion[] {
    return this.db
      .prepare('SELECT version, created_at FROM bot_versions WHERE bot_id = ? ORDER BY version')
      .all(id) as BotVersion[];
  }

  /** The live configuration: the published snapshot, never the draft (R-37). */
  publishedConfig(id: string): Record<string, unknown> | undefined {
    const row = this.db
      .prepare(
        'SELECT v.config FROM bots b JOIN bot_versions v ON v.bot_id = b.id AND v.version = b.published_version WHERE b.id = ?',
      )
      .get(id) as { config: string } | undefined;
    return row && JSON.parse(row.config);
  }
}
