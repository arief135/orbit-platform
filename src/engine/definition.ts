import { z } from 'zod';

/**
 * Declarative flow definition (R-24). A flow is a directed graph of nodes:
 *   - prompt: sends text (+ options) and waits for the user's reply
 *   - message: sends text and advances immediately
 *   - end: terminates the conversation and clears the session
 * Changing a bot's behavior means swapping this JSON — no code change.
 */

const OptionSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    /** Inputs that select this option (matched case-insensitively), besides the button id. */
    match: z.array(z.string().min(1)).default([]),
    next: z.string().min(1),
  })
  .strict();
export type FlowOption = z.infer<typeof OptionSchema>;

const PromptNodeSchema = z
  .object({
    type: z.literal('prompt'),
    text: z.string().min(1),
    options: z.array(OptionSchema).min(1),
    invalid_message: z.string().min(1).optional(),
  })
  .strict();

const MessageNodeSchema = z
  .object({ type: z.literal('message'), text: z.string().min(1), next: z.string().min(1) })
  .strict();

const EndNodeSchema = z
  .object({ type: z.literal('end'), text: z.string().min(1).optional() })
  .strict();

const NodeSchema = z.discriminatedUnion('type', [PromptNodeSchema, MessageNodeSchema, EndNodeSchema]);
export type FlowNode = z.infer<typeof NodeSchema>;

export const FlowDefinitionSchema = z
  .object({
    flow_id: z.string().min(1),
    version: z.number().int().positive(),
    start: z.string().min(1),
    nodes: z.record(z.string().min(1), NodeSchema),
  })
  .strict();
export type FlowDefinition = z.infer<typeof FlowDefinitionSchema>;

export class FlowValidationError extends Error {
  constructor(public issues: string[]) {
    super(`Invalid flow definition: ${issues.join('; ')}`);
    this.name = 'FlowValidationError';
  }
}

/** Structural + referential validation. Throws FlowValidationError with specific issues (R-25). */
export function validateFlow(data: unknown): FlowDefinition {
  const parsed = FlowDefinitionSchema.safeParse(data);
  if (!parsed.success) {
    throw new FlowValidationError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }

  const flow = parsed.data;
  const issues: string[] = [];
  const nodeIds = new Set(Object.keys(flow.nodes));

  if (!nodeIds.has(flow.start)) {
    issues.push(`start: node "${flow.start}" does not exist`);
  }

  for (const [id, node] of Object.entries(flow.nodes)) {
    if (node.type === 'message' && !nodeIds.has(node.next)) {
      issues.push(`nodes.${id}.next: node "${node.next}" does not exist`);
    }
    if (node.type === 'prompt') {
      const seen = new Set<string>();
      for (const opt of node.options) {
        if (seen.has(opt.id)) issues.push(`nodes.${id}: duplicate option id "${opt.id}"`);
        seen.add(opt.id);
        if (!nodeIds.has(opt.next)) {
          issues.push(`nodes.${id}.options.${opt.id}.next: node "${opt.next}" does not exist`);
        }
      }
    }
  }

  if (issues.length > 0) throw new FlowValidationError(issues);
  return flow;
}

/** Published flows per bot. An invalid definition throws and is never stored (R-25). */
export class FlowRegistry {
  private flows = new Map<string, FlowDefinition>();

  publish(botId: string, definition: unknown): FlowDefinition {
    const flow = validateFlow(definition);
    this.flows.set(botId, flow);
    return flow;
  }

  get(botId: string): FlowDefinition | undefined {
    return this.flows.get(botId);
  }
}
