import type { FlowDefinition, FlowNode } from './definition';

export interface FlowStepInput {
  /** Free text the user typed, if any. */
  text?: string;
  /** Button id the user pressed, if any. */
  button_id?: string;
}

export interface FlowStepResult {
  /** Texts to send, in order. */
  messages: string[];
  /** Options to offer when the step ends on a prompt. */
  options?: Array<{ id: string; label: string }>;
  /** Session state to persist, or null when the flow ended (session cleared). */
  state: { node: string } | null;
}

const getNode = (flow: FlowDefinition, id: string): FlowNode => {
  const node = flow.nodes[id];
  if (!node) throw new Error(`Flow ${flow.flow_id}: node "${id}" does not exist`);
  return node;
};

/** Follows message nodes until a prompt or end node, collecting texts. */
function advance(flow: FlowDefinition, nodeId: string, messages: string[]): FlowStepResult {
  const node = getNode(flow, nodeId);
  switch (node.type) {
    case 'message':
      messages.push(node.text);
      return advance(flow, node.next, messages);
    case 'prompt':
      messages.push(node.text);
      return { messages, options: node.options.map(({ id, label }) => ({ id, label })), state: { node: nodeId } };
    case 'end':
      if (node.text) messages.push(node.text);
      return { messages, state: null };
  }
}

/**
 * Executes one turn of the flow graph (R-23). With no session, the flow starts
 * from the top regardless of input. At a prompt, the input selects an option by
 * button id or case-insensitive text match; unmatched input re-prompts.
 */
export function step(
  flow: FlowDefinition,
  state: { node: string } | undefined,
  input: FlowStepInput,
): FlowStepResult {
  if (!state) return advance(flow, flow.start, []);

  const node = getNode(flow, state.node);
  if (node.type !== 'prompt') return advance(flow, state.node, []);

  const text = input.text?.trim().toLowerCase();
  const selected = node.options.find(
    (opt) => opt.id === input.button_id || (text !== undefined && opt.match.some((m) => m.toLowerCase() === text)),
  );

  if (!selected) {
    return {
      messages: [node.invalid_message ?? node.text],
      options: node.options.map(({ id, label }) => ({ id, label })),
      state,
    };
  }
  return advance(flow, selected.next, []);
}
