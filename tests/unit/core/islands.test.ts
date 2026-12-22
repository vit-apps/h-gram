import { describe, expect, it } from 'vitest';
import {
  MATH_WELCOME_CHEST, createIslandState, hasMathProgress, isMathItemId, isWordItemId, islandOf, switchIsland,
} from '../../../src/core/islands';
import { createInitialState } from '../../../src/core/state';
import { createRng } from '../../../src/core/rng';
import { ISLAND_KEYS } from '../../../src/core/types';
import type { IslandId, IslandState, SaveState, WorldSave } from '../../../src/core/types';
import { NOW, WORLD } from './fixtures';

const MATH_WORLD: WorldSave = { size: [2, 2, 2], blocks: 'AAAAAAAAAAA=', avatar: { x: 1, z: 1 } };
const mathWorld = () => structuredClone(MATH_WORLD);

/** Shared (not per island) top-level fields of SaveState. */
const SHARED_KEYS = [
  'profile', 'hearts', 'xp', 'inventory', 'progress', 'skins', 'achievements', 'stats', 'settings',
  'parentLists', 'timers', 'heartPoints', 'createdAt', 'version',
] as const satisfies readonly (keyof SaveState)[];

function fresh(): SaveState {
  return createInitialState(NOW, structuredClone(WORLD));
}

/** A word island that looks played: blocks, an active night, drops, a pending event offer. */
function played(): SaveState {
  const s = fresh();
  s.world = { size: [4, 4, 4], blocks: 'AQIDBAUG', avatar: { x: 3, z: 2 } };
  s.biomes = { unlocked: ['meadow', 'forest'], current: 'forest', bossesBeaten: ['meadow'] };
  s.night = { active: true, mobs: ['w-a', 'w-b'], lastNightDay: '2026-12-20', pendingMisses: ['w-c'], fast: ['w-b'] };
  s.events = { lastDailyDay: '2026-12-20', pending: [{ kind: 'crossword', source: 'daily', day: '2026-12-20', seed: 42 }], done: { crossword: 2 } };
  s.explore.drops = [{ id: 1, item: 'wood', count: 3, x: 1, y: 2, z: 3 }];
  s.explore.nextId = 2;
  s.explore.miningRoundsDone = 7;
  s.progress['w-a'] = { level: 2, box: 1, due: NOW, streak: 0, seen: 4, correct: 3, wrong: 1, lastSeen: NOW };
  s.inventory = { dirt: 5, wood: 2, emerald: 1 };
  s.hearts = 3;
  s.xp = 120;
  s.heartPoints = 6;
  return s;
}

function islandFields(s: SaveState): IslandState {
  return Object.fromEntries(ISLAND_KEYS.map((k) => [k, s[k]])) as unknown as IslandState;
}

describe('ISLAND_KEYS', () => {
  it('names exactly the per-island fields', () => {
    expect([...ISLAND_KEYS].sort()).toEqual(['biomes', 'events', 'explore', 'night', 'orderDay', 'world']);
  });
});

describe('createIslandState', () => {
  it('word: meadow open, nothing beaten, quiet night, default events and explore', () => {
    const w = createIslandState('word', mathWorld());
    expect(w.biomes).toEqual({ unlocked: ['meadow'], current: 'meadow', bossesBeaten: [] });
    expect(w.night).toEqual({ active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] });
    expect(w.events).toEqual({ lastDailyDay: null, pending: [], done: {} });
    expect(w.explore.drops).toEqual([]);
    expect(w.explore.ores).toEqual([]);
    expect(w.explore.miningRoundsDone).toBe(0);
    expect(w.explore.tutorial).toEqual({ walk: false, ring: false, skipped: false });
    expect(w.orderDay).toBeNull();
    expect(w.world).toEqual(MATH_WORLD);
  });

  it('math: quarry open and current, nothing beaten', () => {
    const m = createIslandState('math', mathWorld());
    expect(m.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] });
    expect(m.night.fast).toEqual([]);
    expect(m.orderDay).toBeNull();
  });

  it('word matches the per-island part of a brand-new game (createInitialState)', () => {
    const s = fresh();
    expect(createIslandState('word', structuredClone(WORLD))).toEqual(islandFields(s));
  });

  it('returns fresh objects every call (no shared mutable defaults)', () => {
    const a = createIslandState('math', mathWorld());
    const b = createIslandState('math', mathWorld());
    a.biomes.unlocked.push('canyon');
    a.night.mobs.push('f-2x3');
    a.explore.drops.push({ id: 1, item: 'wood', count: 1, x: 0, y: 0, z: 0 });
    a.events.pending.push({ kind: 'crossword', source: 'daily', day: 'x', seed: 1 });
    expect(b.biomes.unlocked).toEqual(['quarry']);
    expect(b.night.mobs).toEqual([]);
    expect(b.explore.drops).toEqual([]);
    expect(b.events.pending).toEqual([]);
  });
});

