import type { Database } from 'better-sqlite3';
import type { Channel } from '../contracts/messages';

export interface SessionKey {
  bot_id: string;
  channel: Channel;
  sender_id: string;
}

export type SessionState = Record<string, unknown>;

export interface SessionStoreOptions {
  /** Session TTL in seconds (R-22). */
  ttlSeconds: number;
  /** Called whenever an expired session is observed and removed. */
  onExpire?: (key: SessionKey) => void;
  /** Injectable clock for tests; epoch milliseconds. */
  now?: () => number;
}

/**
 * Conversation state per (bot_id, channel, sender_id) (R-21). Expiry is lazy:
 * a read past `expires_at` deletes the row, fires `onExpire`, and reports the
 * session as absent, so an expired conversation starts fresh.
 */
export class SessionStore {
  private ttlMs: number;
  private now: () => number;
  private onExpire?: (key: SessionKey) => void;

  constructor(
    private db: Database,
    options: SessionStoreOptions,
  ) {
    this.ttlMs = options.ttlSeconds * 1000;
    this.now = options.now ?? Date.now;
    this.onExpire = options.onExpire;
  }

  get(key: SessionKey): SessionState | undefined {
    const row = this.db
      .prepare('SELECT state, expires_at FROM sessions WHERE bot_id = ? AND channel = ? AND sender_id = ?')
      .get(key.bot_id, key.channel, key.sender_id) as
      | { state: string; expires_at: number }
      | undefined;
    if (!row) return undefined;
    if (row.expires_at <= this.now()) {
      this.delete(key);
      this.onExpire?.(key);
      return undefined;
    }
    return JSON.parse(row.state);
  }

  /** Writes state and refreshes the TTL. */
  set(key: SessionKey, state: SessionState): void {
    this.db
      .prepare(
        `INSERT INTO sessions (bot_id, channel, sender_id, state, expires_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (bot_id, channel, sender_id)
         DO UPDATE SET state = excluded.state, expires_at = excluded.expires_at, updated_at = excluded.updated_at`,
      )
      .run(
        key.bot_id,
        key.channel,
        key.sender_id,
        JSON.stringify(state),
        this.now() + this.ttlMs,
        new Date(this.now()).toISOString(),
      );
  }

  delete(key: SessionKey): void {
    this.db
      .prepare('DELETE FROM sessions WHERE bot_id = ? AND channel = ? AND sender_id = ?')
      .run(key.bot_id, key.channel, key.sender_id);
  }

  /** Removes all expired sessions, firing `onExpire` for each (observable expiry). */
  sweepExpired(): number {
    const expired = this.db
      .prepare('SELECT bot_id, channel, sender_id FROM sessions WHERE expires_at <= ?')
      .all(this.now()) as SessionKey[];
    for (const key of expired) {
      this.delete(key);
      this.onExpire?.(key);
    }
    return expired.length;
  }
}
