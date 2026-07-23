import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ADAPTERS_DIR = join(__dirname, '../../../src/adapters');
const FORBIDDEN = ['engine', 'registry', 'sessions', 'router', 'handlers', 'integrations', 'ops'];

const tsFilesUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return tsFilesUnder(path);
    return entry.endsWith('.ts') ? [path] : [];
  });

describe('adapters depend on the message contract only (R-11)', () => {
  it('no adapter file imports from engine, registry, sessions, router, handlers, integrations, or ops', () => {
    const files = tsFilesUnder(ADAPTERS_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const spec = match[1]!;
        if (FORBIDDEN.some((dir) => spec.includes(`/${dir}/`) || spec.endsWith(`/${dir}`))) {
          violations.push(`${file} imports ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
