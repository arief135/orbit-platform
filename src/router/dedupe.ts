/**
 * Idempotency store keyed on `message_id` (R-06). `claim` is atomic
 * check-and-set: exactly one caller wins for a given id.
 */
export interface DedupeStore {
  claim(messageId: string): boolean;
}

export class InMemoryDedupeStore implements DedupeStore {
  private seen = new Set<string>();

  claim(messageId: string): boolean {
    if (this.seen.has(messageId)) return false;
    this.seen.add(messageId);
    return true;
  }
}
