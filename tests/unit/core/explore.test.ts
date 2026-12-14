import { describe, expect, it } from 'vitest';
import {
  approachReady, breakToDrop, collectDrops, countMiningRound, exploreOf, finishOreRound, inReach, markRingUsed, markWalked,
  maybeSpawnOre, NIGHT_APPROACH, ORE, oreCap, oreKindFor, oreRoundLoot, PICKUP, pruneExplore, REACH, skipTutorial,
  tutorialStep, type BlockProbe, type Cell, type OreSpot,
} from '../../../src/core/explore';
import { invCount } from '../../../src/core/economy';
import { createRng } from '../../../src/core/rng';
import { ALL_BIOME_IDS, todayKey } from '../../../src/core/state';
import type { BiomeId, BlockId, Rng, SaveState } from '../../../src/core/types';
import { DAY, NOW, state } from './fixtures';

/** A 16×8×16 island. */
function island(): SaveState {
  const s = state();
  s.world = { size: [16, 8, 16], blocks: '', avatar: { x: 0, z: 0 } };
  s.inventory = {};
  return s;
}

/** Fixed sequence rng: next() returns the given values in turn (then 0). */
function seq(...vals: number[]): Rng {
  let i = 0;
  const next = () => (i < vals.length ? (vals[i++] as number) : 0);
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)]!,
    shuffle: (arr) => arr.slice(),
  };
}

/** Flat ground surface: candidates are surface blocks at y = 2 (the ore goes on top, at y = 3). */
function grid(xs: number[], zs: number[]): Cell[] {
  const out: Cell[] = [];
  for (const x of xs) for (const z of zs) out.push({ x, y: 2, z });
  return out;
}

const avatarAt = (x: number, y: number, z: number) => ({ x: x + 0.5, y, z: z + 0.5 });

describe('explore: reach', () => {
  const me = avatarAt(5, 3, 5);
  it('includes (1,0), (1,1), (2,0), (2,1) and excludes (2,2)', () => {
    for (const [dx, dz] of [[1, 0], [1, 1], [2, 0], [2, 1], [0, 2], [-2, -1], [-1, 2]]) {
      expect(inReach(me, { x: 5 + dx!, y: 3, z: 5 + dz! }), `${dx},${dz}`).toBe(true);
    }
    for (const [dx, dz] of [[2, 2], [3, 0], [-2, 2], [0, 3]]) {
      expect(inReach(me, { x: 5 + dx!, y: 3, z: 5 + dz! }), `${dx},${dz}`).toBe(false);
    }
  });
  it('dy window is [-(down+1), up]', () => {
    expect(REACH).toEqual({ radius: 2.25, up: 2, down: 2 });
    expect(inReach(me, { x: 6, y: 3 + 2, z: 5 })).toBe(true);
    expect(inReach(me, { x: 6, y: 3 + 3, z: 5 })).toBe(false);
    expect(inReach(me, { x: 6, y: 3 - 3, z: 5 })).toBe(true);
    expect(inReach(me, { x: 6, y: 3 - 4, z: 5 })).toBe(false);
    // the block under the feet is in reach
    expect(inReach(me, { x: 5, y: 2, z: 5 })).toBe(true);
  });
});

