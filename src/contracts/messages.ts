import { z } from 'zod';

/**
 * The message contract (CLAUDE.md §3). Any change here is a breaking change:
 * bump CONTRACT_VERSION and update every adapter.
 */
export const CONTRACT_VERSION = '1.0.0';

export const ChannelSchema = z.enum(['telegram', 'whatsapp', 'slack', 'web']);
export type Channel = z.infer<typeof ChannelSchema>;

export const MessageTypeSchema = z.enum(['text', 'image', 'button', 'location', 'file']);
export type MessageType = z.infer<typeof MessageTypeSchema>;

const TextPayload = z.object({ text: z.string().min(1) }).strict();

const ImagePayload = z
  .object({ url: z.string().min(1), caption: z.string().optional() })
  .strict();

const LocationPayload = z
  .object({
    latitude: z.number().gte(-90).lte(90),
    longitude: z.number().gte(-180).lte(180),
    label: z.string().optional(),
  })
  .strict();

const FilePayload = z
  .object({
    url: z.string().min(1),
    filename: z.string().optional(),
    mime_type: z.string().optional(),
    size_bytes: z.number().int().nonnegative().optional(),
  })
  .strict();

// Inbound `button` is a button press; outbound `button` is a button prompt.
const ButtonPressPayload = z
  .object({ button_id: z.string().min(1), label: z.string().optional() })
  .strict();

export const ButtonOptionSchema = z
  .object({ id: z.string().min(1), label: z.string().min(1) })
  .strict();
export type ButtonOption = z.infer<typeof ButtonOptionSchema>;

const ButtonPromptPayload = z
  .object({ text: z.string().min(1), buttons: z.array(ButtonOptionSchema).min(1) })
  .strict();

const senderMatchesChannel = (msg: { channel: string; sender_id: string }) =>
  msg.sender_id.startsWith(`${msg.channel}:`) && msg.sender_id.length > msg.channel.length + 1;

const baseFields = {
  bot_id: z.string().min(1),
  channel: ChannelSchema,
  sender_id: z.string().min(1),
  timestamp: z.iso.datetime(),
  message_id: z.string().min(1),
};

const inboundVariant = <T extends MessageType, P extends z.ZodTypeAny>(type: T, payload: P) =>
  z.object({ ...baseFields, type: z.literal(type), payload }).strict();

export const NormalizedInboundSchema = z
  .discriminatedUnion('type', [
    inboundVariant('text', TextPayload),
    inboundVariant('image', ImagePayload),
    inboundVariant('button', ButtonPressPayload),
    inboundVariant('location', LocationPayload),
    inboundVariant('file', FilePayload),
  ])
  .refine(senderMatchesChannel, {
    message: 'sender_id must be namespaced by its channel, e.g. "telegram:12345"',
    path: ['sender_id'],
  });
export type NormalizedInbound = z.infer<typeof NormalizedInboundSchema>;

export const RenderHintsSchema = z.record(z.string(), z.unknown());
export type RenderHints = z.infer<typeof RenderHintsSchema>;

const outboundVariant = <T extends MessageType, P extends z.ZodTypeAny>(type: T, payload: P) =>
  z
    .object({ ...baseFields, type: z.literal(type), payload, render_hints: RenderHintsSchema.default({}) })
    .strict();

export const NormalizedOutboundSchema = z
  .discriminatedUnion('type', [
    outboundVariant('text', TextPayload),
    outboundVariant('image', ImagePayload),
    outboundVariant('button', ButtonPromptPayload),
    outboundVariant('location', LocationPayload),
    outboundVariant('file', FilePayload),
  ])
  .refine(senderMatchesChannel, {
    message: 'sender_id must be namespaced by its channel, e.g. "telegram:12345"',
    path: ['sender_id'],
  });
export type NormalizedOutbound = z.infer<typeof NormalizedOutboundSchema>;

export function parseInbound(data: unknown): NormalizedInbound {
  return NormalizedInboundSchema.parse(data);
}

export function parseOutbound(data: unknown): NormalizedOutbound {
  return NormalizedOutboundSchema.parse(data);
}

export function serializeInbound(msg: NormalizedInbound): string {
  return JSON.stringify(NormalizedInboundSchema.parse(msg));
}

export function serializeOutbound(msg: NormalizedOutbound): string {
  return JSON.stringify(NormalizedOutboundSchema.parse(msg));
}

export function deserializeInbound(json: string): NormalizedInbound {
  return parseInbound(JSON.parse(json));
}

export function deserializeOutbound(json: string): NormalizedOutbound {
  return parseOutbound(JSON.parse(json));
}
