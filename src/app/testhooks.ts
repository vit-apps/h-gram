import type { AppCtx, ScreenId } from './contracts';
import type { EventKind, EventsState, SaveState } from '../core/types';
import { eventsOf } from '../core/events';
import { todayKey } from '../core/state';
import { answerCurrent, currentExercise } from './exercise-bridge';
import { solveCurrentEvent } from '../ui/event-bridge';
import { exploreOf, NIGHT_APPROACH, oreKindFor, ORE_BLOCKS } from '../core/explore';
import type { OreBlock } from '../core/explore';
import type { InventoryId } from '../core/types';
import { syncExploreWorld } from '../ui/flow';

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
    /** Viewport CSS px of the top-face centre of a cell (for real touch taps). */
    tapScreenOfCell: (x: number, y: number, z: number): { x: number; y: number } | null => {
      const p = ctx.world.project(x + 0.5, y + 0.97, z + 0.5);
      if (!p) return null;
      const r = ctx.world.canvas().getBoundingClientRect();
      return { x: p.x + r.left, y: p.y + r.top };
    },
    /** A tap on a cell through the real WorldView tap path: pointer events on the canvas. */
    tapCell: (x: number, y: number, z: number): boolean => {
      const p = api.tapScreenOfCell(x, y, z);
      if (!p) return false;
      const c = ctx.world.canvas();
      const init = { clientX: p.x, clientY: p.y, pointerId: 91, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true };
      c.dispatchEvent(new PointerEvent('pointerdown', init));
      c.dispatchEvent(new PointerEvent('pointerup', init));
      return true;
    },
    /** Put an ore spot on a free candidate cell (any distance); returns it or null. */
    spawnOre: (kind?: OreBlock) => {
      const me = ctx.world.avatarPos();
      const cands = ctx.world.oreCandidates()
        .filter((c) => Math.hypot(c.x + 0.5 - me.x, c.z + 0.5 - me.z) >= 3)
        .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
      const at = cands[0];
      if (!at) return null;
      let spot: ReturnType<typeof exploreOf>['ores'][number] | null = null;
      ctx.store.update((s) => {
        const ex = exploreOf(s);
        const block = kind && ORE_BLOCKS.includes(kind) ? kind : oreKindFor(s, ctx.rng);
        spot = { id: ex.nextId++, block, x: at.x, y: at.y + 1, z: at.z, day: todayKey(ctx.now()) };
        ex.ores.push(spot);
      });
      const o = spot as unknown as { x: number; y: number; z: number; block: OreBlock };
      ctx.world.setBlock(o.x, o.y, o.z, o.block);
      syncExploreWorld(ctx);
      return structuredClone(spot);
    },
    /** Drop one item on the ground at column x,z (on the top surface). */
    dropAt: (x: number, z: number, item: InventoryId) => {
      let y = 0;
      for (let yy = ctx.store.get().world.size[1] - 1; yy >= 0; yy--) if (ctx.world.getBlock(x, yy, z)) { y = yy + 1; break; }
      let drop: unknown = null;
      ctx.store.update((s) => {
        const ex = exploreOf(s);
        const d = { id: ex.nextId++, item, count: 1, x, y, z };
        ex.drops.push(d);
        drop = d;
      });
      syncExploreWorld(ctx);
      return structuredClone(drop);
    },
    explore: () => structuredClone(exploreOf(ctx.store.get())),
    /** Start the night approach after `ms` instead of the 8 s grace. */
    forceNightApproach: (ms: number) => {
      setTimeout(() => ctx.world.setMobApproach({ speed: NIGHT_APPROACH.speed, contactDist: NIGHT_APPROACH.contactDist }), ms);
    },
  };
  (window as unknown as { __hgram: typeof api }).__hgram = api;
}
