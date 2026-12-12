import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../../src/app/store';
import type { SaveState } from '../../../src/core/types';

const fake = () => ({ hearts: 5, xp: 0 }) as unknown as SaveState;

describe('store', () => {
  it('debounces persists and flushes on demand', async () => {
    vi.useFakeTimers();
    const persist = vi.fn(async () => {});
    const store = createStore(fake(), persist, { debounceMs: 400 });
    store.update((s) => { s.xp = 1; });
    store.update((s) => { s.xp = 2; });
    expect(persist).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(450);
    expect(persist).toHaveBeenCalledTimes(1);
    expect((persist.mock.calls[0] as unknown as [SaveState])[0].xp).toBe(2);
    store.update((s) => { s.xp = 3; });
    await store.flush();
    expect(persist).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('a failed write never throws to the caller and is retried on flush', async () => {
    let fail = true;
    const errors: unknown[] = [];
    const persist = vi.fn(async () => { if (fail) throw new Error('quota'); });
    const store = createStore(fake(), persist, { debounceMs: 10, onError: (e) => errors.push(e) });
    store.update((s) => { s.xp = 9; });
    await store.flush();
    expect(errors).toHaveLength(1);
    fail = false;
    await store.flush();
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('notifies subscribers and stops after unsubscribe', () => {
    const store = createStore(fake(), async () => {});
    const seen: number[] = [];
    const off = store.subscribe((s) => seen.push(s.xp));
    store.update((s) => { s.xp = 5; });
    off();
    store.update((s) => { s.xp = 6; });
    expect(seen).toEqual([5]);
  });
});
