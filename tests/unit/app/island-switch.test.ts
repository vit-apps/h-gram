/**
 * ctx.switchIsland wiring (A1, plan Review Focus #2): the world fold, the atomic state switch,
 * world.load with the island, the resync and the return to the world screen.
 * Fake WorldView + the real store, core switchIsland and (for reload) the real IndexedDB save path.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Store, WorldView } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import {
  WORLD_FOLD_MS, createIslandSwitcher, createWorldFold, wrapWorldEdits, worldForBoot,
} from '../../../src/app/island-switch';
import { createInitialState } from '../../../src/core/state';
import { MATH_WELCOME_CHEST, islandOf } from '../../../src/core/islands';
import type { BlockId, IslandId, SaveState, WorldSave } from '../../../src/core/types';
import { blockToByte } from '../../../src/world/blocks-index';
import { openDb } from '../../../src/data/db';
import { loadState, saveState } from '../../../src/data/save';

const SIZE: [number, number, number] = [4, 4, 4];
const idx = (x: number, y: number, z: number) => x + z * SIZE[0] + y * SIZE[0] * SIZE[2];

function encode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function decode(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
/** A tiny valid world: a ground layer of `ground`. */
function makeWorldSave(ground: BlockId, avatarX = 1): WorldSave {
  const bytes = new Uint8Array(SIZE[0] * SIZE[1] * SIZE[2]);
  for (let x = 0; x < SIZE[0]; x++) for (let z = 0; z < SIZE[2]; z++) bytes[idx(x, 0, z)] = blockToByte(ground);
  return { size: [...SIZE], blocks: encode(bytes), avatar: { x: avatarX, z: 1 } };
}
const byteAt = (w: WorldSave, x: number, y: number, z: number) => decode(w.blocks)[idx(x, y, z)];

interface FakeWorld extends WorldView {
  loads: { world: WorldSave; biomes: string[]; island: IslandId | undefined }[];
  saves: number;
  island: IslandId | undefined;
  failNextLoad: boolean;
}

/** A WorldView that holds real bytes; every method not used here is a spy. */
function fakeWorld(): FakeWorld {
  let bytes: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  let avatar = { x: 0, z: 0 };
  const spies = new Map<string, ReturnType<typeof vi.fn>>();
  const base = {
    loads: [] as FakeWorld['loads'],
    saves: 0,
    island: undefined as IslandId | undefined,
    failNextLoad: false,
    load(world: WorldSave, biomes: string[], island?: IslandId) {
      if (base.failNextLoad) { base.failNextLoad = false; throw new Error('load failed'); }
      bytes = decode(world.blocks);
      avatar = { ...world.avatar };
      base.island = island;
      base.loads.push({ world: structuredClone(world), biomes: [...biomes], island });
    },
    save(): WorldSave {
      base.saves += 1;
      return { size: [...SIZE], blocks: encode(bytes), avatar: { ...avatar } };
    },
    setBlock(x: number, y: number, z: number, id: BlockId | null) {
      bytes[idx(x, y, z)] = id ? blockToByte(id) : 0;
    },
    getBlock: () => null,
    expandForBiome: () => {},
  };
  return new Proxy(base, {
    get(t, k: string) {
      if (k in t) return (t as Record<string, unknown>)[k];
      if (!spies.has(k)) spies.set(k, vi.fn());
      return spies.get(k);
    },
    set(t, k: string, v) { (t as Record<string, unknown>)[k] = v; return true; },
  }) as unknown as FakeWorld;
}

interface Rig {
  store: Store;
  world: FakeWorld;
  fold: ReturnType<typeof createWorldFold>;
  switchTo: (to: IslandId) => Promise<void>;
  resync: ReturnType<typeof vi.fn>;
  show: ReturnType<typeof vi.fn>;
  makeWorld: ReturnType<typeof vi.fn>;
  persisted: SaveState[];
  busy: { v: boolean };
}

