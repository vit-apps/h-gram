// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, ScreenId } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { createContentRegistry } from '../../../src/content/registry';
import { eventsOf, liveOffers } from '../../../src/core/events';
import type { EventKind } from '../../../src/core/events';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { createInitialState } from '../../../src/core/state';
import type { SaveState } from '../../../src/core/types';
import { solveCurrentEvent } from '../../../src/ui/event-bridge';
import { eventScreen } from '../../../src/ui/screens/event';

const content = createContentRegistry();
const NOW = Date.UTC(2026, 11, 13, 10);

function setup(kind: EventKind, source: 'daily' | 'boss' = 'daily') {
  const state: SaveState = createInitialState(NOW, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
  for (const it of content.all()) if (it.kind === 'word' && it.biome === 'meadow') state.progress[it.id] = { ...newProgress(NOW), correct: 2, seen: 2, level: 1 };
  eventsOf(state).pending.push({ kind, source, day: '2026-12-13', seed: 21 });
  const went: ScreenId[] = [];
  const toasts: string[] = [];
  const sfx: string[] = [];
  const ctx = {
    channel: 'dev',
    store: createStore(state, async () => undefined),
    content,
    rng: createRng(9),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => NOW,
    toast: (t: string) => { toasts.push(t); },
    router: { go: async (id: ScreenId) => { went.push(id); }, back: async () => undefined, current: () => 'event' as ScreenId },
  } as unknown as AppCtx;
  return { ctx, went, toasts, sfx };
}

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('event screen', () => {
  for (const kind of ['crossword', 'secret-word', 'letter-chest'] as const) {
    it(`${kind}: plays to the end, finishes through the core and opens the chest`, async () => {
      const { ctx, went } = setup(kind);
      const screen = eventScreen();
      expect(screen.fullscreen).toBe(true);
      await screen.mount(root, ctx, { source: 'daily', index: '0' });
      await vi.advanceTimersByTimeAsync(50);
      expect(root.querySelector('[data-testid="screen-event"]')).not.toBeNull();
      expect(root.querySelector('input, textarea')).toBeNull();
      expect(solveCurrentEvent('clean')).toBe(true);
      await vi.advanceTimersByTimeAsync(8000);
      // the core took the offer and filled the chest
      expect(liveOffers(ctx.store.get(), NOW)).toHaveLength(0);
      expect(eventsOf(ctx.store.get()).done[kind] ?? 0).toBeGreaterThanOrEqual(1);
      expect(ctx.store.get().inventory.emerald).toBe(1);
      const open = root.querySelector<HTMLElement>('[data-testid="event-chest-open"]');
      expect(open).not.toBeNull();
      open!.click();
      expect(root.querySelector('[data-testid="drop-emerald"]')).not.toBeNull();
      root.querySelector<HTMLElement>('[data-testid="event-chest-done"]')!.click();
      await vi.advanceTimersByTimeAsync(10);
      expect(went).toEqual(['world']);
      screen.unmount();
    });
  }

  it('a failed run feeds the night (pendingMisses) and still gives a chest', async () => {
    const { ctx } = setup('letter-chest');
    const screen = eventScreen();
    await screen.mount(root, ctx, {});
    await vi.advanceTimersByTimeAsync(50);
    solveCurrentEvent('fail');
    await vi.advanceTimersByTimeAsync(8000);
    expect(ctx.store.get().night.pendingMisses.length).toBeGreaterThan(0);
    expect(ctx.store.get().hearts).toBe(5);
    expect(root.querySelector('[data-testid="event-chest-open"]')).not.toBeNull();
    screen.unmount();
  });

  it('with no waiting offer it says so and returns to the world', async () => {
    const { ctx, went, toasts } = setup('crossword');
    ctx.store.update((s) => { eventsOf(s).pending.length = 0; });
    const screen = eventScreen();
    await screen.mount(root, ctx, {});
    await vi.advanceTimersByTimeAsync(10);
    expect(went).toEqual(['world']);
    expect(toasts).toHaveLength(1);
    screen.unmount();
  });
});
