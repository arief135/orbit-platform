import type { Database } from 'better-sqlite3';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time API-key check. Keys are compared via SHA-256 digests so
 * timingSafeEqual always receives equal-length buffers.
 */
export function isAuthorized(header: string | undefined, apiKeys: readonly string[]): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const presented = createHash('sha256').update(header.slice('Bearer '.length)).digest();
  return apiKeys.some((key) =>
    timingSafeEqual(presented, createHash('sha256').update(key).digest()),
  );
}

export type Role = 'admin' | 'editor' | 'viewer';

export interface Principal {
  role: Role;
  /** Bot ids this principal may touch; null = all bots. */
  bot_ids: string[] | null;
}

/**
 * Resolves API keys to principals (R-39). Env-configured keys are bootstrap
 * admins; managed keys live hashed in api_keys with a role and optional
 * per-bot scope.
 */
export class AuthService {
  constructor(
    private db: Database,
    private envKeys: readonly string[],
  ) {}

  resolve(header: string | undefined): Principal | undefined {
    if (isAuthorized(header, this.envKeys)) return { role: 'admin', bot_ids: null };
    if (!header?.startsWith('Bearer ')) return undefined;
    const hash = createHash('sha256').update(header.slice('Bearer '.length)).digest('hex');
    const row = this.db
      .prepare('SELECT role, bot_ids FROM api_keys WHERE key_hash = ?')
      .get(hash) as { role: Role; bot_ids: string | null } | undefined;
    return row && { role: row.role, bot_ids: row.bot_ids ? JSON.parse(row.bot_ids) : null };
  }

  /** Stores only the key's hash. */
  createKey(key: string, role: Role, botIds: string[] | null = null): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO api_keys (id, key_hash, role, bot_ids, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(
        id,
        createHash('sha256').update(key).digest('hex'),
        role,
        botIds ? JSON.stringify(botIds) : null,
        new Date().toISOString(),
      );
    return { id };
  }
}

/** Central permission rule: admins do anything; viewers never write; scoped principals stay in scope. */
export function permits(principal: Principal, action: 'read' | 'write', botId?: string): boolean {
  if (principal.role === 'admin') return true;
  if (action === 'write' && principal.role === 'viewer') return false;
  if (botId !== undefined && principal.bot_ids !== null && !principal.bot_ids.includes(botId)) {
    return false;
  }
  return true;
}
