import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Webhook request signing (R-27). The signature covers `<timestamp>.<body>` so
 * a replayed body cannot be re-stamped. Receivers verify with the shared
 * secret; `verifySignature` is exported for developer-side use.
 */

export function signPayload(body: string, secret: string, timestamp: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

export function verifySignature(
  body: string,
  secret: string,
  timestamp: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = Buffer.from(signPayload(body, secret, timestamp));
  const presented = Buffer.from(signature);
  return expected.length === presented.length && timingSafeEqual(expected, presented);
}
