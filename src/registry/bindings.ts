import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import { ChannelSchema, type Channel } from '../contracts/messages';
import { decryptJson, encryptJson } from './crypto';

export const BindCredentialsSchema = z
  .object({ credentials: z.record(z.string(), z.string().min(1)) })
  .strict();

export type Credentials = Record<string, string>;

export interface ChannelBinding {
  bot_id: string;
  channel: Channel;
  /** Masked credential values — plaintext never leaves the repository (R-20). */
  credentials: Credentials;
}

const mask = (value: string) => `****${value.slice(-4)}`;

export class BindingRepository {
  constructor(
    private db: Database,
    private secret: string,
  ) {}

  bind(botId: string, channel: Channel, credentials: Credentials): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO channel_bindings (bot_id, channel, credentials, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (bot_id, channel)
         DO UPDATE SET credentials = excluded.credentials, updated_at = excluded.updated_at`,
      )
      .run(botId, channel, encryptJson(credentials, this.secret), now, now);
  }

  /** Bindings with masked credentials — safe to return from the API. */
  list(botId: string): ChannelBinding[] {
    const rows = this.db
      .prepare('SELECT channel, credentials FROM channel_bindings WHERE bot_id = ? ORDER BY channel')
      .all(botId) as Array<{ channel: Channel; credentials: string }>;
    return rows.map((row) => {
      const creds = decryptJson<Credentials>(row.credentials, this.secret);
      return {
        bot_id: botId,
        channel: row.channel,
        credentials: Object.fromEntries(Object.entries(creds).map(([k, v]) => [k, mask(v)])),
      };
    });
  }

  /** Plaintext credentials for internal outbound sends only — never for API responses. */
  credentialsFor(botId: string, channel: Channel): Credentials | undefined {
    const row = this.db
      .prepare('SELECT credentials FROM channel_bindings WHERE bot_id = ? AND channel = ?')
      .get(botId, channel) as { credentials: string } | undefined;
    return row && decryptJson<Credentials>(row.credentials, this.secret);
  }

  unbind(botId: string, channel: Channel): boolean {
    return (
      this.db
        .prepare('DELETE FROM channel_bindings WHERE bot_id = ? AND channel = ?')
        .run(botId, channel).changes > 0
    );
  }
}

export const ChannelParamSchema = ChannelSchema;
