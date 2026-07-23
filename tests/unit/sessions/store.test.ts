import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../../src/registry/db';
import { SessionStore, type SessionKey } from '../../../src/sessions/store';

const KEY: SessionKey = { bot_id: 'bot-1', channel: 'telegram', sender_id: 'telegram:12345' };

const makeStore = (ttlSeconds = 60) => {
  let nowMs = 1_000_000;
  const onExpire = vi.fn();
  const store = new SessionStore(openDatabase(':memory:'), {
    ttlSeconds,
    onExpire,
    now: () => nowMs,
  });
  return { store, onExpire, advance: (seconds: number) => (nowMs += seconds * 1000) };
};

describe('session store (R-21)', () => {
  it('recalls step one at step two of an exchange', () => {
    const { store } = makeStore();
    store.set(KEY, { node: 'ask-name' });
    expect(store.get(KEY)).toEqual({ node: 'ask-name' });

    store.set(KEY, { node: 'ask-email', name: 'Arief' });
    expect(store.get(KEY)).toEqual({ node: 'ask-email', name: 'Arief' });
  });

  it('keys state by bot, channel, and sender independently', () => {
    const { store } = makeStore();
    store.set(KEY, { node: 'a' });
    store.set({ ...KEY, bot_id: 'bot-2' }, { node: 'b' });
    store.set({ ...KEY, channel: 'web', sender_id: 'web:12345' }, { node: 'c' });

    expect(store.get(KEY)).toEqual({ node: 'a' });
    expect(store.get({ ...KEY, bot_id: 'bot-2' })).toEqual({ node: 'b' });
    expect(store.get({ ...KEY, channel: 'web', sender_id: 'web:12345' })).toEqual({ node: 'c' });
    expect(store.get({ ...KEY, sender_id: 'telegram:999' })).toBeUndefined();
  });

  it('persists state across store instances on the same database', () => {
    const db = openDatabase(':memory:');
    new SessionStore(db, { ttlSeconds: 60 }).set(KEY, { node: 'x' });
    expect(new SessionStore(db, { ttlSeconds: 60 }).get(KEY)).toEqual({ node: 'x' });
  });
});

describe('session expiry (R-22)', () => {
  it('an expired session starts fresh and expiry is observable', () => {
    const { store, onExpire, advance } = makeStore(60);
    store.set(KEY, { node: 'mid-flow' });

    advance(61);
    expect(store.get(KEY)).toBeUndefined();
    expect(onExpire).toHaveBeenCalledWith(KEY);

    store.set(KEY, { node: 'start' });
    expect(store.get(KEY)).toEqual({ node: 'start' });
  });

  it('a write refreshes the TTL', () => {
    const { store, onExpire, advance } = makeStore(60);
    store.set(KEY, { node: 'one' });
    advance(45);
    store.set(KEY, { node: 'two' });
    advance(45);
    expect(store.get(KEY)).toEqual({ node: 'two' });
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('sweepExpired removes expired sessions and fires onExpire for each', () => {
    const { store, onExpire, advance } = makeStore(60);
    store.set(KEY, { node: 'a' });
    store.set({ ...KEY, sender_id: 'telegram:2' }, { node: 'b' });

    advance(120);
    expect(store.sweepExpired()).toBe(2);
    expect(onExpire).toHaveBeenCalledTimes(2);
    expect(store.sweepExpired()).toBe(0);
  });
});