function rig(initial?: SaveState): Rig {
  const state = initial ?? createInitialState(1_700_000_000_000, makeWorldSave('grass'));
  const persisted: SaveState[] = [];
  const store = createStore(state, async (s) => { persisted.push(s); });
  const world = fakeWorld();
  world.load(state.world, state.biomes.unlocked, state.currentIsland);
  world.loads.length = 0;
  const fold = createWorldFold(store, world);
  wrapWorldEdits(world, fold);
  const resync = vi.fn();
  const show = vi.fn(async () => {});
  const makeWorld = vi.fn((id: IslandId) => makeWorldSave(id === 'math' ? 'number-stone' : 'grass', id === 'math' ? 3 : 1));
  const busy = { v: false };
  const switchTo = createIslandSwitcher({ store, world, fold, makeWorld, resync, show, busy: () => busy.v });
  return { store, world, fold, switchTo, resync, show, makeWorld, persisted, busy };
}

const SHARED = ['profile', 'hearts', 'xp', 'inventory', 'progress', 'achievements', 'skins', 'stats', 'settings', 'parentLists', 'heartPoints', 'timers', 'createdAt'] as const;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('the world fold (store world folding stays top-level)', () => {
  it('a block edit is folded into state.world after WORLD_FOLD_MS', () => {
    const r = rig();
    r.world.setBlock(1, 1, 1, 'brick');
    expect(byteAt(r.store.get().world, 1, 1, 1)).toBe(0);
    vi.advanceTimersByTime(WORLD_FOLD_MS - 1);
    expect(byteAt(r.store.get().world, 1, 1, 1)).toBe(0);
    vi.advanceTimersByTime(1);
    expect(byteAt(r.store.get().world, 1, 1, 1)).toBe(blockToByte('brick'));
  });

  it('several edits are folded once (debounce)', () => {
    const r = rig();
    const before = r.world.saves;
    for (let i = 0; i < 4; i++) { r.world.setBlock(i, 1, 0, 'brick'); vi.advanceTimersByTime(50); }
    vi.advanceTimersByTime(WORLD_FOLD_MS);
    expect(r.world.saves - before).toBe(1);
    expect(r.fold.pending()).toBe(false);
  });

  it('expandForBiome also schedules a fold', () => {
    const r = rig();
    r.world.expandForBiome('forest');
    expect(r.fold.pending()).toBe(true);
    vi.advanceTimersByTime(WORLD_FOLD_MS);
    expect(r.fold.pending()).toBe(false);
  });

  it('foldNow (pagehide) folds at once and cancels the pending timer', () => {
    const r = rig();
    r.world.setBlock(2, 1, 2, 'glass');
    r.fold.foldNow();
    expect(byteAt(r.store.get().world, 2, 1, 2)).toBe(blockToByte('glass'));
    const saves = r.world.saves;
    vi.advanceTimersByTime(1000);
    expect(r.world.saves).toBe(saves);
  });

  it('the wrapped setBlock still edits the world (the original is called)', () => {
    const r = rig();
    r.world.setBlock(0, 2, 0, 'stone');
    expect(byteAt(r.world.save(), 0, 2, 0)).toBe(blockToByte('stone'));
  });
});

