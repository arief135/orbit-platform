import { randomUUID } from 'node:crypto';
import { WebAdapter, type WebSend } from '../adapters/web/web';
import type { Router } from '../router/router';

export interface SandboxMessage {
  sender: string;
  text?: string;
  button_id?: string;
}

/**
 * In-app conversation simulator (R-35): drives the *real* router, handlers,
 * and sessions through the web adapter — no real channel involved.
 */
export class SandboxService {
  private adapter = new WebAdapter();

  constructor(private router: Router) {}

  async send(botId: string, message: SandboxMessage): Promise<WebSend | null> {
    const inbound = this.adapter.toNormalized(
      {
        user: `sandbox-${message.sender}`,
        id: randomUUID(),
        text: message.text,
        button_id: message.button_id,
      },
      botId,
    );
    const outbound = await this.router.dispatch(inbound);
    return outbound && this.adapter.toPlatform(outbound);
  }
}
