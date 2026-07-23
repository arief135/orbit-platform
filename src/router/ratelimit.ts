import type { NormalizedInbound } from '../contracts/messages';

export interface BucketConfig {
  capacity: number;
  refillPerSecond: number;
}

export interface RateLimitConfig {
  perBot: BucketConfig;
  perChannel: BucketConfig;
}

/** A rejected-by-policy inbound: explicit and countable, never a silent drop (R-43). */
export class RateLimitedError extends Error {
  constructor(
    public scope: 'bot' | 'channel',
    public key: string,
  ) {
    super(`Rate limit exceeded for ${scope} ${key}`);
    this.name = 'RateLimitedError';
  }
}

interface Bucket {
  tokens: number;
  last: number;
}

/** Token-bucket limits per bot and per (bot, channel) (R-40). */
export class TokenBucketLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private config: RateLimitConfig,
    private now: () => number = Date.now,
  ) {}

  /** Throws RateLimitedError when either bucket is exhausted. */
  check(inbound: NormalizedInbound): void {
    const botKey = `bot:${inbound.bot_id}`;
    const channelKey = `${botKey}:ch:${inbound.channel}`;
    if (!this.take(botKey, this.config.perBot)) throw new RateLimitedError('bot', inbound.bot_id);
    if (!this.take(channelKey, this.config.perChannel)) {
      throw new RateLimitedError('channel', `${inbound.bot_id}/${inbound.channel}`);
    }
  }

  private take(key: string, cfg: BucketConfig): boolean {
    const now = this.now();
    const bucket = this.buckets.get(key) ?? { tokens: cfg.capacity, last: now };
    bucket.tokens = Math.min(cfg.capacity, bucket.tokens + ((now - bucket.last) / 1000) * cfg.refillPerSecond);
    bucket.last = now;
    if (bucket.tokens < 1) {
      this.buckets.set(key, bucket);
      return false;
    }
    bucket.tokens -= 1;
    this.buckets.set(key, bucket);
    return true;
  }
}