describe('explore: breaking makes ground drops', () => {
  it('refuses the bottom layer', () => {
    const s = island();
    expect(breakToDrop(s, 'dirt', 3, 0, 3)).toBeNull();
    expect(exploreOf(s).drops).toEqual([]);
  });

  it('spawns one drop of the broken block at its cell, not in the inventory', () => {
    const s = island();
    const d = breakToDrop(s, 'stone', 3, 2, 4);
    expect(d).toEqual({ id: 1, item: 'stone', count: 1, x: 3, y: 2, z: 4 });
    expect(invCount(s, 'stone')).toBe(0);
    expect(exploreOf(s).drops).toHaveLength(1);
    expect(exploreOf(s).nextId).toBe(2);
  });

  it('refuses an ore spot cell (the caller starts the ore round), but a placed ore block breaks normally', () => {
    const s = island();
    exploreOf(s).ores.push({ id: 7, block: 'gold-ore', x: 4, y: 3, z: 4, day: todayKey(NOW) });
    expect(breakToDrop(s, 'gold-ore', 4, 3, 4)).toBeNull();
    expect(breakToDrop(s, 'gold-ore', 9, 3, 9)?.item).toBe('gold-ore');
  });

  it('past the cap of 24, the oldest drop merges into the inventory so nothing is lost', () => {
    const s = island();
    expect(PICKUP.maxGroundDrops).toBe(24);
    for (let i = 0; i < 24; i++) breakToDrop(s, i === 0 ? 'wood' : 'dirt', i % 16, 1, Math.floor(i / 16));
    expect(exploreOf(s).drops).toHaveLength(24);
    breakToDrop(s, 'sand', 5, 1, 5);
    const ex = exploreOf(s);
    expect(ex.drops).toHaveLength(24);
    expect(ex.drops.some((d) => d.item === 'wood')).toBe(false);
    expect(invCount(s, 'wood')).toBe(1);
    expect(ex.drops[ex.drops.length - 1]!.item).toBe('sand');
  });
});

describe('explore: collecting drops', () => {
  it('collects within 0.7 horizontally and |dy| ≤ 1.5, into the inventory', () => {
    const s = island();
    breakToDrop(s, 'stone', 3, 2, 3); // centre (3.5, 2, 3.5)
    breakToDrop(s, 'wood', 4, 2, 3);  // centre (4.5, 2, 3.5)
    breakToDrop(s, 'sand', 3, 5, 3);  // too high
    expect(collectDrops(s, { x: 3.5 + 0.69, y: 2, z: 3.5 }).map((d) => d.item).sort()).toEqual(['stone', 'wood']);
    expect(invCount(s, 'stone')).toBe(1);
    expect(invCount(s, 'wood')).toBe(1);
    expect(exploreOf(s).drops.map((d) => d.item)).toEqual(['sand']);
    expect(collectDrops(s, { x: 3.5, y: 3.4, z: 3.5 })).toEqual([]);
    expect(collectDrops(s, { x: 3.5, y: 3.5, z: 3.5 }).map((d) => d.item)).toEqual(['sand']);
  });
  it('a drop 0.71 away stays', () => {
    const s = island();
    breakToDrop(s, 'stone', 3, 2, 3);
    expect(collectDrops(s, { x: 3.5 + 0.71, y: 2, z: 3.5 })).toEqual([]);
    expect(exploreOf(s).drops).toHaveLength(1);
  });
  it('adds the whole stack count', () => {
    const s = island();
    exploreOf(s).drops.push({ id: 9, item: 'coal', count: 3, x: 1, y: 1, z: 1 });
    collectDrops(s, avatarAt(1, 1, 1));
    expect(invCount(s, 'coal')).toBe(3);
  });
});

