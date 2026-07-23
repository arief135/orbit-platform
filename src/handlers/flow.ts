import { parseOutbound, type NormalizedInbound, type NormalizedOutbound } from '../contracts/messages';
import type { FlowRegistry } from '../engine/definition';
import { step, type FlowState, type FlowStepInput } from '../engine/engine';
import type { IntegrationClient } from '../integrations/client';
import type { SessionKey, SessionStore } from '../sessions/store';
import type { BotHandler } from './types';

/** Observability hooks for flow execution (feeds analytics, R-33/R-34). */
export interface FlowTelemetry {
  nodeEntered(key: SessionKey, node: string): void;
  flowEnded(key: SessionKey): void;
  unmatched(key: SessionKey, node: string, input: string): void;
}

export interface FlowHandlerOptions {
  integrations?: IntegrationClient;
  /** Called when the flow reaches a handoff node (R-30). */
  onEscalate?: (key: SessionKey) => void;
  telemetry?: FlowTelemetry;
}

/**
 * Flow bot type: runs the bot's published flow definition against the
 * caller's session. Prompts render as `button` messages; channels without
 * buttons degrade via the adapter layer (R-12), not here.
 */
export class FlowHandler implements BotHandler {
  constructor(
    private flows: FlowRegistry,
    private sessions: SessionStore,
    private opts: FlowHandlerOptions = {},
  ) {}

  async handle(inbound: NormalizedInbound): Promise<NormalizedOutbound> {
    const flow = this.flows.get(inbound.bot_id);
    if (!flow) throw new Error(`No published flow for bot ${inbound.bot_id}`);

    const key = { bot_id: inbound.bot_id, channel: inbound.channel, sender_id: inbound.sender_id };
    const state = this.sessions.get(key) as FlowState | undefined;

    const input: FlowStepInput =
      inbound.type === 'text'
        ? { text: inbound.payload.text }
        : inbound.type === 'button'
          ? { button_id: inbound.payload.button_id }
          : {};

    const result = await step(flow, state, input, { integrations: this.opts.integrations });

    if (result.state) this.sessions.set(key, { ...result.state });
    else this.sessions.delete(key);
    if (result.handoff) this.opts.onEscalate?.(key);

    const telemetry = this.opts.telemetry;
    if (telemetry) {
      if (result.unmatched && state) {
        telemetry.unmatched(key, state.node, input.text ?? input.button_id ?? inbound.type);
      }
      if (result.state) telemetry.nodeEntered(key, result.state.node);
      else telemetry.flowEnded(key);
    }

    const text = result.messages.join('\n\n');
    return parseOutbound({
      bot_id: inbound.bot_id,
      channel: inbound.channel,
      sender_id: inbound.sender_id,
      ...(result.options
        ? { type: 'button', payload: { text, buttons: result.options } }
        : { type: 'text', payload: { text } }),
      timestamp: new Date().toISOString(),
      message_id: `flow:${inbound.message_id}`,
    });
  }
}
