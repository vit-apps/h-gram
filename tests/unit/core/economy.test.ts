import { describe, expect, it } from 'vitest';
import {
  addInv, applyDrops, breakBlock, canCraft, craftExerciseType, invCount, itemTier, mobDrop, payRecipe, perfectRoundBonus,
  placeBlock, rollDrop, takeInv, tradeableBlocks, tradeEmeraldForBlocks, tradeEmeraldsForSkin, xpLevel,
} from '../../../src/core/economy';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { ALL_BIOME_IDS } from '../../../src/core/state';
import type { Grade, InventoryId, SaveState } from '../../../src/core/types';
import { BIOMES, NOW, RECIPES, state, word } from './fixtures';

function empty(): SaveState {
  const s = state();
  s.inventory = {};
  s.biomes.unlocked = [...ALL_BIOME_IDS];
  return s;
}

const at = (grade: Grade, level: number) => ({ item: word('w', 'בית', { grade }), p: { ...newProgress(NOW), level } });

function sample(grade: Grade, level: number, s: SaveState, n = 2000) {
  const { item, p } = at(grade, level);
  const rng = createRng(7);
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) for (const d of rollDrop(item, p, s, rng)) counts[d.id] = (counts[d.id] ?? 0) + d.count;
  return counts;
}

describe('economy: inventory', () => {
  it('addInv / takeInv', () => {
    const s = empty();
    addInv(s, 'wood', 3);
    expect(invCount(s, 'wood')).toBe(3);
    expect(takeInv(s, 'wood', 4)).toBe(false);
    expect(invCount(s, 'wood')).toBe(3);
    expect(takeInv(s, 'wood', 3)).toBe(true);
    expect(invCount(s, 'wood')).toBe(0);
    addInv(s, 'wood', 0);
    addInv(s, 'wood', -2);
    expect(invCount(s, 'wood')).toBe(0);
  });
});

describe('economy: crafting', () => {
  it('every recipe can be paid when affordable and canCraft is false otherwise', () => {
    for (const r of RECIPES) {
      const s = empty();
      expect(canCraft(s, r), r.id).toBe(false);
      for (const [id, n] of Object.entries(r.cost)) addInv(s, id as InventoryId, n!);
      expect(canCraft(s, r), r.id).toBe(true);
      const before = invCount(s, r.id);
      payRecipe(s, r);
      for (const [id] of Object.entries(r.cost)) {
        if (id !== r.id) expect(invCount(s, id as InventoryId), `${r.id} pays ${id}`).toBe(0);
      }
      expect(invCount(s, r.id)).toBe(before + r.yields);
      // one short of any cost item → can't craft
      for (const [id, n] of Object.entries(r.cost)) {
        const t = empty();
        for (const [id2, n2] of Object.entries(r.cost)) addInv(t, id2 as InventoryId, n2!);
        takeInv(t, id as InventoryId, 1);
        expect(canCraft(t, r), `${r.id} short of ${id} (${n})`).toBe(false);
        payRecipe(t, r); // no-op
        expect(invCount(t, r.id)).toBe(0);
      }
    }
  });

  it('a recipe of a locked biome cannot be crafted', () => {
    const s = empty();
    s.biomes.unlocked = ['meadow'];
    const chest = RECIPES.find((r) => r.id === 'chest')!;
    addInv(s, 'planks', 8);
    expect(canCraft(s, chest)).toBe(false);
  });

  it('craft exercise is hear-tiles below level 4, hear-type from 4', () => {
    expect(craftExerciseType()).toBe('hear-tiles');
    expect(craftExerciseType({ ...newProgress(NOW), level: 3 })).toBe('hear-tiles');
    expect(craftExerciseType({ ...newProgress(NOW), level: 4 })).toBe('hear-type');
  });
});

