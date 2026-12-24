/**
 * Phase-2 boot wiring (A2, plan 2026-12-23): reconcileMath on load / switch and the world sync of the table frame
 * (math island) and the citadel tower (word island). The real store, core and math registry; a fake WorldView.
 */
import { describe, expect, it, vi } from 'vitest';
import type { WorldView } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { createStructureSync, reconcileMath, reconcileMathAtBoot, tableMonumentOf } from '../../../src/app/phase2-sync';
import { createWorldFold, wrapWorldEdits } from '../../../src/app/island-switch';
import { createInitialState } from '../../../src/core/state';
import { createIslandState, islandOf } from '../../../src/core/islands';
import { createMathRegistry } from '../../../src/math/index';
import type { SaveState, WorldSave } from '../../../src/core/types';

const WORLD: WorldSave = { size: [1, 1, 1], blocks: 'AA==', avatar: { x: 0, z: 0 } };

function rig(patch: (s: SaveState) => void = () => {}) {
  const state = createInitialState(Date.now(), WORLD);
  patch(state);
  const store = createStore(state, async () => {}, { debounceMs: 10_000 });
  const world = {
    setTableMonument: vi.fn(),
    setCitadel: vi.fn(),
    expandForBiome: vi.fn(),
  } as unknown as WorldView & Record<'setTableMonument' | 'setCitadel' | 'expandForBiome', ReturnType<typeof vi.fn>>;
  return { store, world, math: createMathRegistry(), content: { all: () => [] } };
}

/** The math island is current (the word island parked), with these bosses beaten. */
function onMath(beaten: string[]) {
  return (s: SaveState) => {
    s.parked.word = createIslandState('word', WORLD);
    s.currentIsland = 'math';
    s.biomes = { unlocked: ['quarry', ...beaten] as never, current: 'quarry' as never, bossesBeaten: beaten as never };
  };
}

describe('reconcileMath', () => {
  it('a beaten valley opens what today\'s catalog says, grows the view and marks the awakened boss', () => {
    const r = rig(onMath(['valley']));
    const opened = reconcileMath(r);
    const m = islandOf(r.store.get(), 'math')!;
    for (const b of opened) expect(m.biomes.unlocked).toContain(b);
    expect(r.world.expandForBiome).toHaveBeenCalledTimes(opened.length);
    expect(r.store.get().mathGates.awakened).toContain('valley');
    // idempotent
    expect(reconcileMath(r)).toEqual([]);
  });

  it('leaves a parked math island alone (the view could not grow its biomes)', () => {
    const r = rig((s) => {
      s.parked.math = createIslandState('math', WORLD);
      s.parked.math.biomes.bossesBeaten = ['valley'] as never;
    });
    expect(reconcileMath(r)).toEqual([]);
    expect(r.world.expandForBiome).not.toHaveBeenCalled();
    // the parked island is reconciled when the child switches to it
    expect(r.store.get().mathGates.awakened).toEqual([]);
  });

  it('opens the citadel stations a migrated child already earned, on the word island (no word round needed)', () => {
    const r = rig((s) => {
      s.biomes.bossesBeaten = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'] as never;
      s.citadel.opened = [];
    });
    reconcileMath(r);
    expect(r.store.get().citadel.opened).toEqual(['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']);
    // idempotent
    reconcileMath(r);
    expect(r.store.get().citadel.opened).toHaveLength(6);
  });

  it('does not open citadel stations while the math island is shown (the switch to the word island does)', () => {
    const r = rig((s) => {
      onMath([])(s);
      s.parked.word!.biomes.bossesBeaten = ['meadow'] as never;
    });
    reconcileMath(r);
    expect(r.store.get().citadel.opened).toEqual([]);
  });
});

describe('reconcileMathAtBoot', () => {
  // review: at boot a biome opened under today's catalog must reach state.world in the SAME persist as
  // biomes.unlocked; otherwise a crash before the next fold leaves it unlocked with no terrain, for good
  // (the next boot's reconcileUnlocks finds it already unlocked and never grows it again).
  it('folds the grown world into the store at once when it opened a biome', () => {
    const r = rig(onMath(['valley']));
    const grown: WorldSave = { size: [1, 1, 1], blocks: 'AQ==', avatar: { x: 0, z: 0 } };
    Object.assign(r.world, { save: vi.fn(() => grown), setBlock: vi.fn() });
    const fold = createWorldFold(r.store, r.world);
    wrapWorldEdits(r.world as WorldView, fold);
    const opened = reconcileMathAtBoot({ ...r, fold });
    expect(opened.length).toBeGreaterThan(0);
    expect(r.store.get().world).toEqual(grown);
    expect(fold.pending()).toBe(false);
  });

  it('leaves state.world alone when nothing opened', () => {
    const r = rig(onMath([]));
    const save = vi.fn(() => WORLD);
    (r.world as unknown as { save: () => WorldSave }).save = save;
    const fold = createWorldFold(r.store, r.world);
    expect(reconcileMathAtBoot({ ...r, fold })).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it('boot installs the world fold before the boot reconcile', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(`${process.cwd()}/src/app/boot.ts`, 'utf8');
    const wrap = src.indexOf('wrapWorldEdits(world, fold)');
    const rec = src.indexOf('reconcileMathAtBoot(');
    expect(wrap).toBeGreaterThan(-1);
    expect(rec).toBeGreaterThan(wrap);
  });
});

describe('createStructureSync', () => {
  it('word island: the tower, no frame; math island: the frame, no tower', () => {
    const w = rig();
    createStructureSync(w);
    expect(w.world.setTableMonument).toHaveBeenLastCalledWith(null);
    expect(w.world.setCitadel).toHaveBeenLastCalledWith(expect.objectContaining({ floors: 0 }));

    const m = rig(onMath([]));
    createStructureSync(m);
    const frame = m.world.setTableMonument.mock.calls.at(-1)?.[0];
    expect(frame.cells).toHaveLength(100);
    expect(frame).toEqual(tableMonumentOf(m.store.get(), m));
    expect(m.world.setCitadel).toHaveBeenLastCalledWith(null);
  });

  it('pushes a changed frame on a store change, and nothing when the structures did not change', () => {
    const r = rig(onMath([]));
    createStructureSync(r);
    const n = r.world.setTableMonument.mock.calls.length;
    r.store.update((s) => { s.hearts = Math.max(0, s.hearts - 1); });
    expect(r.world.setTableMonument.mock.calls.length).toBe(n);
    r.store.update((s) => { s.table.foundationGiven = true; s.table.rowsCrafted = [1]; });
    expect(r.world.setTableMonument.mock.calls.length).toBe(n + 1);
    expect(r.world.setTableMonument.mock.calls.at(-1)?.[0].rowsCrafted).toEqual([1]);
  });

  it('follows the island: a switch to the word island hides the frame and shows the tower', () => {
    const r = rig(onMath([]));
    const sync = createStructureSync(r);
    r.store.update((s) => { s.currentIsland = 'word'; });
    expect(r.world.setTableMonument).toHaveBeenLastCalledWith(null);
    expect(r.world.setCitadel.mock.calls.at(-1)?.[0]).not.toBeNull();
    const n = r.world.setCitadel.mock.calls.length;
    sync.sync(true);
    expect(r.world.setCitadel.mock.calls.length).toBe(n + 1);
  });
});
