import {
  parseInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../contracts/messages';
import { degradeToText, type AdapterCapabilities, type ChannelAdapter } from '../adapter';

/**
 * Slack channel adapter. Depends only on /contracts (CLAUDE.md §6).
 *
 * sender_id encodes the conversation: `slack:<channel_id>:<user_id>` — the
 * channel segment is the reply target for chat.postMessage. Inbound comes from
 * the Events API (event_callback envelopes) or interactivity (block_actions).
 */

interface SlackEventEnvelope {
  type: 'event_callback';
  event_id: string;
  event: {
    type: string;
    subtype?: string;
    channel: string;
    user: string;
    text?: string;
    ts: string;
    files?: Array<{ name?: string; mimetype?: string; size?: number; url_private?: string }>;
  };
}

interface SlackBlockActions {
  type: 'block_actions';
  user: { id: string };
  channel: { id: string };
  trigger_id: string;
  actions: Array<{ action_id: string; value?: string; action_ts: string; text?: { text?: string } }>;
}

export type SlackInbound = SlackEventEnvelope | SlackBlockActions;

/** A payload for the Slack Web API: POST /api/<method>. */
export interface SlackSend {
  method: 'chat.postMessage';
  channel: string;
  text: string;
  blocks?: unknown[];
}

const tsToIso = (ts: string) => new Date(Number(ts) * 1000).toISOString();

export class SlackAdapter implements ChannelAdapter<SlackInbound, SlackSend> {
  readonly channel = 'slack' as const;
  readonly capabilities: AdapterCapabilities = {
    text: true,
    button: true,
    image: false,
    location: false,
    file: false,
  };

  toNormalized(raw: SlackInbound, botId: string): NormalizedInbound {
    if (raw.type === 'block_actions') {
      const action = raw.actions[0];
      if (!action) throw new Error('Unsupported Slack payload: block_actions with no actions');
      return parseInbound({
        bot_id: botId,
        channel: this.channel,
        sender_id: `slack:${raw.channel.id}:${raw.user.id}`,
        type: 'button',
        payload: {
          button_id: action.value ?? action.action_id,
          ...(action.text?.text ? { label: action.text.text } : {}),
        },
        timestamp: tsToIso(action.action_ts),
        // trigger_id is unique per interaction — the idempotency key.
        message_id: `slack:action:${raw.trigger_id}`,
      });
    }

    const event = raw.event;
    if (event.type !== 'message') {
      throw new Error(`Unsupported Slack event type: ${event.type}`);
    }
    const base = {
      bot_id: botId,
      channel: this.channel,
      sender_id: `slack:${event.channel}:${event.user}`,
      timestamp: tsToIso(event.ts),
      // event_id is Slack's redelivery-stable identifier — the idempotency key.
      message_id: `slack:event:${raw.event_id}`,
    };

    const file = event.files?.[0];
    if (event.subtype === 'file_share' && file?.url_private) {
      return parseInbound({
        ...base,
        type: 'file',
        payload: {
          url: file.url_private,
          ...(file.name ? { filename: file.name } : {}),
          ...(file.mimetype ? { mime_type: file.mimetype } : {}),
          ...(file.size !== undefined ? { size_bytes: file.size } : {}),
        },
      });
    }
    if (event.text) {
      return parseInbound({ ...base, type: 'text', payload: { text: event.text } });
    }
    throw new Error('Unsupported Slack message: no recognized content');
  }

  toPlatform(outbound: NormalizedOutbound): SlackSend {
    if (outbound.channel !== 'slack') {
      throw new Error(`Not a Slack outbound message: ${outbound.channel}/${outbound.sender_id}`);
    }
    const channel = outbound.sender_id.split(':')[1];
    if (!channel) {
      throw new Error(`Slack sender_id missing channel segment: ${outbound.sender_id}`);
    }

    if (outbound.type === 'button') {
      return {
        method: 'chat.postMessage',
        channel,
        text: degradeToText(outbound),
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: outbound.payload.text } },
          {
            type: 'actions',
            block_id: 'menu-options',
            elements: outbound.payload.buttons.map((b) => ({
              type: 'button',
              text: { type: 'plain_text', text: b.label },
              action_id: b.id,
              value: b.id,
            })),
          },
        ],
      };
    }
    return { method: 'chat.postMessage', channel, text: degradeToText(outbound) };
  }
}
