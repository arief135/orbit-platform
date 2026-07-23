import {
  parseInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../contracts/messages';
import type { AdapterCapabilities, ChannelAdapter } from '../adapter';

/**
 * Web widget / sandbox channel adapter. The client speaks JSON, so outbound
 * messages pass through in contract shape and every capability is native.
 */

export interface WebInbound {
  user: string;
  id: string;
  timestamp?: string;
  text?: string;
  button_id?: string;
}

export interface WebSend {
  type: NormalizedOutbound['type'];
  payload: NormalizedOutbound['payload'];
  render_hints: NormalizedOutbound['render_hints'];
}

export class WebAdapter implements ChannelAdapter<WebInbound, WebSend> {
  readonly channel = 'web' as const;
  readonly capabilities: AdapterCapabilities = {
    text: true,
    image: true,
    button: true,
    location: true,
    file: true,
  };

  toNormalized(raw: WebInbound, botId: string): NormalizedInbound {
    const base = {
      bot_id: botId,
      channel: this.channel,
      sender_id: `web:${raw.user}`,
      timestamp: raw.timestamp ?? new Date().toISOString(),
      message_id: `web:${raw.id}`,
    };
    if (raw.button_id) {
      return parseInbound({ ...base, type: 'button', payload: { button_id: raw.button_id } });
    }
    if (raw.text) {
      return parseInbound({ ...base, type: 'text', payload: { text: raw.text } });
    }
    throw new Error('Unsupported web message: needs text or button_id');
  }

  toPlatform(outbound: NormalizedOutbound): WebSend {
    if (outbound.channel !== 'web') {
      throw new Error(`Not a web outbound message: ${outbound.channel}/${outbound.sender_id}`);
    }
    return { type: outbound.type, payload: outbound.payload, render_hints: outbound.render_hints };
  }
}