describe('explore: ore spawning', () => {
  const cands = grid([2, 6, 10, 14], [2, 6, 10, 14]);
  function ready(unlocked = 1): SaveState {
    const s = island();
    s.biomes.unlocked = ALL_BIOME_IDS.slice(0, unlocked) as BiomeId[];
    return s;
  }

  it('cap grows with unlocked biomes: 1, 2, 2, 3, 3, 3', () => {
    expect(ORE.capByUnlocked).toEqual([1, 2, 2, 3, 3, 3]);
    expect([1, 2, 3, 4, 5, 6].map((n) => oreCap(ready(n)))).toEqual([1, 2, 2, 3, 3, 3]);
  });

  it('the first ever completed round guarantees an ore, placed on top of a candidate', () => {
    const s = ready();
    countMiningRound(s);
    const ore = maybeSpawnOre(s, cands, seq(0.99, 0, 0), NOW, 'round');
    expect(ore).not.toBeNull();
    expect(ore!.y).toBe(3);
    expect(ore!.day).toBe(todayKey(NOW));
    expect(exploreOf(s).ores).toEqual([ore]);
    expect(exploreOf(s).oreSpawnsToday).toBe(1);
  });

  it('later rounds spawn with chance 0.6', () => {
    const s = ready(3);
    countMiningRound(s);
    countMiningRound(s);
    expect(maybeSpawnOre(s, cands, seq(0.61), NOW, 'round')).toBeNull();
    expect(maybeSpawnOre(s, cands, seq(0.59, 0, 0), NOW, 'round')).not.toBeNull();
    expect(ORE.spawnChanceAfterRound).toBe(0.6);
  });

  it('respects the cap', () => {
    const s = ready(1);
    countMiningRound(s);
    expect(maybeSpawnOre(s, cands, seq(0, 0, 0), NOW, 'round')).not.toBeNull();
    countMiningRound(s);
    expect(maybeSpawnOre(s, cands, seq(0, 0.5, 0), NOW, 'round')).toBeNull();
  });

  it('at most 4 spawns per day; the count resets on a new day', () => {
    const s = ready(6);
    countMiningRound(s);
    countMiningRound(s);
    let n = 0;
    for (let i = 0; i < 10; i++) {
      const ore = maybeSpawnOre(s, cands, createRng(i + 1), NOW, 'round');
      if (ore) { n++; exploreOf(s).ores = []; } // the child mined it
    }
    expect(n).toBe(ORE.maxSpawnsPerDay);
    expect(maybeSpawnOre(s, cands, seq(0, 0, 0), NOW + DAY, 'round')).not.toBeNull();
    expect(exploreOf(s).oreSpawnsToday).toBe(1);
    expect(exploreOf(s).oreDay).toBe(todayKey(NOW + DAY));
  });

  it('daily: one guaranteed ore on the first mount of a day, none before the first round ever', () => {
    const s = ready(3);
    expect(maybeSpawnOre(s, cands, seq(0, 0), NOW, 'daily')).toBeNull(); // brand-new player meets ores after ⛏
    countMiningRound(s);
    expect(maybeSpawnOre(s, cands, seq(0.99, 0, 0), NOW, 'daily')).not.toBeNull();
    expect(maybeSpawnOre(s, cands, seq(0, 0.5, 0), NOW, 'daily')).toBeNull(); // already had one today
    expect(maybeSpawnOre(s, cands, seq(0.99, 0.5, 0), NOW + DAY, 'daily')).not.toBeNull();
  });

  it('keeps 3 from the avatar and 3 from other ores', () => {
    const s = ready(6);
    countMiningRound(s);
    s.world.avatar = { x: 2, z: 2 };
    const near: Cell[] = [{ x: 2, y: 2, z: 2 }, { x: 4, y: 2, z: 3 }, { x: 8, y: 2, z: 8 }];
    const ore = maybeSpawnOre(s, near, seq(0, 0, 0), NOW, 'round');
    expect(ore).toMatchObject({ x: 8, z: 8 });
    countMiningRound(s);
    const close: Cell[] = [{ x: 10, y: 2, z: 8 }, { x: 2, y: 2, z: 2 }];
    expect(maybeSpawnOre(s, close, seq(0, 0, 0), NOW, 'round')).toBeNull();
    // an explicit live avatar position overrides the saved one
    expect(maybeSpawnOre(s, [{ x: 2, y: 2, z: 2 }], seq(0, 0, 0), NOW, 'round', { x: 14.5, z: 14.5 })).not.toBeNull();
  });

  it('no candidates → null, and nothing is consumed', () => {
    const s = ready();
    countMiningRound(s);
    expect(maybeSpawnOre(s, [], seq(0), NOW, 'round')).toBeNull();
    expect(exploreOf(s).oreSpawnsToday).toBe(0);
  });

  it('only a completed ⛏ round counts', () => {
    const s = ready();
    countMiningRound(s);
    countMiningRound(s);
    expect(exploreOf(s).miningRoundsDone).toBe(2);
  });
});

