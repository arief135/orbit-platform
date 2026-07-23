import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { chromium, type Browser, type Page } from 'playwright';
import { RecordingDispatcher } from '../../src/ops/dispatch';
import { HandoffService } from '../../src/ops/handoff';
import { DbFlowTelemetry, TrafficLog } from '../../src/ops/analytics';
import { SandboxService } from '../../src/ops/sandbox';
import { buildApp } from '../../src/registry/api';
import { BotRepository } from '../../src/registry/bots';
import { openDatabase } from '../../src/registry/db';
import { InMemoryDedupeStore } from '../../src/router/dedupe';
import { DbHandlerResolver } from '../../src/router/resolve';
import { Router } from '../../src/router/router';
import { SessionStore } from '../../src/sessions/store';

export const ADMIN_KEY = 'ui-admin-key-1234567890';
const ROOT = join(__dirname, '../..');

export interface DashboardHarness {
  app: FastifyInstance;
  url: string;
  browser: Browser;
  page: Page;
  db: ReturnType<typeof openDatabase>;
  dispatcher: RecordingDispatcher;
  close(): Promise<void>;
}

export const fixtureFlow = (name: string) =>
  JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/flows', name), 'utf8'));

/** Compiles the dashboard, serves it with the full backend wired, opens a page. */
export async function startDashboard(): Promise<DashboardHarness> {
  execSync('npx tsc -p tsconfig.web.json', { cwd: ROOT });

  const db = openDatabase(':memory:');
  const sessions = new SessionStore(db, { ttlSeconds: 300 });
  const dispatcher = new RecordingDispatcher();
  const handoffs = new HandoffService(db, dispatcher, (key) => sessions.delete(key));
  const router = new Router(new DbHandlerResolver(new BotRepository(db), sessions, {
    onEscalate: (key) => handoffs.open(key),
    telemetry: new DbFlowTelemetry(db),
  }), new InMemoryDedupeStore(), {
    interceptor: handoffs,
    traffic: new TrafficLog(db),
  });

  const app = buildApp({
    db,
    apiKeys: [ADMIN_KEY],
    credentialSecret: 'ui-secret',
    handoffs,
    sandbox: new SandboxService(router),
    dashboardDir: join(ROOT, 'web'),
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });

  const browser = await chromium.launch();
  const page = await browser.newPage();
  return {
    app,
    url,
    browser,
    page,
    db,
    dispatcher,
    close: async () => {
      await browser.close();
      await app.close();
    },
  };
}

/** Types into a sap.m.Input (the inner input element carries the value). */
export async function fill(page: Page, controlId: string, value: string): Promise<void> {
  await page.fill(`#${controlId}-inner`, value);
}

export async function signIn(page: Page, url: string, key: string): Promise<void> {
  await page.goto(url);
  await page.waitForSelector('#apiKeyInput-inner', { timeout: 60_000 });
  await fill(page, 'apiKeyInput', key);
  await page.click('#signInBtn');
}

/** Direct API access for seeding from tests, bypassing the UI. */
export async function api(
  url: string,
  method: string,
  path: string,
  body?: unknown,
  key = ADMIN_KEY,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return res.status === 204 ? null : res.json();
}
