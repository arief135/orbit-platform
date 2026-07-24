import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('ops guide matches the real runtime (R-55)', () => {
  it('documents every env var src/main.ts reads', () => {
    const main = read('src/main.ts');
    const opsGuide = read('docs/ops-guide.md');
    const envVars = [...main.matchAll(/(ORBIT_[A-Z_]+|PORT)/g)].map((m) => m[1]!);
    expect(new Set(envVars).size).toBeGreaterThanOrEqual(4);
    for (const envVar of new Set(envVars)) {
      expect(opsGuide, `env var ${envVar} missing from ops guide`).toContain(`\`${envVar}\``);
    }
  });

  it('documents the smoke runner env vars too', () => {
    const smoke = read('src/ops/telegram-smoke.ts');
    const opsGuide = read('docs/ops-guide.md');
    for (const envVar of [...new Set([...smoke.matchAll(/(TELEGRAM_[A-Z_]+)/g)].map((m) => m[1]!))]) {
      expect(opsGuide, `env var ${envVar} missing from ops guide`).toContain(`\`${envVar}\``);
    }
  });

  it('covers the operational topics the spec requires', () => {
    const opsGuide = read('docs/ops-guide.md');
    for (const topic of ['migrations', 'dead_letters', '/api/metrics', 'trace_id', 'AES-256-GCM']) {
      expect(opsGuide).toContain(topic);
    }
  });
});

describe('user guide matches the shipped dashboard (R-54)', () => {
  it('covers the full create → publish → bind → sandbox path', () => {
    const userGuide = read('docs/user-guide.md');
    for (const step of ['Sign in', 'Add bot', 'Save draft', 'Publish', 'Roll back', 'Bind channel', 'Sandbox', 'Analytics', 'Return to bot']) {
      expect(userGuide, `step "${step}" missing from user guide`).toContain(step);
    }
  });

  it('every UI label the guide names really exists in the dashboard source', () => {
    const userGuide = read('docs/user-guide.md');
    const webSource = [
      'web/webapp/app.ts',
      'web/webapp/pages/bots.ts',
      'web/webapp/pages/detail.ts',
      'web/webapp/pages/sandbox.ts',
      'web/webapp/pages/analytics.ts',
      'web/webapp/pages/inbox.ts',
    ]
      .map(read)
      .join('\n');
    const labels = [...userGuide.matchAll(/\*\*([^*\n`]+)\*\*/g)].map((m) => m[1]!);
    for (const label of ['Sign in', 'Add bot', 'Save draft', 'Publish', 'Roll back', 'Bind channel', 'Send reply', 'Return to bot', 'Management API key']) {
      expect(labels).toContain(label);
      expect(webSource, `UI label "${label}" not found in dashboard source`).toContain(label);
    }
  });
});
