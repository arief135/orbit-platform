import type { IntegrationClient } from '../integrations/client';
import type { FlowDefinition, FlowNode } from './definition';

export interface FlowStepInput {
  /** Free text the user typed, if any. */
  text?: string;
  /** Button id the user pressed, if any. */
  button_id?: string;
}

export interface FlowState {
  node: string;
  /** Data saved by integration nodes, available to `{{...}}` templating. */
  data?: Record<string, unknown>;
}

export interface FlowStepResult {
  /** Texts to send, in order. */
  messages: string[];
  /** Options to offer when the step ends on a prompt. */
  options?: Array<{ id: string; label: string }>;
  /** Session state to persist, or null when the flow ended (session cleared). */
  state: FlowState | null;
  /** Set when the flow reached a handoff node: escalate to a human (R-30). */
  handoff?: boolean;
  /** Set when the user's input matched no option and the prompt repeated (R-34). */
  unmatched?: boolean;
}

export interface EngineDeps {
  integrations?: IntegrationClient;
}

const getNode = (flow: FlowDefinition, id: string): FlowNode => {
  const node = flow.nodes[id];
  if (!node) throw new Error(`Flow ${flow.flow_id}: node "${id}" does not exist`);
  return node;
};

const lookup = (data: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => {
    if (value !== null && typeof value === 'object' && key in value) {
      return (value as Record<string, unknown>)[key];
    }
    return undefined;
  }, data);

/** Interpolates `{{path.to.field}}` from integration data into flow text. */
const template = (text: string, data: Record<string, unknown>): string =>
  text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
    const value = lookup(data, path);
    return value === undefined ? '' : String(value);
  });

/** Follows message/integration nodes until a prompt or end node. */
async function advance(
  flow: FlowDefinition,
  nodeId: string,
  messages: string[],
  data: Record<string, unknown>,
  deps: EngineDeps,
): Promise<FlowStepResult> {
  const node = getNode(flow, nodeId);
  switch (node.type) {
    case 'message':
      messages.push(template(node.text, data));
      return advance(flow, node.next, messages, data, deps);
    case 'prompt':
      messages.push(template(node.text, data));
      return {
        messages,
        options: node.options.map(({ id, label }) => ({ id, label })),
        state: { node: nodeId, data },
      };
    case 'end':
      if (node.text) messages.push(template(node.text, data));
      return { messages, state: null };
    case 'handoff':
      if (node.text) messages.push(template(node.text, data));
      return { messages, state: null, handoff: true };
    case 'integration': {
      if (!deps.integrations) {
        return advance(flow, node.on_failure, messages, data, deps);
      }
      let result: unknown;
      try {
        result = await deps.integrations.call({
          url: node.url,
          method: node.method,
          timeout_ms: node.timeout_ms,
        });
      } catch {
        // Timeout, HTTP error, malformed response: fallback branch (R-29).
        return advance(flow, node.on_failure, messages, data, deps);
      }
      if (node.save_as) data = { ...data, [node.save_as]: result };
      let target = node.on_success;
      if (node.branch) {
        const value = lookup({ result } as Record<string, unknown>, `result.${node.branch.field}`);
        target = node.branch.cases[String(value)] ?? node.branch.default;
      }
      return advance(flow, target, messages, data, deps);
    }
  }
}

/**
 * Executes one turn of the flow graph (R-23). With no session, the flow starts
 * from the top regardless of input. At a prompt, the input selects an option by
 * button id or case-insensitive text match; unmatched input re-prompts.
 */
export async function step(
  flow: FlowDefinition,
  state: FlowState | undefined,
  input: FlowStepInput,
  deps: EngineDeps = {},
): Promise<FlowStepResult> {
  if (!state) return advance(flow, flow.start, [], {}, deps);
  const data = state.data ?? {};

  const node = getNode(flow, state.node);
  if (node.type !== 'prompt') return advance(flow, state.node, [], data, deps);

  const text = input.text?.trim().toLowerCase();
  const selected = node.options.find(
    (opt) => opt.id === input.button_id || (text !== undefined && opt.match.some((m) => m.toLowerCase() === text)),
  );

  if (!selected) {
    return {
      messages: [template(node.invalid_message ?? node.text, data)],
      options: node.options.map(({ id, label }) => ({ id, label })),
      state,
      unmatched: true,
    };
  }
  return advance(flow, selected.next, [], data, deps);
}
