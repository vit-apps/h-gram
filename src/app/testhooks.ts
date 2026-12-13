import type { AppCtx, ScreenId } from './contracts';
import type { EventKind, EventsState, SaveState } from '../core/types';
import { eventsOf } from '../core/events';
import { todayKey } from '../core/state';
import { answerCurrent, currentExercise } from './exercise-bridge';
import { solveCurrentEvent } from '../ui/event-bridge';

/**
 * Test hooks: window.__hgram, only when the URL has ?testhooks=1 (ADR-0021).
 * They let e2e tests set up state and answer exercises through the real UI path.
 */
export function installTestHooks(ctx: AppCtx, info: { seed: number }): void {
  if (new URLSearchParams(location.search).get('testhooks') !== '1') return;
  const api = {
    seed: info.seed,
    state: (): SaveState => structuredClone(ctx.store.get()),
    setState: (patch: Partial<SaveState>) => ctx.store.update((s) => { Object.assign(s, patch); }),
    world: () => ctx.world.debug(),
    go: (id: ScreenId, params?: Record<string, string>) => ctx.router.go(id, params),
    screen: () => ctx.router.current(),
    currentExercise,
    answerCurrent,
    flush: () => ctx.store.flush(),
    content: () => ctx.content.all().length,
    events: (): EventsState => structuredClone(eventsOf(ctx.store.get())),
    startEvent: (kind: EventKind, source: 'daily' | 'boss' = 'daily') => {
      ctx.store.update((s) => {
        const ev = eventsOf(s);
        ev.pending = ev.pending.filter((o) => o.kind !== kind);
        ev.pending.push({ kind, source, day: todayKey(ctx.now()), seed: ctx.rng.int(1, 2 ** 31 - 2) });
      });
      void ctx.router.go('event');
    },
    solveEvent: solveCurrentEvent,
  };
  (window as unknown as { __hgram: typeof api }).__hgram = api;
}
