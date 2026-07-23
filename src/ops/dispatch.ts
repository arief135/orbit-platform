import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { serializeOutbound, type NormalizedOutbound } from '../contracts/messages';

/**
 * Delivers an outbound message to its channel (rendering via the channel
 * adapter and calling the platform API with the bot's bound credentials).
 * Implementations: RecordingDispatcher (tests), RetryingDispatcher (M-6.3).
 */
export interface OutboundDispatcher {
  deliver(outbound: NormalizedOutbound): Promise<void>;
}

export class RecordingDispatcher implements OutboundDispatcher {
  delivered: NormalizedOutbound[] = [];

  async deliver(outbound: NormalizedOutbound): Promise<void> {
    this.delivered.push(outbound);
  }
}

export interface RetryPolicy {
  /** Total delivery attempts before dead-lettering. */
  attempts: number;
  /** First backoff delay; doubles each retry. */
  baseDelayMs: number;
  /** Injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Called when a message is dead-lettered (feeds metrics, R-42). */
  onDeadLetter?: (outbound: NormalizedOutbound, attempts: number) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Wraps any dispatcher with exponential backoff; after exhaustion the message
 * is recorded in dead_letters — failed sends are never silently dropped (R-41).
 */
export class RetryingDispatcher implements OutboundDispatcher {
  constructor(
    private inner: OutboundDispatcher,
    private db: Database,
    private policy: RetryPolicy,
  ) {}

  async deliver(outbound: NormalizedOutbound): Promise<void> {
    const sleep = this.policy.sleep ?? defaultSleep;
    let lastError = 'unknown';
    for (let attempt = 1; attempt <= this.policy.attempts; attempt++) {
      try {
        await this.inner.deliver(outbound);
        return;
      } catch (err) {
        lastError = (err as Error).message;
        if (attempt < this.policy.attempts) {
          await sleep(this.policy.baseDelayMs * 2 ** (attempt - 1));
        }
      }
    }
    this.db
      .prepare(
        'INSERT INTO dead_letters (id, bot_id, channel, sender_id, message_id, outbound, attempts, last_error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        randomUUID(),
        outbound.bot_id,
        outbound.channel,
        outbound.sender_id,
        outbound.message_id,
        serializeOutbound(outbound),
        this.policy.attempts,
        lastError,
        new Date().toISOString(),
      );
    this.policy.onDeadLetter?.(outbound, this.policy.attempts);
  }
}
