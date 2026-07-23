import {
  parseInbound,
  type NormalizedInbound,
  type NormalizedOutbound,
} from '../../contracts/messages';
import type { AdapterCapabilities, ChannelAdapter } from '../adapter';

/**
 * Telegram channel adapter. Depends only on /contracts (CLAUDE.md §6).
 *
 * Media note: Telegram exposes files as `file_id`s, not URLs. The adapter
 * normalizes them as opaque `telegram:file:<file_id>` references; resolving to
 * a downloadable URL requires a getFile API call outside the adapter boundary.
 */

interface TelegramUser {
  id: number;
}

interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: { id: number };
  date: number;
  text?: string;
  caption?: string;
  photo?: Array<{ file_id: string; file_size?: number; width: number; height: number }>;
  location?: { latitude: number; longitude: number };
  document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: {
    id: string;
    from: TelegramUser;
    message?: TelegramMessage;
    data?: string;
  };
}

/** A payload for the Telegram Bot API: POST /bot<token>/<method>. */
export interface TelegramSend {
  method: 'sendMessage' | 'sendPhoto' | 'sendLocation' | 'sendDocument';
  chat_id: number;
  [key: string]: unknown;
}

const fileRef = (fileId: string) => `telegram:file:${fileId}`;

export class TelegramAdapter implements ChannelAdapter<TelegramUpdate, TelegramSend> {
  readonly channel = 'telegram' as const;
  readonly capabilities: AdapterCapabilities = {
    text: true,
    image: true,
    button: true,
    location: true,
    file: true,
  };

  toNormalized(update: TelegramUpdate, botId: string): NormalizedInbound {
    return toNormalized(update, botId);
  }

  toPlatform(outbound: NormalizedOutbound): TelegramSend {
    return toPlatform(outbound);
  }
}

export function toNormalized(update: TelegramUpdate, botId: string): NormalizedInbound {
  const common = (from: TelegramUser, dateSeconds: number) => ({
    bot_id: botId,
    channel: 'telegram' as const,
    sender_id: `telegram:${from.id}`,
    timestamp: new Date(dateSeconds * 1000).toISOString(),
    // update_id is Telegram's redelivery-stable identifier — the idempotency key.
    message_id: `telegram:update:${update.update_id}`,
  });

  if (update.callback_query) {
    const cq = update.callback_query;
    if (!cq.data) throw new Error('Unsupported Telegram callback_query: missing data');
    return parseInbound({
      ...common(cq.from, cq.message?.date ?? Math.floor(Date.now() / 1000)),
      type: 'button',
      payload: { button_id: cq.data },
    });
  }

  const msg = update.message;
  if (!msg?.from) throw new Error('Unsupported Telegram update: no message.from');
  const base = common(msg.from, msg.date);

  if (msg.text !== undefined) {
    return parseInbound({ ...base, type: 'text', payload: { text: msg.text } });
  }
  if (msg.photo?.length) {
    const largest = msg.photo.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
    return parseInbound({
      ...base,
      type: 'image',
      payload: { url: fileRef(largest.file_id), ...(msg.caption ? { caption: msg.caption } : {}) },
    });
  }
  if (msg.location) {
    return parseInbound({
      ...base,
      type: 'location',
      payload: { latitude: msg.location.latitude, longitude: msg.location.longitude },
    });
  }
  if (msg.document) {
    return parseInbound({
      ...base,
      type: 'file',
      payload: {
        url: fileRef(msg.document.file_id),
        ...(msg.document.file_name ? { filename: msg.document.file_name } : {}),
        ...(msg.document.mime_type ? { mime_type: msg.document.mime_type } : {}),
        ...(msg.document.file_size !== undefined ? { size_bytes: msg.document.file_size } : {}),
      },
    });
  }
  throw new Error('Unsupported Telegram update: no recognized message content');
}

export function toPlatform(outbound: NormalizedOutbound): TelegramSend {
  const raw = outbound.sender_id.slice('telegram:'.length);
  const chat_id = Number(raw);
  if (outbound.channel !== 'telegram' || !Number.isFinite(chat_id)) {
    throw new Error(`Not a Telegram outbound message: ${outbound.channel}/${outbound.sender_id}`);
  }

  switch (outbound.type) {
    case 'text':
      return { method: 'sendMessage', chat_id, text: outbound.payload.text };
    case 'button':
      return {
        method: 'sendMessage',
        chat_id,
        text: outbound.payload.text,
        reply_markup: {
          inline_keyboard: outbound.payload.buttons.map((b) => [
            { text: b.label, callback_data: b.id },
          ]),
        },
      };
    case 'image':
      return {
        method: 'sendPhoto',
        chat_id,
        photo: outbound.payload.url,
        ...(outbound.payload.caption ? { caption: outbound.payload.caption } : {}),
      };
    case 'location':
      return {
        method: 'sendLocation',
        chat_id,
        latitude: outbound.payload.latitude,
        longitude: outbound.payload.longitude,
      };
    case 'file':
      return {
        method: 'sendDocument',
        chat_id,
        document: outbound.payload.url,
        ...(outbound.payload.filename ? { file_name: outbound.payload.filename } : {}),
      };
  }
}
