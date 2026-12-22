import { describe, expect, it } from 'vitest';
import { MATH_DROP, MATH_RIDE, MATH_XP, mathDrop, mathLevelTier, mathTier, mathXp, oreRideLoot } from '../../../src/core/math-economy';
import { COMMON_DROPS, DROP, rollDrop } from '../../../src/core/economy';
import type { Drop } from '../../../src/core/economy';
import { ORE } from '../../../src/core/explore';
import { mathXpOf } from '../../../src/core/math-outcome';
import { switchIsland } from '../../../src/core/islands';
import { createRng } from '../../../src/core/rng';
import type { MathExerciseSpec, MathItem, MathStep, FactStep, Rng, SaveState } from '../../../src/core/types';
import { WORLD, word } from './fixtures';
import { CAT, item, mathState } from './math-fixtures';

/** Rng returning the given values in order (then 0). */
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

function column(itemId: string, step: MathStep, digitsWritten = 2): MathExerciseSpec {
  return {
    game: 'column', itemId: itemId as never, step, seed: 1, timerKey: 'vertical-add', op: '+', operands: [12, 34], answer: 46,
    cols: [], leadingOptional: 0, digitsWritten, regroupings: 0,
  };
}
function tower(itemId: string, step: MathStep, digitsWritten: number): MathExerciseSpec {
  return { game: 'tower', itemId: itemId as never, step, seed: 1, timerKey: 'vertical-mul', a: 123, b: 4, answer: 492, floors: [], roof: null, digitsWritten, regroupings: 1 };
}
function compare(itemId: string, step: MathStep): MathExerciseSpec {
  return { game: 'compare', itemId: itemId as never, step, seed: 1, timerKey: 'frac-compare', left: { n: 1, d: 2 }, right: { n: 1, d: 3 }, answer: 'left', view: 'picture' };
}
function well(itemId: string, step: MathStep): MathExerciseSpec {
  return {
    game: 'well', itemId: itemId as never, step, seed: 1, timerKey: 'frac-add', a: { n: 1, d: 8 }, b: { n: 2, d: 8 }, sum: { n: 3, d: 8 },
    form: 'fraction', reduce: false, expected: { whole: 0, n: 3, d: 8 }, fields: ['n', 'd'],
  };
}
function fact(itemId: string, step: FactStep): MathExerciseSpec {
  return { game: 'fact', itemId: itemId as never, step, seed: 1, timerKey: 'fact', a: 3, b: 7, form: 'type', product: 21, answer: 21 };
}

const total = (d: Drop[]) => d.reduce((a, x) => a + x.count, 0);
const ids = (d: Drop[]) => d.map((x) => x.id);
const quarryCommon = new Set(COMMON_DROPS.quarry.map(([b]) => b));

describe('mathLevelTier (§3.2 table)', () => {
  it.each([
    ['m-add.1', 0], ['m-add.2', 0], ['m-sub.1', 0], ['m-sub.2', 0],
    ['m-add.3', 1], ['m-add.4', 1], ['m-sub.3', 1], ['m-sub.4', 1],
    ['m-add.5', 2], ['m-add.6', 2], ['m-sub.5', 2], ['m-sub.6', 2], ['m-mul.1', 2], ['m-cmp.1', 2], ['m-cmp.2', 2],
    ['m-mul.2', 3], ['m-cmp.3', 3], ['m-cmp.4', 3], ['m-fadd.1', 3], ['m-fadd.2', 3],
    ['m-mul.3', 4], ['m-fadd.3', 4], ['m-mul.4', 4],
    ['f-2x7', 0], ['f-10x3', 0], ['f-3x7', 1], ['f-4x4', 1], ['f-7x8', 2], ['f-9x9', 2],
  ])('%s → %i', (id, t) => {
    expect(mathLevelTier(item(id))).toBe(t);
  });

  it('a level beyond the table uses the skill’s last tier (ladder may grow)', () => {
    const extra: MathItem = { kind: 'math-level', id: 'm-add.9', skill: 'add', level: 'add.9', biome: 'valley', order: 8 };
    expect(mathLevelTier(extra)).toBe(MATH_DROP.tierBySkill.add.at(-1));
  });

  it('tier = levelTier + floor(step / 2), capped at 5: mul.4 reaches 5 only at solo', () => {
    expect(mathTier(item('m-mul.4'), column('m-mul.4', 'guided'))).toBe(4);
    expect(mathTier(item('m-mul.4'), column('m-mul.4', 'plain'))).toBe(4);
    expect(mathTier(item('m-mul.4'), column('m-mul.4', 'solo'))).toBe(5);
    expect(mathTier(item('m-add.1'), column('m-add.1', 'solo'))).toBe(1);
    expect(mathTier(item('f-7x8'), fact('f-7x8', 'fact-missing'))).toBe(3);
  });
});