describe('ctx.switchIsland', () => {
  it('a block placed 50 ms before a switch is kept on the word island', async () => {
    const r = rig();
    r.world.setBlock(1, 1, 1, 'brick');
    vi.advanceTimersByTime(50);
    await r.switchTo('math');
    const word = islandOf(r.store.get(), 'word')!;
    expect(byteAt(word.world, 1, 1, 1)).toBe(blockToByte('brick'));
    // the old debounce must not fire afterwards and overwrite anything
    vi.advanceTimersByTime(1000);
    expect(byteAt(islandOf(r.store.get(), 'word')!.world, 1, 1, 1)).toBe(blockToByte('brick'));
    expect(byteAt(r.store.get().world, 1, 1, 1)).toBe(0);
  });

  it('the math world never leaks into the word island (and back)', async () => {
    const r = rig();
    const wordBefore = structuredClone(r.store.get().world);
    await r.switchTo('math');
    expect(r.store.get().world.blocks).not.toBe(wordBefore.blocks);
    r.world.setBlock(2, 2, 2, 'terracotta');
    vi.advanceTimersByTime(WORLD_FOLD_MS + 10);
    expect(islandOf(r.store.get(), 'word')!.world).toEqual(wordBefore);
    // a math edit 10 ms before switching back is kept on the math island
    r.world.setBlock(3, 2, 3, 'rail');
    vi.advanceTimersByTime(10);
    await r.switchTo('word');
    vi.advanceTimersByTime(1000);
    expect(r.store.get().world).toEqual(wordBefore);
    const math = islandOf(r.store.get(), 'math')!;
    expect(byteAt(math.world, 2, 2, 2)).toBe(blockToByte('terracotta'));
    expect(byteAt(math.world, 3, 2, 3)).toBe(blockToByte('rail'));
    expect(byteAt(r.store.get().world, 2, 2, 2)).toBe(0);
    expect(r.world.loads.at(-1)!.island).toBe('word');
    expect(r.world.loads.at(-1)!.world).toEqual(wordBefore);
  });

  it('loads the new island with its own biomes and the island id', async () => {
    const r = rig();
    await r.switchTo('math');
    expect(r.world.loads).toHaveLength(1);
    const l = r.world.loads[0]!;
    expect(l.island).toBe('math');
    expect(l.biomes).toEqual(['quarry']);
    expect(l.world).toEqual(r.store.get().world);
    expect(r.store.get().currentIsland).toBe('math');
    expect(r.store.get().parked.math).toBeUndefined();
    expect(r.store.get().parked.word).toBeDefined();
  });

  it('generates the math island only on the first visit; the welcome chest comes once', async () => {
    const r = rig();
    const inv0 = { ...r.store.get().inventory };
    await r.switchTo('math');
    await r.switchTo('word');
    await r.switchTo('math');
    await r.switchTo('word');
    expect(r.makeWorld).toHaveBeenCalledTimes(1);
    expect(r.makeWorld).toHaveBeenCalledWith('math');
    const inv = r.store.get().inventory;
    for (const [id, n] of Object.entries(MATH_WELCOME_CHEST)) {
      expect(inv[id as keyof typeof inv]).toBe((inv0[id as keyof typeof inv0] ?? 0) + n);
    }
    expect(r.resync.mock.calls.map((c) => (c[0] as { created: boolean }).created)).toEqual([true, false, false, false]);
  });

  it('runs world.load → resync → show, in that order, and resolves after show', async () => {
    const r = rig();
    const order: string[] = [];
    let release!: () => void;
    r.resync.mockImplementation(() => { order.push(`resync:${r.world.island}`); });
    r.show.mockImplementation(() => { order.push('show'); return new Promise<void>((res) => { release = res; }); });
    let done = false;
    const p = r.switchTo('math').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['resync:math', 'show']);
    expect(done).toBe(false);
    release();
    await p;
    expect(done).toBe(true);
    expect(r.resync).toHaveBeenCalledWith({ from: 'word', to: 'math', created: true });
  });

  it('store subscribers that fire during the switch already see the new island loaded in the view', async () => {
    const r = rig();
    const seen: [IslandId, IslandId | undefined][] = [];
    r.store.subscribe((s) => seen.push([s.currentIsland, r.world.island]));
    await r.switchTo('math');
    expect(seen.length).toBeGreaterThan(0);
    for (const [st, view] of seen) expect(view).toBe(st);
  });

  it('persists right away (a kill just after the switch keeps the new island)', async () => {
    const r = rig();
    await r.switchTo('math');
    await r.store.flush();
    expect(r.persisted.at(-1)!.currentIsland).toBe('math');
    // no waiting for the 400 ms debounce: flush was requested by the switch itself
    const r2 = rig();
    await r2.switchTo('math');
    await vi.advanceTimersByTimeAsync(0);
    expect(r2.persisted.length).toBeGreaterThan(0);
    expect(r2.persisted.at(-1)!.currentIsland).toBe('math');
  });

  it('switching to the island the child is on changes nothing but still shows the world', async () => {
    const r = rig();
    const before = structuredClone(r.store.get());
    await r.switchTo('word');
    expect(r.store.get()).toEqual(before);
    expect(r.world.loads).toHaveLength(0);
    expect(r.makeWorld).not.toHaveBeenCalled();
    expect(r.resync).not.toHaveBeenCalled();
    expect(r.show).toHaveBeenCalledTimes(1);
  });

  it('switches requested back to back run one after the other, in order', async () => {
    const r = rig();
    const p1 = r.switchTo('math');
    const p2 = r.switchTo('word');
    const p3 = r.switchTo('math');
    await Promise.all([p1, p2, p3]);
    expect(r.world.loads.map((l) => l.island)).toEqual(['math', 'word', 'math']);
    expect(r.store.get().currentIsland).toBe('math');
    expect(r.show).toHaveBeenCalledTimes(3);
  });

  it('a failed switch does not block the next one', async () => {
    const r = rig();
    r.makeWorld.mockImplementationOnce(() => { throw new Error('gen failed'); });
    await expect(r.switchTo('math')).rejects.toThrow('gen failed');
    await r.switchTo('math');
    expect(r.store.get().currentIsland).toBe('math');
  });

  it('refuses while an exercise is showing (busy), changing nothing', async () => {
    const r = rig();
    r.busy.v = true;
    const before = structuredClone(r.store.get());
    await expect(r.switchTo('math')).rejects.toThrow();
    expect(r.store.get()).toEqual(before);
    expect(r.world.loads).toHaveLength(0);
    expect(r.show).not.toHaveBeenCalled();
  });

  it('a throwing generator leaves the save untouched (and the pending edit still folded into word)', async () => {
    const r = rig();
    r.world.setBlock(1, 2, 1, 'brick');
    r.makeWorld.mockImplementation(() => { throw new Error('gen failed'); });
    await expect(r.switchTo('math')).rejects.toThrow('gen failed');
    const s = r.store.get();
    expect(s.currentIsland).toBe('word');
    expect(s.parked).toEqual({});
    expect(byteAt(s.world, 1, 2, 1)).toBe(blockToByte('brick'));
    expect(r.world.loads).toHaveLength(0);
    expect(r.show).not.toHaveBeenCalled();
  });

  it('a world.load that throws rolls the whole switch back (no welcome chest, old island reloaded)', async () => {
    const r = rig();
    const before = structuredClone(r.store.get());
    r.world.failNextLoad = true;
    await expect(r.switchTo('math')).rejects.toThrow('load failed');
    const s = r.store.get();
    expect(s.currentIsland).toBe('word');
    expect(s.parked).toEqual({});
    expect(s.inventory).toEqual(before.inventory);
    expect(s.world).toEqual(before.world);
    expect(r.world.island).toBe('word');
    expect(r.show).not.toHaveBeenCalled();
    // and the next attempt works normally
    await r.switchTo('math');
    expect(r.store.get().currentIsland).toBe('math');
  });

  it('shared fields are untouched by switches (except the one welcome chest)', async () => {
    const r = rig();
    r.store.update((s) => { s.hearts = 3; s.xp = 77; s.heartPoints = 6; s.timers = { fact: { factor: 2, ratios: [1], timeoutsInRow: 0 } }; });
    await r.switchTo('math');
    const afterFirst = structuredClone(r.store.get());
    for (let i = 0; i < 6; i++) await r.switchTo(i % 2 === 0 ? 'word' : 'math');
    const s = r.store.get();
    for (const k of SHARED) expect(s[k], k).toEqual(afterFirst[k]);
    expect(s.hearts).toBe(3);
  });

  it('per-island state stays separate: a math night does not show on the word island', async () => {
    const r = rig();
    await r.switchTo('math');
    r.store.update((s) => {
      s.night = { active: true, mobs: ['f-3x7'], lastNightDay: '2026-12-21', pendingMisses: ['m-add.1'], fast: [] };
      s.biomes.unlocked.push('canyon');
    });
    await r.switchTo('word');
    expect(r.store.get().night.active).toBe(false);
    expect(r.store.get().biomes.unlocked).toEqual(['meadow']);
    expect(r.world.loads.at(-1)!.biomes).toEqual(['meadow']);
    await r.switchTo('math');
    expect(r.store.get().night.mobs).toEqual(['f-3x7']);
    expect(r.store.get().night.pendingMisses).toEqual(['m-add.1']);
    expect(r.world.loads.at(-1)!.biomes).toEqual(['quarry', 'canyon']);
  });

  it('property: 200 random edit/switch sequences never mix the islands\' blocks', async () => {
    let seed = 12345;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let run = 0; run < 200; run++) {
      const r = rig();
      // the expected bytes per island, as the child built them
      const expected: Record<IslandId, Map<number, number>> = { word: new Map(), math: new Map() };
      const visited = new Set<IslandId>(['word']);
      const steps = 4 + rnd(8);
      for (let i = 0; i < steps; i++) {
        const op = rnd(3);
        if (op < 2) {
          const x = rnd(4); const z = rnd(4); const y = 1 + rnd(3);
          const block: BlockId = rnd(2) ? 'brick' : 'glass';
          r.world.setBlock(x, y, z, block);
          expected[r.store.get().currentIsland].set(idx(x, y, z), blockToByte(block));
          vi.advanceTimersByTime(rnd(300));
        } else {
          const to: IslandId = r.store.get().currentIsland === 'word' ? 'math' : 'word';
          await r.switchTo(to);
          visited.add(to);
          vi.advanceTimersByTime(rnd(300));
        }
      }
      r.fold.foldNow();
      for (const id of visited) {
        const w = islandOf(r.store.get(), id)!.world;
        const bytes = decode(w.blocks);
        for (const [i, b] of expected[id]) expect(bytes[i], `run ${run} island ${id} cell ${i}`).toBe(b);
        // the y = 0 ground tells the islands apart: it must be this island's own ground
        expect(bytes[idx(0, 0, 0)]).toBe(blockToByte(id === 'math' ? 'number-stone' : 'grass'));
      }
      expect(r.store.get().parked[r.store.get().currentIsland]).toBeUndefined();
    }
  });
});

