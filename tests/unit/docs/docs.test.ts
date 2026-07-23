import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateFlow } from '../../../src/engine/definition';
import { RecordingDispatcher } from '../../../src/ops/dispatch';
import { HandoffService } from '../../../src/ops/handoff';
import { SandboxService } from '../../../src/ops/sandbox';
import { Metrics } from '../../../src/ops/telemetry';
import { buildApp } from '../../../src/registry/api';
import { openDatabase } from '../../../src/registry/db';
import { InMemoryDedupeStore } from '../../../src/router/dedupe';
import { Router, StaticHandlerResolver } from '../../../src/router/router';

const ROOT = join(__dirname, '../../..');
const doc = (name: string) => readFileSync(join(ROOT, 'docs', name), 'utf8');

describe('API reference covers every registered route (R-51)', () => {
  it('registered routes and documented routes match exactly', async () => {
    const db = openDatabase(':memory:');
    const registered = new Set<string>();
    const app = buildApp({
      db,
      apiKeys: ['docs-key'],
      credentialSecret: 's',
      handoffs: new HandoffService(db, new RecordingDispatcher(), () => {}),
      sandbox: new SandboxService(
        new Router(new StaticHandlerResolver(new Map()), new InMemoryDedupeStore()),
      ),
      metrics: new Metrics(),
      routeCollector: (method, path) => registered.add(`${method} ${path}`),
    });
    await app.ready();
    await app.close();

    const documented = new Set(
      [...doc('api-reference.md').matchAll(/`(GET|POST|PUT|PATCH|DELETE) (\/api\/[^`]+)`/g)].map(
        (m) => `${m[1]} ${m[2]}`,
      ),
    );

    expect(registered.size).toBeGreaterThanOrEqual(20);
    expect([...registered].filter((r) => !documented.has(r))).toEqual([]);
    expect([...documented].filter((r) => !registered.has(r))).toEqual([]);
  });
});

describe('flow guide examples pass the real validator (R-53)', () => {
  it('docs/examples/faq-flow.json is a valid flow using every node type', () => {
    const flow = validateFlow(
      JSON.parse(readFileSync(join(ROOT, 'docs/examples/faq-flow.json'), 'utf8')),
    );
    const types = new Set(Object.values(flow.nodes).map((n) => n.type));
    expect([...types].sort()).toEqual(['end', 'handoff', 'integration', 'message', 'prompt']);
  });

  it('the guide documents the validator errors it promises', () => {
    const guide = doc('guide-flows.md');
    for (const promised of ['does not exist', 'duplicate option id']) {
      expect(guide).toContain(promised);
    }
  });
});

describe('adapter guide (R-52)', () => {
  it('points at a worked example that really exists and is conformance-tested', () => {
    const guide = doc('guide-adapters.md');
    expect(guide).toContain('docs/examples/whatsapp-adapter.ts');
    expect(guide).toContain('runConformanceSuite');
    // The example itself is executed by tests/conformance/whatsapp-example.conformance.test.ts.
    expect(() => readFileSync(join(ROOT, 'docs/examples/whatsapp-adapter.ts'))).not.toThrow();
  });
});
