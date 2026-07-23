import { z } from 'zod';

/**
 * Declarative flow definition (R-24). A flow is a directed graph of nodes:
 *   - prompt: sends text (+ options) and waits for the user's reply
 *   - message: sends text and advances immediately
 *   - integration: calls an external API and branches on the result (R-28)
 *   - end: terminates the conversation and clears the session
 * Changing a bot's behavior means swapping this JSON — no code change.
 * `{{path.to.field}}` in any text interpolates data saved by integration nodes.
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

const IntegrationNodeSchema = z
  .object({
    type: z.literal('integration'),
    url: z.string().min(1),
    method: z.enum(['GET', 'POST']).default('GET'),
    timeout_ms: z.number().int().positive().optional(),
    /** Session-state key the response is stored under, for later templating. */
    save_as: z.string().min(1).optional(),
    /** Branch on a response field; unlisted values follow `default`. */
    branch: z
      .object({
        field: z.string().min(1),
        cases: z.record(z.string(), z.string().min(1)),
        default: z.string().min(1),
      })
      .strict()
      .optional(),
    on_success: z.string().min(1),
    /** Fallback branch for timeout / error / malformed response (R-29). */
    on_failure: z.string().min(1),
  })
  .strict();

/** Escalates the conversation to a human agent (R-30); terminal for the bot. */
const HandoffNodeSchema = z
  .object({ type: z.literal('handoff'), text: z.string().min(1).optional() })
  .strict();

const NodeSchema = z.discriminatedUnion('type', [
  PromptNodeSchema,
  MessageNodeSchema,
  EndNodeSchema,
  IntegrationNodeSchema,
  HandoffNodeSchema,
]);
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
    if (node.type === 'integration') {
      const targets: Array<[string, string]> = [
        ['on_success', node.on_success],
        ['on_failure', node.on_failure],
        ...(node.branch
          ? [
              ['branch.default', node.branch.default] as [string, string],
              ...Object.entries(node.branch.cases).map(
                ([value, next]) => [`branch.cases.${value}`, next] as [string, string],
              ),
            ]
          : []),
      ];
      for (const [path, target] of targets) {
        if (!nodeIds.has(target)) {
          issues.push(`nodes.${id}.${path}: node "${target}" does not exist`);
        }
      }
    }
  }

  if (issues.length > 0) throw new FlowValidationError(issues);
  return flow;
}

/** Anything that yields the live flow definition for a bot. */
export interface FlowSource {
  get(botId: string): FlowDefinition | undefined;
}

/** Published flows per bot. An invalid definition throws and is never stored (R-25). */
export class FlowRegistry implements FlowSource {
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