describe('economy: drops', () => {
  it('tier = gradeIndex + floor(level/2)', () => {
    expect(itemTier({ grade: 2 }, { level: 0 })).toBe(0);
    expect(itemTier({ grade: 2 }, { level: 5 })).toBe(2);
    expect(itemTier({ grade: 4 }, { level: 3 })).toBe(3);
    expect(itemTier({ grade: 5 }, { level: 5 })).toBe(5);
  });

  it('tier 0–1: common block of the current biome ×3', () => {
    const s = empty();
    const rng = createRng(1);
    const { item, p } = at(2, 0);
    for (let i = 0; i < 200; i++) {
      const d = rollDrop(item, p, s, rng);
      expect(['grass', 'dirt', 'wood', 'flower', 'leaves']).toContain(d[0]!.id);
      expect(d[0]!.count).toBe(3);
      for (const extra of d.slice(1)) expect(['stick', 'string']).toContain(extra.id);
    }
    s.biomes.current = 'desert';
    const desert = sample(2, 0, s, 300);
    expect(Object.keys(desert).every((k) => ['sand', 'sandstone', 'cactus', 'wood', 'stick'].includes(k))).toBe(true);
  });

  it('tier 2: stone/planks ×2 plus ~30% coal', () => {
    const c = sample(2, 4, empty());
    expect(Object.keys(c).sort()).toEqual(['coal', 'planks', 'stone']);
    expect((c.stone! + c.planks!) / 2).toBe(2000);
    expect(c.coal! / 2000).toBeGreaterThan(0.25);
    expect(c.coal! / 2000).toBeLessThan(0.35);
  });

  it('tier 3: iron 40% else stone ×2; tier 4: gold 40% else iron; tier 5: diamond 25% else gold', () => {
    const t3 = sample(3, 4, empty());
    expect(Object.keys(t3).sort()).toEqual(['iron', 'stone']);
    expect(t3.iron! / 2000).toBeGreaterThan(0.35);
    expect(t3.iron! / 2000).toBeLessThan(0.45);
    const t4 = sample(4, 4, empty());
    expect(Object.keys(t4).sort()).toEqual(['gold', 'iron']);
    expect(t4.gold! / 2000).toBeGreaterThan(0.35);
    expect(t4.gold! / 2000).toBeLessThan(0.45);
    const t5 = sample(5, 4, empty());
    expect(Object.keys(t5).sort()).toEqual(['diamond', 'gold']);
    expect(t5.diamond! / 2000).toBeGreaterThan(0.2);
    expect(t5.diamond! / 2000).toBeLessThan(0.3);
  });

  it('rare drops are halved while night mobs wait', () => {
    const s = empty();
    s.night = { active: true, mobs: ['x'], lastNightDay: null, pendingMisses: [], fast: [] };
    const t5 = sample(5, 4, s);
    expect(t5.diamond! / 2000).toBeGreaterThan(0.09);
    expect(t5.diamond! / 2000).toBeLessThan(0.16);
  });

  it('pickaxe adds +1 to every drop', () => {
    const s = empty();
    addInv(s, 'pickaxe', 1);
    const { item, p } = at(2, 4);
    const d = rollDrop(item, p, s, createRng(2));
    expect(d[0]!.count).toBe(3);
    const t0 = rollDrop(at(2, 0).item, at(2, 0).p, s, createRng(2));
    expect(t0[0]!.count).toBe(4);
  });

  it('perfect round bonus: +1 rarest material and +1 apple', () => {
    const s = empty();
    expect(perfectRoundBonus([{ id: 'dirt', count: 3 }, { id: 'iron', count: 1 }, { id: 'coal', count: 1 }], s))
      .toEqual([{ id: 'iron', count: 1 }, { id: 'apple', count: 1 }]);
    expect(perfectRoundBonus([], s)).toEqual([{ id: 'apple', count: 1 }]);
  });

  it('mob drop is a common drop; applyDrops adds to the inventory', () => {
    const s = empty();
    const d = mobDrop(s, createRng(5));
    applyDrops(s, d);
    expect(invCount(s, d[0]!.id)).toBeGreaterThanOrEqual(3);
  });

  it('xp level', () => {
    expect(xpLevel(0)).toBe(0);
    expect(xpLevel(9)).toBe(0);
    expect(xpLevel(10)).toBe(1);
    expect(xpLevel(40)).toBe(2);
  });
});

describe('economy: building and trades', () => {
  it('place needs a block; break returns it; bottom layer is unbreakable', () => {
    const s = empty();
    expect(placeBlock(s, 'dirt')).toBe(false);
    addInv(s, 'dirt', 1);
    expect(placeBlock(s, 'dirt')).toBe(true);
    expect(s.stats.blocksPlaced).toBe(1);
    expect(invCount(s, 'dirt')).toBe(0);
    expect(breakBlock(s, 'stone', 0)).toBe(false);
    expect(breakBlock(s, 'stone', 3)).toBe(true);
    expect(invCount(s, 'stone')).toBe(1);
  });

  it('emerald trades', () => {
    const s = empty();
    s.biomes.unlocked = ['meadow', 'forest'];
    expect(tradeableBlocks(s, BIOMES)).toEqual(['torch', 'bed', 'door', 'bookshelf']);
    s.biomes.unlocked = ['meadow'];
    expect(tradeableBlocks(s, BIOMES)).toEqual(['torch', 'bed', 'door']); // the first emerald always buys something
    s.biomes.unlocked = ['meadow', 'forest'];
    expect(tradeEmeraldForBlocks(s, 'bookshelf', BIOMES)).toBe(false); // no emerald
    addInv(s, 'emerald', 6);
    expect(tradeEmeraldForBlocks(s, 'gold-block', BIOMES)).toBe(false); // locked
    expect(tradeEmeraldForBlocks(s, 'bookshelf', BIOMES)).toBe(true);
    expect(invCount(s, 'bookshelf')).toBe(4);
    expect(tradeEmeraldsForSkin(s, 'knight')).toBe(false);
    expect(tradeEmeraldsForSkin(s, 'ninja')).toBe(true);
    expect(s.skins).toContain('ninja');
    expect(invCount(s, 'emerald')).toBe(0);
    expect(tradeEmeraldsForSkin(s, 'ninja')).toBe(false);
  });
});
