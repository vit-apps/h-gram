/** The math catalog: ids, biomes, the fork, facts and groups (M1, math-ladders.md §3, §8). */
import { describe, expect, it } from 'vitest';
import { MATH_BIOMES, factGroup, factId, factItems, mathCatalog } from '../../../src/math/catalog';
import { ALL_LEVELS, MATH_LEVELS, levelDef } from '../../../src/math/ladders';
import { hashSeed } from '../../../src/math/hash';
import type { MathBiomeId, MathFactItem, MathLevelItem, MathSkill } from '../../../src/core/types';

const LEVEL_ID = /^m-(add|sub|mul|cmp|fadd)\.[1-9]\d*$/;
const FACT_ID = /^f-([2-9]|10)x[2-9]$/;

describe('ladders', () => {
  it('gameplay §1 level counts: add 6, sub 6, mul 4, cmp 4, fadd 3', () => {
    expect(Object.fromEntries(Object.entries(MATH_LEVELS).map(([k, v]) => [k, v.length]))).toEqual({ add: 6, sub: 6, mul: 4, cmp: 4, fadd: 3 });
  });

  it('ids are skill.(order+1), orders 0-based and contiguous', () => {
    for (const [skill, list] of Object.entries(MATH_LEVELS) as [MathSkill, typeof MATH_LEVELS.add][]) {
      list.forEach((d, i) => {
        expect(d.id).toBe(`${skill}.${i + 1}`);
        expect(d.skill).toBe(skill);
        expect(d.order).toBe(i);
        expect(levelDef(d.id)).toBe(d);
      });
    }
    expect(levelDef('add.99')).toBeUndefined();
  });

  it('the first level of each column skill has an easier recovery form', () => {
    expect(MATH_LEVELS.add[0]!.recovery).toBeDefined();
    expect(MATH_LEVELS.sub[0]!.recovery).toBeDefined();
  });
});

describe('catalog', () => {
  const cat = mathCatalog();
  const levels = cat.items.filter((i): i is MathLevelItem => i.kind === 'math-level');
  const facts = cat.items.filter((i): i is MathFactItem => i.kind === 'math-fact');

  it('has 23 level items and 44 fact items, ids unique and matching the patterns', () => {
    expect(levels).toHaveLength(23);
    expect(facts).toHaveLength(44);
    const ids = cat.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of levels) expect(l.id).toMatch(LEVEL_ID);
    for (const f of facts) expect(f.id).toMatch(FACT_ID);
  });

  it('level items mirror their LevelDef (id, skill, level, biome, order)', () => {
    for (const l of levels) {
      const d = levelDef(l.level)!;
      expect(l).toEqual({ kind: 'math-level', id: `m-${d.id}`, skill: d.skill, level: d.id, biome: d.biome, order: d.order });
    }
    expect(levels.map((l) => l.level)).toEqual(ALL_LEVELS.map((d) => d.id));
  });

  it('is the same frozen object every time', () => {
    expect(mathCatalog()).toBe(cat);
    expect(Object.isFrozen(cat)).toBe(true);
    expect(Object.isFrozen(cat.items)).toBe(true);
    expect(Object.isFrozen(cat.items[0])).toBe(true);
  });
});

