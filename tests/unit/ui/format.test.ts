import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../src/core/state';
import type { ContentItem } from '../../../src/core/types';
import {
  HOTBAR_SIZE, biomeBossProgress, biomeProgress, blockForDrop, isPlaceable, paletteForBlock, itemIdOfMob, mergeDrops, mobIdFor, mobKindFor, pinToHotbar, syncHotbar, xpInfo,
} from '../../../src/ui/format';

describe('xpInfo', () => {
  it('matches level = floor(sqrt(xp/10))', () => {
    expect(xpInfo(0).level).toBe(0);
    expect(xpInfo(10).level).toBe(1);
    expect(xpInfo(39).level).toBe(1);
    expect(xpInfo(40).level).toBe(2);
    expect(xpInfo(1000).level).toBe(10);
  });
  it('gives the fraction inside the level', () => {
    expect(xpInfo(10).pct).toBe(0);
    expect(xpInfo(25).pct).toBeCloseTo(0.5, 5);
    expect(xpInfo(-5).level).toBe(0);
  });
});

describe('mobs', () => {
  it('chooses a stable kind per item and round-trips ids', () => {
    expect(mobKindFor('w-שולחן')).toBe(mobKindFor('w-שולחן'));
    const kinds = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(mobKindFor));
    expect(kinds.size).toBeGreaterThan(1);
    expect(itemIdOfMob(mobIdFor('w-x'))).toBe('w-x');
    expect(itemIdOfMob('plain')).toBe('plain');
  });
});

describe('hotbar helpers', () => {
  it('fills from the inventory, common first, up to 9', () => {
    const inv = { dirt: 3, grass: 1, stone: 2, apple: 4 };
    expect(syncHotbar([], inv)).toEqual(['grass', 'dirt', 'stone']);
  });
  it('drops blocks that ran out and keeps the child order', () => {
    expect(syncHotbar(['stone', 'dirt'], { dirt: 2 })).toEqual(['dirt']);
    expect(syncHotbar(['stone', 'dirt'], { dirt: 2, stone: 1, grass: 1 })).toEqual(['stone', 'dirt', 'grass']);
  });
  it('never exceeds 9 slots', () => {
    const inv = Object.fromEntries(['grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'snow', 'ice', 'glass', 'brick'].map((k) => [k, 1]));
    expect(syncHotbar([], inv)).toHaveLength(HOTBAR_SIZE);
  });
  it('pins a block to the front', () => {
    expect(pinToHotbar(['dirt', 'stone'], 'stone')).toEqual(['stone', 'dirt']);
    const full = ['grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'sand', 'snow', 'ice'] as const;
    const next = pinToHotbar(full, 'glass');
    expect(next).toHaveLength(HOTBAR_SIZE);
    expect(next[0]).toBe('glass');
  });
  it('knows which ids are placeable', () => {
    expect(isPlaceable('grass')).toBe(true);
    expect(isPlaceable('emerald')).toBe(false);
  });
});

describe('mergeDrops', () => {
  it('sums by id keeping order', () => {
    const merged = mergeDrops([{ id: 'wood', count: 3 }, { id: 'stick', count: 1 }, { id: 'wood', count: 2 }]);
    expect(merged).toEqual([{ id: 'wood', count: 5 }, { id: 'stick', count: 1 }]);
  });
  it('does not mutate its input', () => {
    const input = [{ id: 'a', count: 1 }];
    mergeDrops([...input, { id: 'a', count: 1 }]);
    expect(input[0]?.count).toBe(1);
  });
});

describe('biomeProgress', () => {
  it('counts built-in items at level >= 2', () => {
    const mk = (id: string, biome: ContentItem['biome'], source: ContentItem['source']): ContentItem =>
      ({ kind: 'word', id, text: 'א', grade: 2, biome, tags: ['basic'], source });
    const content = [mk('a', 'meadow', 'builtin'), mk('b', 'meadow', 'builtin'), mk('c', 'forest', 'builtin'), mk('d', 'meadow', 'parent')];
    const state = createInitialState(0, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
    state.progress.a = { level: 3, box: 1, due: 0, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: 0 };
    state.progress.b = { level: 1, box: 1, due: 0, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: 0 };
    expect(biomeProgress(content, state, 'meadow')).toEqual({ done: 1, total: 2, pct: 0.5 });
    expect(biomeProgress(content, state, 'forest').total).toBe(1);
  });
});

describe('boss progress on one scale', () => {
  const item = (i: number, biome: 'meadow' | 'forest' = 'meadow'): ContentItem =>
    ({ kind: 'word', id: `w-${biome}-${i}`, text: 'שלום', grade: 2, biome, tags: ['basic'], source: 'builtin' }) as ContentItem;
  const biomes = [
    { id: 'meadow', bossThreshold: 0.5, order: 1 },
    { id: 'forest', bossThreshold: 0.5, order: 2 },
  ] as never;

  it('counts learned words against the words needed, for any biome', () => {
    const state = createInitialState(0, { size: [1, 1, 1], blocks: '', avatar: { x: 0, z: 0 } });
    const content = [...Array.from({ length: 10 }, (_, i) => item(i)), ...Array.from({ length: 4 }, (_, i) => item(i, 'forest'))];
    for (let i = 0; i < 3; i += 1) state.progress[`w-meadow-${i}`] = { level: 2, box: 1, due: 0, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: 0 };
    const meadow = biomeBossProgress(content, state, biomes, 'meadow');
    expect(meadow).toMatchObject({ ready: 3, needed: 5, missing: 2 });
    expect(meadow.pct).toBeCloseTo(0.6, 5);
    expect(biomeBossProgress(content, state, biomes, 'forest')).toMatchObject({ ready: 0, needed: 2, missing: 2, pct: 0 });
    expect(state.biomes.current).toBe('meadow'); // the probe never mutates the real state
  });
});

describe('mining block cracking', () => {
  it('breaks the block that matches the drop', () => {
    expect(blockForDrop('coal')).toBe('coal-ore');
    expect(blockForDrop('stick')).toBe('wood');
    expect(blockForDrop('wood')).toBe('wood');
    expect(blockForDrop('grass')).toBe('grass');
    expect(blockForDrop('golden-apple')).toBe('leaves');
  });
  it('picks a particle palette for a block', () => {
    expect(paletteForBlock('wood')).toBe('dirt');
    expect(paletteForBlock('leaves')).toBe('grass');
    expect(paletteForBlock('gold-ore')).toBe('gold');
    expect(paletteForBlock('stone')).toBe('stone');
  });
});

describe('math island blocks are placeable', () => {
  const MATH = ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass'] as const;
  it('every math block id is placeable', () => {
    for (const id of MATH) expect(isPlaceable(id), id).toBe(true);
  });
  it('the welcome chest blocks (number stone 6, terracotta 4) fill the hotbar', () => {
    const slots = syncHotbar([], { 'number-stone': 6, terracotta: 4 });
    expect(slots).toEqual(['number-stone', 'terracotta']);
  });
  it('math blocks come after the word blocks so they never push the common ones out', () => {
    const slots = syncHotbar([], { grass: 3, dirt: 3, 'number-stone': 6 });
    expect(slots).toEqual(['grass', 'dirt', 'number-stone']);
  });
});