describe('explore: ore kinds by biome', () => {
  function sample(biome: BiomeId): Record<string, number> {
    const s = island();
    s.biomes.current = biome;
    const rng = createRng(42);
    const out: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) { const k = oreKindFor(s, rng); out[k] = (out[k] ?? 0) + 1; }
    return out;
  }
  it('meadow never yields gold or diamond; about 3:1 coal to iron', () => {
    const m = sample('meadow');
    expect(m['gold-ore']).toBeUndefined();
    expect(m['diamond-ore']).toBeUndefined();
    expect(m['coal-ore']! / 4000).toBeGreaterThan(0.7);
    expect(m['coal-ore']! / 4000).toBeLessThan(0.8);
  });
  it('diamond only from the mountains on; coal ends after the desert', () => {
    expect(sample('forest')['diamond-ore']).toBeUndefined();
    expect(sample('desert')['diamond-ore']).toBeUndefined();
    expect(sample('mountains')['diamond-ore']).toBeGreaterThan(0);
    expect(sample('mountains')['coal-ore']).toBeUndefined();
    const fire = sample('fire');
    expect(fire['diamond-ore']! / 4000).toBeGreaterThan(0.3);
    expect(fire['diamond-ore']! / 4000).toBeLessThan(0.4);
  });
  it('the weight table covers every biome', () => {
    for (const b of ALL_BIOME_IDS) expect(Object.keys(ORE.weights[b]).length).toBeGreaterThan(0);
  });
});

describe('explore: ore round loot', () => {
  const ore = (block: OreSpot['block']): OreSpot => ({ id: 1, block, x: 3, y: 3, z: 3, day: todayKey(NOW) });
  const total = (drops: { id: string; count: number }[], id: string) => drops.filter((d) => d.id === id).reduce((a, d) => a + d.count, 0);

  it('per correct answer: coal 2, iron 1, gold 1', () => {
    const s = island();
    expect(oreRoundLoot(ore('coal-ore'), 2, s, seq())).toEqual([{ id: 'coal', count: 4 }]);
    expect(oreRoundLoot(ore('iron-ore'), 1, s, seq())).toEqual([{ id: 'iron', count: 1 }]);
    expect(oreRoundLoot(ore('gold-ore'), 2, s, seq())).toEqual([{ id: 'gold', count: 2 }]);
    expect(oreRoundLoot(ore('gold-ore'), 0, s, seq())).toEqual([]);
  });
  it('diamond ore: a diamond at 0.5, else 1 gold', () => {
    const s = island();
    const loot = oreRoundLoot(ore('diamond-ore'), 2, s, seq(0.4, 0.6));
    expect(total(loot, 'diamond')).toBe(1);
    expect(total(loot, 'gold')).toBe(1);
  });
  it('a perfect 3/3 gives +1 of the material', () => {
    const s = island();
    expect(ORE.roundSize).toBe(3);
    expect(oreRoundLoot(ore('coal-ore'), 3, s, seq())).toEqual([{ id: 'coal', count: 7 }]);
    expect(oreRoundLoot(ore('iron-ore'), 3, s, seq())).toEqual([{ id: 'iron', count: 4 }]);
    expect(total(oreRoundLoot(ore('diamond-ore'), 3, s, seq(0.9, 0.9, 0.9)), 'diamond')).toBe(1);
  });
  it('the pickaxe adds +1 per stack', () => {
    const s = island();
    s.inventory = { pickaxe: 1 };
    expect(oreRoundLoot(ore('iron-ore'), 2, s, seq())).toEqual([{ id: 'iron', count: 3 }]);
    const loot = oreRoundLoot(ore('diamond-ore'), 2, s, seq(0.4, 0.6));
    expect(total(loot, 'diamond')).toBe(2);
    expect(total(loot, 'gold')).toBe(2);
    expect(oreRoundLoot(ore('iron-ore'), 0, s, seq())).toEqual([]);
  });
});