describe('islandOf', () => {
  it('returns live references for the current island', () => {
    const s = played();
    const w = islandOf(s, 'word')!;
    expect(w).not.toBeNull();
    for (const k of ISLAND_KEYS) expect(w[k]).toBe(s[k]);
    // a mutation through the returned refs is a mutation of the state
    w.night.mobs.push('w-z');
    expect(s.night.mobs).toContain('w-z');
  });

  it('returns null for a never-visited island', () => {
    expect(islandOf(fresh(), 'math')).toBeNull();
  });

  it('returns the parked copy for the other island', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    const w = islandOf(s, 'word')!;
    expect(w).toBe(s.parked.word);
    expect(w.night.mobs).toEqual(['w-a', 'w-b']);
    const m = islandOf(s, 'math')!;
    expect(m.world).toBe(s.world);
    expect(m.biomes.current).toBe('quarry');
  });

  it('a parked island is not affected by edits to the current one', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    s.night.mobs.push('f-2x5');
    s.biomes.unlocked.push('canyon');
    s.explore.miningRoundsDone = 99;
    const w = islandOf(s, 'word')!;
    expect(w.night.mobs).toEqual(['w-a', 'w-b']);
    expect(w.biomes.unlocked).toEqual(['meadow', 'forest']);
    expect(w.explore.miningRoundsDone).toBe(7);
  });
});

