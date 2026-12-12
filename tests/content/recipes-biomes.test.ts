import { describe, expect, it } from 'vitest';
import { WORDS } from '../../src/content/bank-words';
import { BIOMES } from '../../src/content/biomes';
import { RECIPES } from '../../src/content/recipes';
import { createContentRegistry } from '../../src/content/registry';
import type { ParentList, SaveState } from '../../src/core/types';

// Plan tables, copied verbatim from design/plans/2026-12-13-h-gram-build-plan.md.
const PLAN_RECIPES = [
  ['planks', 'קרשים', { wood: 1 }, 4, 'meadow'],
  ['crafting-table', 'שולחן', { planks: 4 }, 1, 'meadow'],
  ['door', 'דלת', { planks: 6 }, 1, 'meadow'],
  ['bed', 'מיטה', { planks: 3, string: 3 }, 1, 'meadow'],
  ['torch', 'לפיד', { stick: 1, coal: 1 }, 4, 'meadow'],
  ['fence', 'גדר', { planks: 2, stick: 2 }, 3, 'meadow'],
  ['chest', 'תיבה', { planks: 8 }, 1, 'forest'],
  ['bookshelf', 'ספרייה', { planks: 6 }, 1, 'forest'],
  ['wool-white', 'צמר', { string: 4 }, 1, 'forest'],
  ['wool-red', 'אדום', { 'wool-white': 1, flower: 1 }, 1, 'forest'],
  ['wool-blue', 'כחול', { 'wool-white': 1, flower: 1 }, 1, 'forest'],
  ['wool-yellow', 'צהוב', { 'wool-white': 1, flower: 1 }, 1, 'forest'],
  ['pickaxe', 'מכוש', { stick: 2, stone: 3 }, 1, 'forest'],
  ['glass', 'זכוכית', { sand: 2, coal: 1 }, 2, 'desert'],
  ['brick', 'לבנים', { dirt: 2, stone: 1 }, 2, 'desert'],
  ['sword', 'חרב', { stick: 1, iron: 2 }, 1, 'mountains'],
  ['lantern', 'פנס', { iron: 1, torch: 1 }, 1, 'mountains'],
  ['iron-block', 'ברזל', { iron: 9 }, 1, 'mountains'],
  ['shield', 'מגן', { planks: 6, iron: 1 }, 1, 'mountains'],
  ['gold-block', 'זהב', { gold: 9 }, 1, 'caves'],
  ['diamond-block', 'יהלום', { diamond: 9 }, 1, 'fire'],
] as const;

const PLAN_BIOMES = [
  ['meadow', 0, [2], 'grass dirt stone wood planks leaves flower crafting-table door bed torch fence', 'explorer'],
  ['forest', 1, [2, 3], 'chest bookshelf wool-white wool-red wool-blue wool-yellow', 'knight'],
  ['desert', 2, [3], 'sand sandstone cactus glass brick', 'desert-runner'],
  ['mountains', 3, [3, 4], 'snow ice iron-ore iron-block lantern', 'mountain-climber'],
  ['caves', 4, [4], 'coal-ore gold-ore gold-block glow-stone', 'miner'],
  ['fire', 5, [5], 'lava-rock diamond-ore diamond-block emerald-block', 'fire-hero'],
] as const;

describe('recipes match the plan', () => {
  it('has exactly the plan rows, in order', () => {
    expect(RECIPES.map((r) => [r.id, r.cost, r.yields, r.biome]))
      .toEqual(PLAN_RECIPES.map(([id, , cost, y, b]) => [id, cost, y, b]));
  });

  it.each(PLAN_RECIPES.map((r) => [r[0], r[1], r[4]] as const))('%s: the word %s exists in %s with its craftId', (id, word, biome) => {
    const r = RECIPES.find((x) => x.id === id)!;
    const w = WORDS.find((x) => x.id === r.wordId);
    expect(w, `${id} → ${r.wordId}`).toBeDefined();
    expect(w!.text).toBe(word);
    expect(w!.craftId).toBe(id);
    expect(w!.biome).toBe(biome);
  });

  it('craftIds are used by recipe words only, once each', () => {
    const crafted = WORDS.filter((w) => w.craftId);
    const ids = crafted.map((w) => w.craftId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const w of crafted) expect(RECIPES.some((r) => r.wordId === w.id), w.id).toBe(true);
  });
});

describe('biomes match the plan', () => {
  it('has exactly the plan rows', () => {
    expect(BIOMES.map((b) => [b.id, b.order, b.grades, b.blocks.join(' '), b.rewardSkin]))
      .toEqual(PLAN_BIOMES.map((r) => [...r]));
    for (const b of BIOMES) expect(b.bossThreshold, b.id).toBe(b.id === 'meadow' ? 0.35 : 0.5);
  });
});

describe('content registry', () => {
  const list = (active: boolean): ParentList => ({
    id: 'l1', title: 'רשימה', createdAt: 0, active, questDone: false,
    items: [{ id: 'p-l1-1', kind: 'word', text: 'כלב', grade: 2, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l1' }],
  });
  const state = (lists: ParentList[]) => ({ parentLists: lists }) as unknown as SaveState;

  it('serves built-in items, recipes and biomes', () => {
    const reg = createContentRegistry();
    expect(reg.all().length).toBeGreaterThan(400);
    expect(reg.get('w-crafting-table')?.text).toBe('שולחן');
    expect(reg.byBiome('meadow').every((i) => i.biome === 'meadow' && i.source === 'builtin')).toBe(true);
    expect(reg.recipes()).toBe(RECIPES);
    expect(reg.biomes()).toBe(BIOMES);
  });

  it('adds active parent items only, and refreshes', () => {
    const reg = createContentRegistry();
    const n = reg.all().length;
    reg.refreshParentItems(state([list(true)]));
    expect(reg.all().length).toBe(n + 1);
    expect(reg.get('p-l1-1')?.text).toBe('כלב');
    expect(reg.byBiome('meadow').some((i) => i.source === 'parent')).toBe(false);
    reg.refreshParentItems(state([list(false)]));
    expect(reg.all().length).toBe(n);
    expect(reg.get('p-l1-1')).toBeUndefined();
  });
});