describe('explore: finishing an ore round', () => {
  function withOre(): SaveState {
    const s = island();
    exploreOf(s).ores.push({ id: 5, block: 'iron-ore', x: 6, y: 3, z: 6, day: todayKey(NOW) });
    exploreOf(s).nextId = 6;
    return s;
  }
  const air: BlockProbe = () => null;

  it('≥ 1 correct: the ore is removed and the loot lies on the ground at and around the ore', () => {
    const s = withOre();
    const drops = finishOreRound(s, 5, 2, [{ id: 'iron', count: 2 }, { id: 'coal', count: 1 }], air);
    const ex = exploreOf(s);
    expect(ex.ores).toEqual([]);
    expect(drops.length).toBeGreaterThanOrEqual(2);
    expect(ex.drops).toEqual(drops);
    const sum = (id: string) => drops.filter((d) => d.item === id).reduce((a, d) => a + d.count, 0);
    expect(sum('iron')).toBe(2);
    expect(sum('coal')).toBe(1);
    for (const d of drops) {
      expect(d.y).toBe(3);
      expect(Math.abs(d.x - 6) + Math.abs(d.z - 6)).toBeLessThanOrEqual(1);
    }
    expect(drops[0]).toMatchObject({ x: 6, z: 6 });
    expect(invCount(s, 'iron')).toBe(0);
  });

  it('splits a stack into a few pieces so a pile pops, but never more pieces than items', () => {
    const s = withOre();
    const drops = finishOreRound(s, 5, 3, [{ id: 'coal', count: 7 }], air);
    expect(drops.length).toBe(3);
    expect(drops.reduce((a, d) => a + d.count, 0)).toBe(7);
    const t = withOre();
    expect(finishOreRound(t, 5, 1, [{ id: 'iron', count: 1 }], air)).toHaveLength(1);
  });

  it('without a probe, or next to solid blocks, all loot stays in the ore cell', () => {
    const s = withOre();
    const solid: BlockProbe = (x, _y, z) => (x === 6 && z === 6 ? null : 'stone');
    const drops = finishOreRound(s, 5, 3, [{ id: 'coal', count: 7 }], solid);
    for (const d of drops) expect(d).toMatchObject({ x: 6, y: 3, z: 6 });
    const t = withOre();
    for (const d of finishOreRound(t, 5, 3, [{ id: 'coal', count: 7 }])) expect(d).toMatchObject({ x: 6, y: 3, z: 6 });
  });

  it('0 correct: the ore stays for another try, no drops', () => {
    const s = withOre();
    expect(finishOreRound(s, 5, 0, [], air)).toEqual([]);
    expect(exploreOf(s).ores).toHaveLength(1);
  });

  it('an unknown ore id does nothing', () => {
    const s = withOre();
    expect(finishOreRound(s, 99, 3, [{ id: 'iron', count: 3 }], air)).toEqual([]);
    expect(exploreOf(s).ores).toHaveLength(1);
  });
});

