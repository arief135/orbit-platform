import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/registry/db';

describe('persistence layer (R-16)', () => {
  let dir: string;

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('records survive closing and reopening the database', () => {
    dir = mkdtempSync(join(tmpdir(), 'orbit-db-'));
    const path = join(dir, 'orbit.db');

    const db1 = openDatabase(path);
    db1
      .prepare('INSERT INTO bots (id, name, type, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('b1', 'Support Bot', 'flow', '{}', '2026-07-23T10:00:00Z', '2026-07-23T10:00:00Z');
    db1.close();

    const db2 = openDatabase(path);
    const row = db2.prepare('SELECT * FROM bots WHERE id = ?').get('b1') as Record<string, unknown>;
    db2.close();

    expect(row).toMatchObject({ id: 'b1', name: 'Support Bot', type: 'flow' });
  });

  it('migrations are idempotent across reopen', () => {
    dir = mkdtempSync(join(tmpdir(), 'orbit-db-'));
    const path = join(dir, 'orbit.db');
    openDatabase(path).close();
    const db = openDatabase(path);
    const applied = db.prepare('SELECT name FROM schema_migrations').all() as Array<{ name: string }>;
    db.close();
    expect(applied.map((m) => m.name)).toEqual([...new Set(applied.map((m) => m.name))]);
    expect(applied.length).toBeGreaterThan(0);
  });

  it('enforces the bot type check constraint', () => {
    dir = mkdtempSync(join(tmpdir(), 'orbit-db-'));
    const db = openDatabase(join(dir, 'orbit.db'));
    expect(() =>
      db
        .prepare('INSERT INTO bots (id, name, type, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run('b2', 'Bad Bot', 'sentient', '{}', 'x', 'x'),
    ).toThrow();
    db.close();
  });
});
