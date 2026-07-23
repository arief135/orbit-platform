/**
 * The worked example from docs/guide-adapters.md: a WhatsApp Cloud API
 * adapter. It is a real, working adapter — the conformance suite runs against
 * it in tests/conformance/whatsapp-example.conformance.test.ts (R-52).
 */
import {
  parseInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../src/contracts/messages';
import {
  degradeToText,
  type AdapterCapabilities,
  type ChannelAdapter,
} from '../../src/adapters/adapter';

interface WhatsAppMessage {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  interactive?: {
    type: string;
    button_reply?: { id: string; title: string };
  };
}

/** The webhook envelope Meta POSTs to your endpoint. */
export interface WhatsAppWebhook {
  object: string;
  entry: Array<{
    changes: Array<{ value: { messages?: WhatsAppMessage[] }; field: string }>;
  }>;
}

/** A payload for POST /<phone_number_id>/messages on the Graph API. */
export interface WhatsAppSend {
  messaging_product: 'whatsapp';
  to: string;
  type: string;
  [key: string]: unknown;
}

export class WhatsAppAdapter implements ChannelAdapter<WhatsAppWebhook, WhatsAppSend> {
  readonly channel = 'whatsapp' as const;
  readonly capabilities: AdapterCapabilities = {
    text: true,
    button: true,
    image: false,
    location: false,
    file: false,
  };

  toNormalized(raw: WhatsAppWebhook, botId: string): NormalizedInbound {
    const message = raw.entry[0]?.changes[0]?.value.messages?.[0];
    if (!message) throw new Error('Unsupported WhatsApp webhook: no message');

    const base = {
      bot_id: botId,
      channel: this.channel,
      sender_id: `whatsapp:${message.from}`,
      timestamp: new Date(Number(message.timestamp) * 1000).toISOString(),
      // wamid is stable across webhook redeliveries — the idempotency key.
      message_id: `whatsapp:${message.id}`,
    };

    const buttonReply = message.interactive?.button_reply;
    if (message.type === 'interactive' && buttonReply) {
      return parseInbound({
        ...base,
        type: 'button',
        payload: { button_id: buttonReply.id, label: buttonReply.title },
      });
    }
    if (message.type === 'text' && message.text) {
      return parseInbound({ ...base, type: 'text', payload: { text: message.text.body } });
    }
    throw new Error(`Unsupported WhatsApp message type: ${message.type}`);
  }

  toPlatform(outbound: NormalizedOutbound): WhatsAppSend {
    if (outbound.channel !== 'whatsapp') {
      throw new Error(`Not a WhatsApp outbound message: ${outbound.channel}/${outbound.sender_id}`);
    }
    const to = outbound.sender_id.slice('whatsapp:'.length);

    if (outbound.type === 'button') {
      return {
        messaging_product: 'whatsapp',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: outbound.payload.text },
          action: {
            buttons: outbound.payload.buttons.map((b) => ({
              type: 'reply',
              reply: { id: b.id, title: b.label },
            })),
          },
        },
      };
    }
    // Everything else (including unsupported types) ships as text — R-12.
    return { messaging_product: 'whatsapp', to, type: 'text', text: { body: degradeToText(outbound) } };
  }
}
