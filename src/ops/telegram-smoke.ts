import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TelegramAdapter, type TelegramSend, type TelegramUpdate } from '../adapters/telegram/telegram';
import { FlowRegistry } from '../engine/definition';
import { EchoHandler } from '../handlers/echo';
import { FlowHandler } from '../handlers/flow';
import type { BotHandler } from '../handlers/types';
import { openDatabase } from '../registry/db';
import { InMemoryDedupeStore } from '../router/dedupe';
import { Router, StaticHandlerResolver } from '../router/router';
import { SessionStore } from '../sessions/store';

/**
 * Live Telegram smoke test for M-0.4: long-polls getUpdates (no public URL
 * needed) and answers via the normal adapter → router → adapter path.
 *
 *   TELEGRAM_BOT_TOKEN=123:abc npm run smoke:telegram          # echo bot
 *   TELEGRAM_SMOKE_MODE=flow ... npm run smoke:telegram        # store-info flow bot
 *
 * The token comes from env or .env (never code, never committed).
 */

try {
  process.loadEnvFile();
} catch {
  // no .env file — env vars may still be set directly
}

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error('Set TELEGRAM_BOT_TOKEN (env or .env) to run the smoke test.');
  process.exit(1);
}

const BOT_ID = 'smoke-bot';
const api = (method: string) => `https://api.telegram.org/bot${token}/${method}`;

async function call<T>(method: string, body?: object): Promise<T> {
  const res = await fetch(api(method), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description}`);
  return data.result;
}

function buildHandler(): BotHandler {
  if (process.env.TELEGRAM_SMOKE_MODE === 'flow') {
    const flows = new FlowRegistry();
    // Reuse the store-info fixture flow so the smoke test needs no extra assets.
    const definition = JSON.parse(
      readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/flows/store-info.json'),
        'utf8',
      ),
    );
    flows.publish(BOT_ID, definition);
    return new FlowHandler(flows, new SessionStore(openDatabase(':memory:'), { ttlSeconds: 300 }));
  }
  return new EchoHandler();
}

async function main() {
  const me = await call<{ username: string; id: number }>('getMe');
  console.log(`Connected as @${me.username}. Message it from your phone; Ctrl-C to stop.`);

  const adapter = new TelegramAdapter();
  const router = new Router(
    new StaticHandlerResolver(new Map([[BOT_ID, buildHandler()]])),
    new InMemoryDedupeStore(),
  );

  let offset = 0;
  for (;;) {
    const updates = await call<TelegramUpdate[]>('getUpdates', { offset, timeout: 25 });
    for (const update of updates) {
      offset = update.update_id + 1;
      try {
        const inbound = adapter.toNormalized(update, BOT_ID);
        console.log(`← ${inbound.sender_id} [${inbound.type}]`, JSON.stringify(inbound.payload));
        const outbound = await router.dispatch(inbound);
        if (!outbound) {
          console.log(`  (duplicate ${inbound.message_id} — skipped)`);
          continue;
        }
        const { method, ...payload } = adapter.toPlatform(outbound) as TelegramSend & { method: string };
        await call(method, payload);
        console.log(`→ [${outbound.type}] replied via ${method}`);
      } catch (err) {
        console.error(`  skipping update ${update.update_id}:`, (err as Error).message);
      }
    }
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
