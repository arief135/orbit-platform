import { createHash, timingSafeEqual } from 'node:crypto';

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
