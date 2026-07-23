import {
  parseOutbound,
  serializeInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../contracts/messages';
import { z } from 'zod';
import { signPayload } from '../contracts/signature';
import type { BotHandler } from './types';

export const WebhookConfigSchema = z.object({
  url: z.string().min(1),
  secret: z.string().min(1),
  timeout_ms: z.number().int().positive().optional(),
  /** Text sent to the user when the webhook fails. */
  fallback_text: z.string().min(1).optional(),
});
export type WebhookConfig = z.infer<typeof WebhookConfigSchema>;

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_FALLBACK = 'Sorry, I could not process that right now. Please try again shortly.';

/**
 * Webhook bot type (R-26): forwards the normalized message to a
 * developer-provided URL and relays the reply. Requests are signed (R-27).
 * Fails closed: timeout, HTTP error, or a malformed reply produce a fallback
 * text message — never an exception into the router.
 */
export class WebhookHandler implements BotHandler {
  constructor(private config: WebhookConfig) {}

  async handle(inbound: NormalizedInbound): Promise<NormalizedOutbound> {
    const body = serializeInbound(inbound);
    const timestamp = new Date().toISOString();

    try {
      const res = await fetch(this.config.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-orbit-timestamp': timestamp,
          'x-orbit-signature': signPayload(body, this.config.secret, timestamp),
        },
        body,
        signal: AbortSignal.timeout(this.config.timeout_ms ?? DEFAULT_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`webhook returned ${res.status}`);
      return parseOutbound(await res.json());
    } catch {
      return parseOutbound({
        bot_id: inbound.bot_id,
        channel: inbound.channel,
        sender_id: inbound.sender_id,
        type: 'text',
        payload: { text: this.config.fallback_text ?? DEFAULT_FALLBACK },
        timestamp: new Date().toISOString(),
        message_id: `webhook-fallback:${inbound.message_id}`,
      });
    }
  }
}
