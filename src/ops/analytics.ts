import type { Database } from 'better-sqlite3';
import type { NormalizedInbound, NormalizedOutbound } from '../contracts/messages';
import type { FlowTelemetry } from '../handlers/flow';
import type { SessionKey } from '../sessions/store';

/** Logs every accepted message round trip to message_log (feeds R-33 and transcripts). */
export class TrafficLog {
  constructor(private db: Database) {}

  log(direction: 'in' | 'out', msg: NormalizedInbound | NormalizedOutbound): void {
    this.db
      .prepare(
        'INSERT INTO message_log (bot_id, channel, sender_id, direction, type, payload, message_id, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        msg.bot_id,
        msg.channel,
        msg.sender_id,
        direction,
        msg.type,
        JSON.stringify(msg.payload),
        msg.message_id,
        msg.timestamp,
      );
  }
}

/** FlowTelemetry backed by the analytics tables (R-33 drop-offs, R-34 unmatched). */
export class DbFlowTelemetry implements FlowTelemetry {
  constructor(private db: Database) {}

  nodeEntered(key: SessionKey, node: string): void {
    this.event(key, node, 'enter');
  }

  flowEnded(key: SessionKey): void {
    this.event(key, '-', 'end');
  }

  unmatched(key: SessionKey, node: string, input: string): void {
    this.db
      .prepare(
        'INSERT INTO unmatched_inputs (bot_id, channel, sender_id, node, input, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(key.bot_id, key.channel, key.sender_id, node, input, new Date().toISOString());
  }

  private event(key: SessionKey, node: string, event: 'enter' | 'end'): void {
    this.db
      .prepare(
        'INSERT INTO flow_events (bot_id, channel, sender_id, node, event, timestamp) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(key.bot_id, key.channel, key.sender_id, node, event, new Date().toISOString());
  }
}

export interface AnalyticsSummary {
  total: number;
  inbound: number;
  outbound: number;
  by_channel: Record<string, { inbound: number; outbound: number }>;
}

export interface DropoffPoint {
  node: string;
  count: number;
}

export interface UnmatchedInput {
  channel: string;
  sender_id: string;
  node: string;
  input: string;
  timestamp: string;
}

export class AnalyticsService {
  constructor(private db: Database) {}

  /** Message volume and per-channel breakdown (R-33). */
  summary(botId: string): AnalyticsSummary {
    const rows = this.db
      .prepare(
        'SELECT channel, direction, COUNT(*) AS count FROM message_log WHERE bot_id = ? GROUP BY channel, direction',
      )
      .all(botId) as Array<{ channel: string; direction: 'in' | 'out'; count: number }>;

    const summary: AnalyticsSummary = { total: 0, inbound: 0, outbound: 0, by_channel: {} };
    for (const row of rows) {
      summary.total += row.count;
      const channel = (summary.by_channel[row.channel] ??= { inbound: 0, outbound: 0 });
      if (row.direction === 'in') {
        summary.inbound += row.count;
        channel.inbound += row.count;
      } else {
        summary.outbound += row.count;
        channel.outbound += row.count;
      }
    }
    return summary;
  }

  /**
   * Flow drop-off points (R-33): conversations whose *latest* flow event is a
   * node entry (never reached an end), grouped by that node.
   */
  dropoff(botId: string): DropoffPoint[] {
    return this.db
      .prepare(
        `SELECT f.node, COUNT(*) AS count
           FROM flow_events f
           JOIN (SELECT MAX(id) AS id FROM flow_events WHERE bot_id = ? GROUP BY channel, sender_id) last
             ON f.id = last.id
          WHERE f.event = 'enter'
          GROUP BY f.node
          ORDER BY count DESC`,
      )
      .all(botId) as DropoffPoint[];
  }

  /** Unanswered / unmatched user inputs for review (R-34). */
  unmatched(botId: string): UnmatchedInput[] {
    return this.db
      .prepare(
        'SELECT channel, sender_id, node, input, timestamp FROM unmatched_inputs WHERE bot_id = ? ORDER BY id',
      )
      .all(botId) as UnmatchedInput[];
  }
}
