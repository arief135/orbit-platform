import { validateFlow } from '../engine/definition';
import { FlowHandler, type FlowHandlerOptions } from '../handlers/flow';
import type { BotHandler } from '../handlers/types';
import { WebhookConfigSchema, WebhookHandler } from '../handlers/webhook';
import type { BotRepository } from '../registry/bots';
import type { SessionStore } from '../sessions/store';
import type { HandlerResolver } from './router';

/**
 * Resolves handlers from the bot registry using the *published* configuration
 * only — draft edits never affect live conversations (R-37). A bot with no
 * published version resolves to nothing and cannot serve traffic.
 */
export class DbHandlerResolver implements HandlerResolver {
  constructor(
    private bots: BotRepository,
    private sessions: SessionStore,
    private flowOpts: FlowHandlerOptions = {},
  ) {}

  resolve(botId: string): BotHandler | undefined {
    const bot = this.bots.get(botId);
    const config = this.bots.publishedConfig(botId);
    if (!bot || !config) return undefined;

    if (bot.type === 'flow') {
      const flow = validateFlow(config['flow']);
      return new FlowHandler({ get: () => flow }, this.sessions, this.flowOpts);
    }
    return new WebhookHandler(WebhookConfigSchema.parse(config['webhook']));
  }
}