describe('explore: pruneExplore', () => {
  it('drops ores whose voxel changed; lifts buried drops; merges out-of-bounds drops into the inventory', () => {
    const s = island();
    const ex = exploreOf(s);
    ex.ores.push({ id: 1, block: 'coal-ore', x: 2, y: 3, z: 2, day: '2026-12-13' }, { id: 2, block: 'gold-ore', x: 8, y: 3, z: 8, day: '2026-12-13' });
    ex.drops.push(
      { id: 3, item: 'dirt', count: 1, x: 4, y: 2, z: 4 },   // buried: (4,2,4) and (4,3,4) solid
      { id: 4, item: 'wood', count: 2, x: 40, y: 2, z: 4 },  // out of bounds
      { id: 5, item: 'sand', count: 1, x: 5, y: 3, z: 5 },   // fine
      { id: 6, item: 'stone', count: 1, x: 9, y: 2, z: 9 },  // buried all the way up
    );
    const world: Record<string, BlockId> = { '2,3,2': 'coal-ore', '8,3,8': 'stone', '4,2,4': 'dirt', '4,3,4': 'dirt', '5,2,5': 'sand' }; // (5,2,5) is the ground under the fine drop
    for (let y = 2; y < 8; y++) world[`9,${y},9`] = 'stone';
    const probe: BlockProbe = (x, y, z) => world[`${x},${y},${z}`] ?? null;
    const r = pruneExplore(s, probe);
    expect(ex.ores.map((o) => o.id)).toEqual([1]);
    expect(ex.drops.find((d) => d.id === 3)).toMatchObject({ x: 4, y: 4, z: 4 });
    expect(ex.drops.find((d) => d.id === 5)).toMatchObject({ x: 5, y: 3, z: 5 });
    expect(ex.drops.some((d) => d.id === 4 || d.id === 6)).toBe(false);
    expect(invCount(s, 'wood')).toBe(2);
    expect(invCount(s, 'stone')).toBe(1);
    expect(r).toEqual({ oresRemoved: 1, dropsMoved: 1, dropsMerged: 2 });
  });
});

describe('explore: tutorial', () => {
  it('walk, then ring, then done; skip ends it', () => {
    const s = island();
    expect(tutorialStep(s)).toBe('walk');
    markRingUsed(s);
    expect(tutorialStep(s)).toBe('walk');
    markWalked(s);
    expect(tutorialStep(s)).toBeNull();
    const t = island();
    markWalked(t);
    expect(tutorialStep(t)).toBe('ring');
    skipTutorial(t);
    expect(tutorialStep(t)).toBeNull();
  });
});

describe('explore: night approach', () => {
  it('numbers and the grace / cooldown gate', () => {
    expect(NIGHT_APPROACH).toEqual({ speed: 0.35, contactDist: 1.3, graceMs: 8000, cooldownMs: 15000, movers: 1 });
    expect(approachReady(NOW + 7999, NOW, null)).toBe(false);
    expect(approachReady(NOW + 8000, NOW, null)).toBe(true);
    expect(approachReady(NOW + 20_000, NOW, NOW + 10_000)).toBe(false);
    expect(approachReady(NOW + 25_000, NOW, NOW + 10_000)).toBe(true);
  });
});

describe('explore: saves made before explore existed', () => {
  it('exploreOf fills the default', () => {
    const s = island() as Partial<SaveState>;
    delete s.explore;
    expect(exploreOf(s as SaveState)).toEqual({
      drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0,
      tutorial: { walk: false, ring: false, skipped: false },
    });
  });
  it('a new game starts with the explore default', () => {
    expect((state() as SaveState & { explore?: unknown }).explore).toEqual({
      drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0,
      tutorial: { walk: false, ring: false, skipped: false },
    });
  });
});

describe('pruneExplore gravity (review finding)', () => {
  it('a drop in the air falls onto the ground below it', async () => {
    const { pruneExplore, exploreOf } = await import('../../../src/core/explore');
    const { createInitialState } = await import('../../../src/core/state');
    const { generateIsland } = await import('../../../src/world/gen');
    const s = createInitialState(0, generateIsland(1));
    exploreOf(s).drops = [{ x: 5, y: 9, z: 5, item: 'wood', count: 1 } as never];
    // solid ground up to y=3 in this column, air above
    const probe = (x: number, y: number, z: number) => (x === 5 && z === 5 && y <= 3 ? 'dirt' : null);
    pruneExplore(s, probe as never);
    expect(exploreOf(s).drops[0]!.y).toBe(4);
  });
});
