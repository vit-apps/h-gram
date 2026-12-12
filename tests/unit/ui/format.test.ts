import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../src/core/state';
import type { ContentItem } from '../../../src/core/types';
import {
  HOTBAR_SIZE, biomeProgress, isPlaceable, itemIdOfMob, mergeDrops, mobIdFor, mobKindFor, pinToHotbar, syncHotbar, xpInfo,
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
