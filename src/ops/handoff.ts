import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import {
  parseOutbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../contracts/messages';
import type { SessionKey } from '../sessions/store';
import type { OutboundDispatcher } from './dispatch';

export interface Handoff {
  id: string;
  bot_id: string;
  channel: string;
  sender_id: string;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
}

export interface TranscriptEntry {
  direction: 'in' | 'out';
  type: string;
  payload: unknown;
  timestamp: string;
}

/**
 * Human handoff (R-30–R-32). While a handoff is open, inbound messages are
 * captured to the transcript instead of reaching the bot; agent replies go
 * back out through the original channel; returning control closes the handoff
 * and clears the session so the bot starts fresh.
 */
export class HandoffService {
  constructor(
    private db: Database,
    private dispatcher: OutboundDispatcher,
    private clearSession: (key: SessionKey) => void,
  ) {}

  open(key: SessionKey): Handoff {
    const existing = this.findOpen(key);
    if (existing) return existing;
    const handoff: Handoff = {
      id: randomUUID(),
      ...key,
      status: 'open',
      opened_at: new Date().toISOString(),
      closed_at: null,
    };
    this.db
      .prepare(
        'INSERT INTO handoffs (id, bot_id, channel, sender_id, status, opened_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(handoff.id, handoff.bot_id, handoff.channel, handoff.sender_id, 'open', handoff.opened_at);
    return handoff;
  }

  findOpen(key: SessionKey): Handoff | undefined {
    return this.db
      .prepare(
        "SELECT * FROM handoffs WHERE bot_id = ? AND channel = ? AND sender_id = ? AND status = 'open'",
      )
      .get(key.bot_id, key.channel, key.sender_id) as Handoff | undefined;
  }

  get(id: string): Handoff | undefined {
    return this.db.prepare('SELECT * FROM handoffs WHERE id = ?').get(id) as Handoff | undefined;
  }

  listOpen(): Handoff[] {
    return this.db
      .prepare("SELECT * FROM handoffs WHERE status = 'open' ORDER BY opened_at")
      .all() as Handoff[];
  }

  /**
   * Router interceptor: while a handoff is open, the user's message goes to
   * the transcript and the bot never sees it. Returns true when consumed.
   */
  intercept(inbound: NormalizedInbound): boolean {
    const key = { bot_id: inbound.bot_id, channel: inbound.channel, sender_id: inbound.sender_id };
    if (!this.findOpen(key)) return false;
    this.log(key, 'in', inbound.type, inbound.payload, inbound.message_id, inbound.timestamp);
    return true;
  }

  /** Agent reply: routed to the user through the original channel (R-31). */
  async reply(id: string, text: string): Promise<NormalizedOutbound> {
    const handoff = this.get(id);
    if (!handoff || handoff.status !== 'open') throw new Error(`No open handoff ${id}`);
    const outbound = parseOutbound({
      bot_id: handoff.bot_id,
      channel: handoff.channel,
      sender_id: handoff.sender_id,
      type: 'text',
      payload: { text },
      timestamp: new Date().toISOString(),
      message_id: `agent:${randomUUID()}`,
    });
    await this.dispatcher.deliver(outbound);
    this.log(handoff, 'out', outbound.type, outbound.payload, outbound.message_id, outbound.timestamp);
    return outbound;
  }

  /** Close the handoff and hand the conversation back to the bot (R-32). */
  returnToBot(id: string): void {
    const handoff = this.get(id);
    if (!handoff || handoff.status !== 'open') throw new Error(`No open handoff ${id}`);
    this.db
      .prepare("UPDATE handoffs SET status = 'closed', closed_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id);
    this.clearSession({
      bot_id: handoff.bot_id,
      channel: handoff.channel as SessionKey['channel'],
      sender_id: handoff.sender_id,
    });
  }

  transcript(id: string): TranscriptEntry[] {
    const handoff = this.get(id);
    if (!handoff) return [];
    const rows = this.db
      .prepare(
        'SELECT direction, type, payload, timestamp FROM message_log WHERE bot_id = ? AND channel = ? AND sender_id = ? ORDER BY id',
      )
      .all(handoff.bot_id, handoff.channel, handoff.sender_id) as Array<
      TranscriptEntry & { payload: string }
    >;
    return rows.map((r) => ({ ...r, payload: JSON.parse(r.payload) }));
  }

  private log(
    key: { bot_id: string; channel: string; sender_id: string },
    direction: 'in' | 'out',
    type: string,
    payload: unknown,
    messageId: string,
    timestamp: string,
  ): void {
    this.db
      .prepare(
        'INSERT INTO message_log (bot_id, channel, sender_id, direction, type, payload, message_id, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(key.bot_id, key.channel, key.sender_id, direction, type, JSON.stringify(payload), messageId, timestamp);
  }
}
