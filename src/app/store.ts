import type { SaveState } from '../core/types';
import type { Store } from './contracts';

/**
 * Observable save state with a debounced persist.
 * `persist` errors never propagate to the UI (Review Focus #4); they are
 * reported through `onError` and retried on the next change / flush.
 */
export function createStore(
  initial: SaveState,
  persist: (s: SaveState) => Promise<void>,
  opts: { debounceMs?: number; onError?: (e: unknown) => void } = {},
): Store {
  let state = initial;
  const subs = new Set<(s: SaveState) => void>();
  const debounceMs = opts.debounceMs ?? 400;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  let writing: Promise<void> = Promise.resolve();

  const write = (): Promise<void> => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return writing;
    dirty = false;
    const snapshot = structuredClone(state);
    writing = writing
      .then(() => persist(snapshot))
      .catch((e) => { dirty = true; opts.onError?.(e); });
    return writing;
  };

  return {
    get: () => state,
    update(recipe) {
      recipe(state);
      dirty = true;
      for (const cb of subs) {
        try { cb(state); } catch (e) { console.error(e); }
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void write(); }, debounceMs);
    },
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    flush: write,
  };
}