describe('switchIsland', () => {
  it('first visit to math: created, generated world, quarry, welcome chest added to the shared inventory', () => {
    const s = played();
    let calls = 0;
    const r = switchIsland(s, 'math', () => { calls++; return mathWorld(); });
    expect(r).toEqual({ created: true });
    expect(calls).toBe(1);
    expect(s.currentIsland).toBe('math');
    expect(s.world).toEqual(MATH_WORLD);
    expect(s.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] });
    expect(s.night).toEqual({ active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] });
    expect(s.inventory).toEqual({
      dirt: 5, wood: 2 + (MATH_WELCOME_CHEST.wood ?? 0), emerald: 1,
      'number-stone': 6, terracotta: 4, torch: 1,
    });
  });

  it('the welcome chest is the gameplay §7.6 contents', () => {
    expect(MATH_WELCOME_CHEST).toEqual({ 'number-stone': 6, terracotta: 4, wood: 2, torch: 1 });
  });

  it('word → math → word restores the identical word fields (deep equal and same references)', () => {
    const s = played();
    const before = structuredClone(islandFields(s));
    const refs = islandFields(s);
    switchIsland(s, 'math', mathWorld);
    const r = switchIsland(s, 'word', () => { throw new Error('word island must not be regenerated'); });
    expect(r).toEqual({ created: false });
    expect(s.currentIsland).toBe('word');
    expect(islandFields(s)).toEqual(before);
    for (const k of ISLAND_KEYS) {
      if (typeof refs[k] === 'object' && refs[k] !== null) expect(s[k]).toBe(refs[k]);
    }
  });

  it('math state survives a round trip too (blocks, night, misses, biomes)', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    s.world = { ...s.world, blocks: 'BwcHBwcHBwc=' };
    s.night.pendingMisses.push('m-add.1', 'f-2x5');
    s.biomes.unlocked.push('canyon');
    s.orderDay = '2026-12-21';
    const mathBefore = structuredClone(islandFields(s));
    switchIsland(s, 'word', mathWorld);
    switchIsland(s, 'math', () => { throw new Error('math island must not be regenerated'); });
    expect(islandFields(s)).toEqual(mathBefore);
  });

  it('created is true only once, and the welcome chest is added only once', () => {
    const s = played();
    let made = 0;
    const make = () => { made++; return mathWorld(); };
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++) {
      results.push(switchIsland(s, 'math', make).created);
      results.push(switchIsland(s, 'word', make).created);
    }
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results[0]).toBe(true);
    expect(made).toBe(1);
    expect(s.inventory['number-stone']).toBe(6);
    expect(s.inventory.terracotta).toBe(4);
  });

  it('no welcome chest when math progress already exists (a parked math island migrate() had to drop)', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    s.progress['m-add.1'] = { level: 1, box: 0, due: 0, streak: 1, seen: 1, correct: 1, wrong: 0, lastSeen: 0 };
    switchIsland(s, 'word', mathWorld);
    delete s.parked.math; // migrate() dropped an unrepairable parked math island
    const inv = structuredClone(s.inventory);
    const r = switchIsland(s, 'math', mathWorld);
    expect(r.created).toBe(true); // the island regrows
    expect(s.biomes.current).toBe('quarry');
    expect(s.inventory).toEqual(inv); // but the chest is not given again
  });

  it('a math fact (f-) in progress also blocks the chest', () => {
    const s = played();
    s.progress['f-2x5'] = { level: 0, box: 0, due: 0, streak: 0, seen: 1, correct: 0, wrong: 1, lastSeen: 0 };
    const inv = structuredClone(s.inventory);
    expect(switchIsland(s, 'math', mathWorld).created).toBe(true);
    expect(s.inventory).toEqual(inv);
  });

  it('word, sentence and parent-list progress does not block the chest', () => {
    const s = played();
    const p = { level: 0, box: 0, due: 0, streak: 0, seen: 1, correct: 1, wrong: 0, lastSeen: 0 };
    s.progress['w-x'] = { ...p };
    s.progress['s-y'] = { ...p };
    s.progress['p-z'] = { ...p };
    switchIsland(s, 'math', mathWorld);
    expect(s.inventory['number-stone']).toBe(6);
    expect(s.inventory.torch).toBe(1);
  });

  it('hasMathProgress: true only for m-/f- ids', () => {
    const s = fresh();
    expect(hasMathProgress(s)).toBe(false);
    s.progress['w-a'] = { level: 0, box: 0, due: 0, streak: 0, seen: 0, correct: 0, wrong: 0, lastSeen: 0 };
    expect(hasMathProgress(s)).toBe(false);
    s.progress['m-sub.2'] = { level: 0, box: 0, due: 0, streak: 0, seen: 0, correct: 0, wrong: 0, lastSeen: 0 };
    expect(hasMathProgress(s)).toBe(true);
  });

  it('switching to the island you are on is a no-op', () => {
    const s = played();
    const before = structuredClone(s);
    let calls = 0;
    expect(switchIsland(s, 'word', () => { calls++; return mathWorld(); })).toEqual({ created: false });
    expect(calls).toBe(0);
    expect(s).toEqual(before);
    switchIsland(s, 'math', mathWorld);
    const onMath = structuredClone(s);
    expect(switchIsland(s, 'math', mathWorld)).toEqual({ created: false });
    expect(s).toEqual(onMath);
  });

  it('never sets parked[currentIsland]', () => {
    const s = played();
    expect(s.parked).toEqual({});
    switchIsland(s, 'math', mathWorld);
    expect(s.parked.math).toBeUndefined();
    expect(Object.keys(s.parked)).toEqual(['word']);
    switchIsland(s, 'word', mathWorld);
    expect(s.parked.word).toBeUndefined();
    expect(Object.keys(s.parked)).toEqual(['math']);
  });

  it('a first visit to the word island (from a math-only state) creates it without a chest', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    delete s.parked.word; // e.g. a parked island migrate() had to drop
    const inv = structuredClone(s.inventory);
    const r = switchIsland(s, 'word', () => structuredClone(WORLD));
    expect(r.created).toBe(true);
    expect(s.biomes.current).toBe('meadow');
    expect(s.inventory).toEqual(inv);
  });

  it('a throwing world generator leaves the state untouched (atomic)', () => {
    const s = played();
    const before = structuredClone(s);
    expect(() => switchIsland(s, 'math', () => { throw new Error('gen failed'); })).toThrow('gen failed');
    expect(s).toEqual(before);
  });

  it('the state stays structured-cloneable (IndexedDB) after switches', () => {
    const s = played();
    switchIsland(s, 'math', mathWorld);
    switchIsland(s, 'word', mathWorld);
    const c = structuredClone(s);
    expect(c).toEqual(s);
  });

  it('property: 200 random switch/edit sequences keep shared fields shared and islands separate', () => {
    const rng = createRng(20261221);
    const islands: IslandId[] = ['word', 'math'];
    for (let run = 0; run < 200; run++) {
      const s = played();
      const sharedRefs = Object.fromEntries(SHARED_KEYS.map((k) => [k, s[k]]));
      // model: what each island's night mobs and mining-round count should be
      const model: Record<IslandId, { mobs: string[]; rounds: number; blocks: string } | null> = {
        word: { mobs: [...s.night.mobs], rounds: s.explore.miningRoundsDone, blocks: s.world.blocks },
        math: null,
      };
      let xp = s.xp;
      let hearts = s.hearts;
      let chests = 0;
      const steps = rng.int(1, 25);
      for (let i = 0; i < steps; i++) {
        const op = rng.int(0, 5);
        if (op <= 1) {
          const to = rng.pick(islands);
          const expectCreated = s.currentIsland !== to && model[to] === null;
          // the chest needs a first math visit AND no math progress yet
          const expectChest = expectCreated && to === 'math' && !Object.keys(s.progress).some(isMathItemId);
          const stonesBefore = s.inventory['number-stone'] ?? 0;
          const r = switchIsland(s, to, mathWorld);
          expect(r.created).toBe(expectCreated);
          expect((s.inventory['number-stone'] ?? 0) - stonesBefore).toBe(expectChest ? 6 : 0);
          if (expectChest) chests++;
          if (r.created) {
            model[to] = { mobs: [], rounds: 0, blocks: s.world.blocks };
          }
          expect(s.currentIsland).toBe(to);
        } else if (op === 2) {
          const id = `${s.currentIsland === 'word' ? 'w' : 'f'}-${run}-${i}`;
          s.night.mobs.push(id);
          model[s.currentIsland]!.mobs.push(id);
        } else if (op === 3) {
          s.explore.miningRoundsDone++;
          model[s.currentIsland]!.rounds++;
        } else if (op === 4) {
          // the app folds world.save() into state.world: a new object
          const blocks = `${s.currentIsland}${run}${i}`;
          s.world = { ...s.world, blocks };
          model[s.currentIsland]!.blocks = blocks;
        } else {
          xp += 2; s.xp = xp;
          hearts = Math.max(0, hearts - 1); s.hearts = hearts;
          s.progress[`m-add.${i}`] = { level: 1, box: 0, due: 0, streak: 1, seen: 1, correct: 1, wrong: 0, lastSeen: 0 };
        }
        // invariants after every step
        expect(s.parked[s.currentIsland]).toBeUndefined();
        for (const k of SHARED_KEYS) {
          if (typeof sharedRefs[k] === 'object') expect(s[k]).toBe(sharedRefs[k]);
        }
        expect(s.xp).toBe(xp);
        expect(s.hearts).toBe(hearts);
        for (const id of islands) {
          const want = model[id];
          const got = islandOf(s, id);
          if (want === null) { expect(got).toBeNull(); continue; }
          expect(got).not.toBeNull();
          expect(got!.night.mobs).toEqual(want.mobs);
          expect(got!.explore.miningRoundsDone).toBe(want.rounds);
          expect(got!.world.blocks).toBe(want.blocks);
        }
      }
      expect(chests).toBeLessThanOrEqual(1);
      expect(s.inventory['number-stone'] ?? 0).toBe(chests * 6);
    }
  });
});

describe('item id partitions', () => {
  it('math ids: m- level items and f- facts', () => {
    for (const id of ['m-add.1', 'm-fadd.3', 'f-3x7', 'f-10x2']) {
      expect(isMathItemId(id)).toBe(true);
      expect(isWordItemId(id)).toBe(false);
    }
  });

  it('word ids: w- words, s- sentences, p- parent items', () => {
    for (const id of ['w-shulchan', 's-run', 'p-list1-3']) {
      expect(isWordItemId(id)).toBe(true);
      expect(isMathItemId(id)).toBe(false);
    }
  });

  it('neither: empty, unprefixed, or look-alikes without the dash', () => {
    for (const id of ['', 'm', 'madd.1', 'fact', 'word', 'x-1', 'M-add.1']) {
      expect(isMathItemId(id)).toBe(false);
      expect(isWordItemId(id)).toBe(false);
    }
  });
});