describe('boot and reload', () => {
  it('worldForBoot keeps a healthy world and regrows an all-air one with the current island\'s generator', () => {
    const make = vi.fn((id: IslandId) => makeWorldSave(id === 'math' ? 'number-stone' : 'grass'));
    const s = createInitialState(1, makeWorldSave('grass'));
    expect(worldForBoot(s, make)).toBe(s.world);
    expect(make).not.toHaveBeenCalled();
    const empty: WorldSave = { size: [...SIZE], blocks: encode(new Uint8Array(64)), avatar: { x: 0, z: 0 } };
    s.world = empty;
    expect(byteAt(worldForBoot(s, make), 0, 0, 0)).toBe(blockToByte('grass'));
    s.currentIsland = 'math';
    expect(byteAt(worldForBoot(s, make), 0, 0, 0)).toBe(blockToByte('number-stone'));
    expect(make).toHaveBeenLastCalledWith('math');
    s.world = { ...empty, blocks: '%%%not-base64' };
    expect(worldForBoot(s, make)).not.toBe(s.world);
  });

  it('reload (save → load through IndexedDB) reopens on the same island with both islands intact', async () => {
    vi.useRealTimers();
    const r = rig();
    r.world.setBlock(1, 1, 1, 'brick');
    await r.switchTo('math');
    r.world.setBlock(2, 1, 2, 'rail');
    r.fold.foldNow();
    const db = await openDb('dev');
    await saveState(db, structuredClone(r.store.get()));
    const loaded = await loadState(db);
    db.close();
    expect(loaded).not.toBeNull();
    expect(loaded!.currentIsland).toBe('math');
    expect(byteAt(loaded!.world, 2, 1, 2)).toBe(blockToByte('rail'));
    expect(byteAt(loaded!.parked.word!.world, 1, 1, 1)).toBe(blockToByte('brick'));
    // boot: the view loads the current island with its palette
    const r2 = rig(loaded!);
    expect(r2.world.island).toBe('math');
    await r2.switchTo('word');
    expect(byteAt(r2.store.get().world, 1, 1, 1)).toBe(blockToByte('brick'));
    expect(r2.makeWorld).not.toHaveBeenCalled();
  });
});