describe('mathDrop', () => {
  it('tier 0: common ×3 from the current math biome', () => {
    const s = mathState();
    for (let seed = 1; seed <= 50; seed++) {
      const d = mathDrop(item('m-add.1'), undefined, column('m-add.1', 'guided'), s, createRng(seed));
      expect(quarryCommon.has(d[0]!.id as never)).toBe(true);
      expect(d[0]!.count).toBe(DROP.commonCount);
    }
  });

  it('≥ 6 written digits: common ×4 instead of ×3 (tier ≤ 1)', () => {
    const s = mathState();
    const d = mathDrop(item('m-add.4'), undefined, column('m-add.4', 'plain', 6), s, seq(0.99, 0.99, 0.99));
    expect(d[0]!.count).toBe(MATH_DROP.longExerciseCommon);
    const short = mathDrop(item('m-add.4'), undefined, column('m-add.4', 'plain', 5), s, seq(0.99, 0.99, 0.99));
    expect(short[0]!.count).toBe(DROP.commonCount);
  });

  it('≥ 6 written digits at a rare tier: the tier drop plus a common ×4 stack', () => {
    const s = mathState();
    const d = mathDrop(item('m-mul.2'), undefined, tower('m-mul.2', 'plain', 6), s, seq(0, 0.99, 0.99)); // tier 3, iron roll hits
    expect(d[0]).toEqual({ id: 'iron', count: 1 });
    expect(d[1]!.count).toBe(MATH_DROP.longExerciseCommon);
    expect(quarryCommon.has(d[1]!.id as never)).toBe(true);
  });

  it('non-vertical games never get the long bonus', () => {
    const s = mathState();
    const d = mathDrop(item('m-cmp.3'), undefined, compare('m-cmp.3', 'plain'), s, seq(0.99));
    expect(d).toEqual([{ id: 'stone', count: 2 }]);
    const w = mathDrop(item('m-fadd.1'), undefined, well('m-fadd.1', 'plain'), s, seq(0.99));
    expect(w).toEqual([{ id: 'stone', count: 2 }]);
  });

  it('the same tier table as rollDrop (tiers 1–5), for the same rng', () => {
    const s = mathState();
    // a word item with the same tier on the same state gives the same drop (both use the current biome's table)
    const cases: [string, MathStep, number][] = [['m-add.3', 'guided', 1], ['m-mul.1', 'guided', 2], ['m-mul.2', 'guided', 3], ['m-mul.3', 'guided', 4], ['m-mul.4', 'solo', 5]];
    for (const [id, step, tier] of cases) {
      for (let seed = 1; seed <= 30; seed++) {
        const m = mathDrop(item(id), undefined, column(id, step, 3), s, createRng(seed));
        const w = rollDrop(word('w-x', 'x', { grade: (2 + tier) as never }), undefined, s, createRng(seed));
        expect(m).toEqual(w);
      }
    }
  });

  it('facts: half a drop, common ×2, no rare roll at any tier', () => {
    const s = mathState();
    for (const [id, step] of [['f-2x3', 'fact-choose'], ['f-7x8', 'fact-missing'], ['f-9x9', 'fact-missing']] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const d = mathDrop(item(id), undefined, fact(id, step), s, createRng(seed));
        expect(d[0]!.count).toBe(MATH_DROP.factCommon);
        expect(quarryCommon.has(d[0]!.id as never)).toBe(true);
        for (const x of d) expect(['iron', 'gold', 'diamond', 'coal']).not.toContain(x.id);
      }
    }
  });

  it('pickaxe +1 on every stack', () => {
    const s = mathState();
    const plain = mathDrop(item('m-mul.2'), undefined, tower('m-mul.2', 'plain', 6), s, createRng(3));
    s.inventory.pickaxe = 1;
    const withPick = mathDrop(item('m-mul.2'), undefined, tower('m-mul.2', 'plain', 6), s, createRng(3));
    expect(withPick).toEqual(plain.map((d) => ({ ...d, count: d.count + 1 })));
    const f = mathDrop(item('f-2x3'), undefined, fact('f-2x3', 'fact-type'), s, createRng(3));
    expect(f[0]!.count).toBe(MATH_DROP.factCommon + 1);
  });

  it('nightRareFactor uses only the current island’s night', () => {
    const s = mathState();
    const word = s.parked.word!;
    word.night = { active: true, mobs: ['w-a'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    // iron at 0.4 on tier 3: roll 0.3 hits without the night factor, misses with it (0.3 ≥ 0.2)
    expect(mathDrop(item('m-mul.2'), undefined, tower('m-mul.2', 'plain', 3), s, seq(0.3))).toEqual([{ id: 'iron', count: 1 }]);
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    expect(mathDrop(item('m-mul.2'), undefined, tower('m-mul.2', 'plain', 3), s, seq(0.3))).toEqual([{ id: 'stone', count: 2 }]);
  });

  it('a math night does not tax word mining (word island current)', () => {
    const s = mathState();
    s.night = { active: true, mobs: ['m-add.1'], lastNightDay: '2026-12-13', pendingMisses: [], fast: [] };
    switchIsland(s, 'word', () => WORLD);
    expect(rollDrop(word('w-x', 'x', { grade: 5 }), undefined, s, seq(0.3))).toEqual([{ id: 'iron', count: 1 }]);
  });

  it('common drops follow the math island’s current biome', () => {
    const s = mathState();
    s.biomes.current = 'wells';
    const allowed = new Set(COMMON_DROPS.wells.map(([b]) => b));
    for (let seed = 1; seed <= 30; seed++) {
      const d = mathDrop(item('m-add.1'), undefined, column('m-add.1', 'guided'), s, createRng(seed));
      expect(allowed.has(d[0]!.id as never)).toBe(true);
    }
  });

  it('is pure: the state is not changed', () => {
    const s = mathState();
    const before = structuredClone(s);
    mathDrop(item('m-mul.4'), undefined, tower('m-mul.4', 'solo', 9), s, createRng(1));
    expect(s).toEqual(before);
  });

  it('every catalog item at every step drops something', () => {
    const s: SaveState = mathState();
    for (const it of CAT.items) {
      const steps = it.kind === 'math-fact' ? (['fact-choose', 'fact-type', 'fact-missing'] as const) : (['guided', 'plain', 'solo'] as const);
      for (const st of steps) {
        const spec = it.kind === 'math-fact' ? fact(it.id, st as FactStep) : column(it.id, st as MathStep, 4);
        expect(total(mathDrop(it, undefined, spec, s, createRng(1)))).toBeGreaterThan(0);
      }
    }
  });
});

describe('mathXp (§3.3)', () => {
  it('fact +1, other math +2, mul.3–4 +3', () => {
    expect(mathXp(item('f-2x2'))).toBe(MATH_XP.fact);
    expect(MATH_XP).toEqual({ fact: 1, level: 2, hard: 3 });
    for (const id of ['m-add.1', 'm-sub.6', 'm-mul.1', 'm-mul.2', 'm-cmp.4', 'm-fadd.3']) expect(mathXp(item(id))).toBe(2);
    for (const id of ['m-mul.3', 'm-mul.4']) expect(mathXp(item(id))).toBe(3);
  });

  it('agrees with the XP recordMathExercise awards (math-outcome mathXpOf) for every catalog item', () => {
    for (const it of CAT.items) expect(mathXp(it), it.id).toBe(mathXpOf(it.id));
  });
});

describe('oreRideLoot (§5.3 minecart ride)', () => {
  it('ceil(correct / 2) units of the ore’s material, max 3, +1 at 6/6', () => {
    const s = mathState();
    const coal = (n: number) => oreRideLoot({ block: 'coal-ore' }, n, s, createRng(1));
    const per = ORE.lootPerCorrect['coal-ore'][1];
    expect(coal(0)).toEqual([]);
    expect(coal(1)).toEqual([{ id: 'coal', count: 1 * per }]);
    expect(coal(2)).toEqual([{ id: 'coal', count: 1 * per }]);
    expect(coal(3)).toEqual([{ id: 'coal', count: 2 * per }]);
    expect(coal(5)).toEqual([{ id: 'coal', count: 3 * per }]);
    expect(coal(6)).toEqual([{ id: 'coal', count: 3 * per + MATH_RIDE.perfectBonus }]);
    expect(coal(99)).toEqual(coal(6));
    expect(oreRideLoot({ block: 'iron-ore' }, 6, s, createRng(1))).toEqual([{ id: 'iron', count: 4 }]);
    expect(oreRideLoot({ block: 'gold-ore' }, 4, s, createRng(1))).toEqual([{ id: 'gold', count: 2 }]);
  });

  it('never more than the 3-word ore round gives for its perfect score', () => {
    const s = mathState();
    for (let c = 0; c <= MATH_RIDE.size; c++) {
      const ride = total(oreRideLoot({ block: 'iron-ore' }, c, s, createRng(1)));
      expect(ride).toBeLessThanOrEqual(3 + ORE.perfectBonus);
    }
  });

  it('diamond ore: each unit a diamond at diamondChance, else gold', () => {
    const s = mathState();
    expect(oreRideLoot({ block: 'diamond-ore' }, 6, s, seq(0, 0.99, 0, 0))).toEqual([{ id: 'diamond', count: 3 }, { id: 'gold', count: 1 }]);
    const d = oreRideLoot({ block: 'diamond-ore' }, 6, s, seq(0.99, 0.99, 0.99));
    expect(d).toEqual([{ id: 'gold', count: 3 }, { id: 'diamond', count: 1 }]);
  });

  it('pickaxe +1 per stack', () => {
    const s = mathState();
    s.inventory.pickaxe = 1;
    expect(oreRideLoot({ block: 'iron-ore' }, 3, s, createRng(1))).toEqual([{ id: 'iron', count: 3 }]);
  });

  it('ids sanity', () => {
    expect(ids(oreRideLoot({ block: 'coal-ore' }, 6, mathState(), createRng(1)))).toEqual(['coal']);
  });
});