describe('biomes', () => {
  const byId = new Map(MATH_BIOMES.map((b) => [b.id, b]));

  it('the five math biomes, path quarry → canyon → valley → {towers, wells}', () => {
    expect(MATH_BIOMES.map((b) => b.id)).toEqual(['quarry', 'canyon', 'valley', 'towers', 'wells']);
    expect(byId.get('quarry')!.unlocks).toEqual(['canyon']);
    expect(byId.get('canyon')!.unlocks).toEqual(['valley']);
    expect(byId.get('valley')!.unlocks).toEqual(['towers', 'wells']);
    expect(byId.get('towers')!.unlocks).toEqual([]);
    expect(byId.get('wells')!.unlocks).toEqual([]);
    expect(MATH_BIOMES.map((b) => b.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it('every biome is reachable from quarry exactly once', () => {
    const reached: MathBiomeId[] = ['quarry'];
    for (let i = 0; i < reached.length; i++) for (const u of byId.get(reached[i]!)!.unlocks) reached.push(u);
    expect(reached.slice().sort()).toEqual(MATH_BIOMES.map((b) => b.id).sort());
  });

  it('every biome level exists, belongs to that biome, and every level is in exactly one biome', () => {
    const listed = MATH_BIOMES.flatMap((b) => b.levels.map((l) => [l, b.id] as const));
    for (const [l, b] of listed) {
      expect(levelDef(l), l).toBeDefined();
      expect(levelDef(l)!.biome).toBe(b);
    }
    expect(listed.map(([l]) => l).sort()).toEqual(ALL_LEVELS.map((d) => d.id).sort());
  });

  it('within a biome, a skill appears in ladder order (the predecessor rule never skips back)', () => {
    for (const b of MATH_BIOMES) {
      for (const skill of ['add', 'sub', 'mul', 'cmp', 'fadd'] as const) {
        const orders = b.levels.filter((l) => l.startsWith(`${skill}.`)).map((l) => levelDef(l)!.order);
        expect(orders).toEqual(orders.slice().sort((x, y) => x - y));
      }
    }
  });

  it('gameplay §1 contents: fact groups, blocks and skins', () => {
    expect(MATH_BIOMES.map((b) => b.factGroup ?? null)).toEqual(['A', 'B', 'C', null, null]);
    expect(MATH_BIOMES.flatMap((b) => b.blocks).sort()).toEqual(
      ['beam', 'number-stone', 'rail', 'rock-band', 'slate', 'terracotta', 'water-glass', 'well-stone'].sort());
    expect(MATH_BIOMES.map((b) => b.rewardSkin)).toEqual(['digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper']);
    expect(byId.get('quarry')!.levels).toEqual(['add.1', 'add.2', 'add.3', 'add.4']);
    expect(byId.get('valley')!.levels.slice().sort()).toEqual(['add.6', 'sub.5', 'sub.6']);
  });
});

describe('facts', () => {
  const facts = factItems();

  it('36 facts with 2 ≤ a ≤ b ≤ 9 and 8 anchors 10×2..10×9', () => {
    const plain = facts.filter((f) => f.a !== 10);
    expect(plain).toHaveLength(36);
    for (const f of plain) {
      expect(f.a).toBeLessThanOrEqual(f.b);
      expect(f.id).toBe(`f-${f.a}x${f.b}`);
    }
    expect(facts.filter((f) => f.a === 10).map((f) => f.id)).toEqual(['f-10x2', 'f-10x3', 'f-10x4', 'f-10x5', 'f-10x6', 'f-10x7', 'f-10x8', 'f-10x9']);
  });

  it('every product a×b for 2..9 × 2..9 is covered by exactly one item (a×b and b×a are one)', () => {
    for (let a = 2; a <= 9; a++) {
      for (let b = 2; b <= 9; b++) {
        const hits = facts.filter((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a));
        expect(hits).toHaveLength(1);
        expect(hits[0]!.id).toBe(factId(a, b));
      }
    }
  });

  it('groups are sized A 23 / B 11 / C 10 and follow the rule', () => {
    const size = (g: string) => facts.filter((f) => f.group === g).length;
    expect([size('A'), size('B'), size('C')]).toEqual([23, 11, 10]);
    for (const f of facts) {
      const has = (x: number) => f.a === x || f.b === x;
      const want = has(2) || has(5) || has(10) ? 'A' : has(3) || has(4) ? 'B' : 'C';
      expect(f.group, f.id).toBe(want);
      expect(factGroup(f.b, f.a)).toBe(want);
    }
    expect(facts.filter((f) => f.group === 'C').every((f) => f.a >= 6 && f.b >= 6)).toBe(true);
  });

  it('factId is symmetric, puts 10 first, and refuses factors outside 2..10', () => {
    expect(factId(7, 3)).toBe('f-3x7');
    expect(factId(3, 7)).toBe('f-3x7');
    expect(factId(4, 4)).toBe('f-4x4');
    expect(factId(10, 4)).toBe('f-10x4');
    expect(factId(4, 10)).toBe('f-10x4');
    for (const [a, b] of [[1, 5], [0, 3], [11, 2], [10, 10], [2.5, 3], [-2, 3], [Number.NaN, 2]]) {
      expect(() => factId(a!, b!), `${a}x${b}`).toThrow(RangeError);
    }
  });
});

describe('hashSeed', () => {
  it('is a deterministic unsigned 32-bit value (snapshot pins it across engines)', () => {
    expect(hashSeed('m-add.1|2026-12-21')).toBe(hashSeed('m-add.1|2026-12-21'));
    // pinned values, cross-checked with an independent Python implementation of FNV-1a + fmix32
    expect([hashSeed(''), hashSeed('a'), hashSeed('f-3x7' + '2026-12-21'), hashSeed('אי המספרים')]).toEqual([2872998923, 444641715, 3423997205, 917412372]);
    for (const s of ['', 'x', 'm-sub.6', 'אבג', '😀']) {
      const h = hashSeed(s);
      expect(Number.isInteger(h) && h >= 0 && h <= 0xffffffff).toBe(true);
    }
  });

  it('spreads nearby strings: no collisions and both halves of the range over 20,000 ids', () => {
    const seen = new Set<number>();
    let high = 0;
    for (let i = 0; i < 20000; i++) {
      const h = hashSeed(`m-add.${i % 6}|day-${i}`);
      seen.add(h);
      if (h >= 2 ** 31) high++;
    }
    expect(seen.size).toBe(20000);
    expect(high / 20000).toBeGreaterThan(0.47);
    expect(high / 20000).toBeLessThan(0.53);
  });

  it('mod 3 is close to uniform (fast-creature rule: about 1 in 3)', () => {
    const counts = [0, 0, 0];
    for (let i = 0; i < 30000; i++) counts[hashSeed(`w-${i}2026-12-${(i % 28) + 1}`) % 3]!++;
    for (const c of counts) expect(c / 30000).toBeGreaterThan(0.31);
  });
});
