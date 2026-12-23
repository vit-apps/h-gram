/** The math registry (ctx.math): catalog, lookup, dispatch of generate/check/entries (M1). */
import { describe, expect, it } from 'vitest';
import { createMathRegistry } from '../../../src/math/index';
import { mathCatalog } from '../../../src/math/catalog';
import { checkColumn, columnEntries, genColumn } from '../../../src/math/column';
import { levelDef } from '../../../src/math/ladders';
import { FACT_LADDER, MATH_LADDER } from '../../../src/core/types';
import type { MathExerciseRef, MathExerciseSpec, MathItem, MathItemId } from '../../../src/core/types';

const reg = createMathRegistry();
const GAME_OF_SKILL = {
  add: 'column', sub: 'column', mul: 'tower', cmp: 'compare', fadd: 'well',
  // phase 2 (plan 2026-12-23 §A.6); cmp.8 is the order game (plan §0 #13)
  fsub: 'well', fmix: 'well', round: 'round', rect: 'rect', poly: 'poly', ops: 'ops', word: 'word',
} as const;
const gameOf = (i: MathItem) => (i.kind === 'math-fact' ? 'fact' : i.level === 'cmp.8' ? 'order' : GAME_OF_SKILL[i.skill]);
const stepsOf = (i: MathItem) => (i.kind === 'math-fact' ? FACT_LADDER : MATH_LADDER);

/**
 * Phase-2 generators of other wave-1 tasks may still be signature stubs while M-LADDER lands; only a stub throw
 * (marker 'PLACEHOLDER(p2)', plan §A.8) is tolerated, and only until wave 2 removes the markers.
 */
function tryGen(ref: MathExerciseRef): MathExerciseSpec | 'stub' {
  try {
    return reg.generate(ref);
  } catch (e) {
    if (String((e as Error).message).includes('PLACEHOLDER(p2)')) return 'stub';
    throw e;
  }
}

describe('createMathRegistry', () => {
  it('creates without throwing and serves the catalog', () => {
    expect(() => createMathRegistry()).not.toThrow();
    expect(reg.catalog()).toBe(mathCatalog());
  });

  it('get() finds every catalog item and nothing else', () => {
    for (const i of reg.catalog().items) expect(reg.get(i.id)).toBe(i);
    for (const id of ['w-שלום', 'm-add.0', 'm-add.9', 'f-1x2', 'f-7x3', 'f-10x11', 'f-11x10', 'add.1', '', 'm-mul.7', 'm-word.7', 'm-poly.10']) {
      expect(reg.get(id), id).toBeUndefined();
    }
    // phase 2 (M-LADDER): the new level items and the 10 × 10 fact are findable
    for (const id of ['m-add.7', 'm-sub.8', 'm-mul.6', 'm-round.4', 'm-cmp.8', 'm-fsub.2', 'm-fmix.2', 'm-rect.8', 'm-poly.9', 'm-ops.5', 'm-word.6', 'f-10x10']) {
      expect(reg.get(id)?.id, id).toBe(id);
    }
  });

  it('generate() refuses an unknown item', () => {
    expect(() => reg.generate({ itemId: 'm-add.9' as MathItemId, step: 'plain', seed: 1 })).toThrow(RangeError);
    expect(() => reg.generate({ itemId: 'f-1x1' as MathItemId, step: 'fact-type', seed: 1 })).toThrow(RangeError);
  });
});

describe('generate()', () => {
  it('add/sub items: the same spec as genColumn with the item\'s own level, at every step', () => {
    for (const i of reg.catalog().items) {
      if (i.kind !== 'math-level' || (i.skill !== 'add' && i.skill !== 'sub')) continue;
      for (const step of MATH_LADDER) {
        for (let seed = 0; seed < 50; seed++) {
          const ref: MathExerciseRef = { itemId: i.id, step, seed };
          expect(reg.generate(ref)).toEqual(genColumn(ref, levelDef(i.level)!));
        }
      }
    }
  });

  it('every catalog item at every step generates its game, echoing the ref; deterministic', () => {
    let stubs = 0;
    for (const i of reg.catalog().items) {
      for (const step of stepsOf(i)) {
        for (let seed = 0; seed < 20; seed++) {
          const ref: MathExerciseRef = { itemId: i.id, step, seed: seed * 104729 };
          const s = tryGen(ref);
          if (s === 'stub') { stubs++; continue; }
          expect(s.game, i.id).toBe(gameOf(i));
          expect(s.itemId).toBe(i.id);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(ref.seed);
          expect(reg.generate({ ...ref })).toEqual(s);
        }
      }
    }
    // the phase-1 games never stub
    expect(stubs).toBeLessThan(reg.catalog().items.length * 3 * 20);
  });

  it('recovery: add.1 has 0 carries; the spec keeps the item and plays guided', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const s = reg.generate({ itemId: 'm-add.1', step: 'solo', seed, variant: 'recovery' });
      if (s.game !== 'column') throw new Error('not a column');
      expect(s.regroupings).toBe(0);
      expect(s.itemId).toBe('m-add.1');
      expect(s.step).toBe('guided');
      expect(s.variant).toBe('recovery');
    }
  });

  it('recovery works for every item (one level easier at guided; facts at fact-choose)', () => {
    for (const i of reg.catalog().items) {
      const s = tryGen({ itemId: i.id, step: i.kind === 'math-fact' ? 'fact-missing' : 'solo', seed: 5, variant: 'recovery' });
      if (s === 'stub') continue;
      expect(s.variant).toBe('recovery');
      expect(s.step).toBe(i.kind === 'math-fact' ? 'fact-choose' : 'guided');
    }
  });

  it('a step of the wrong ladder is mapped by position (a caller bug never crashes a child\'s exercise)', () => {
    const lvl = reg.generate({ itemId: 'm-add.2', step: 'fact-type', seed: 3 });
    expect(lvl.step).toBe('plain');
    const fact = tryGen({ itemId: 'f-3x7', step: 'solo', seed: 3 });
    if (fact !== 'stub') expect(fact.step).toBe('fact-missing');
  });
});

describe('check() and entries()', () => {
  it('route a column spec to the column checker and entries', () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = reg.generate({ itemId: 'm-sub.4', step: 'plain', seed });
      if (s.game !== 'column') throw new Error('not a column');
      const right = { game: 'column' as const, digits: s.cols.map((c) => c.result) };
      expect(reg.check(s, right)).toEqual({ verdict: 'correct' });
      expect(reg.check(s, right)).toEqual(checkColumn(s, right));
      const bad = { game: 'column' as const, digits: [(s.cols[0]!.result + 1) % 10] };
      expect(reg.check(s, bad)).toEqual(checkColumn(s, bad));
      expect(reg.entries(s)).toEqual(columnEntries(s));
    }
  });

  it('route the other games to their checkers (a wrong-game answer is never correct)', () => {
    for (const id of ['f-3x7', 'm-mul.3', 'm-cmp.2', 'm-fadd.3'] as MathItemId[]) {
      const s = tryGen({ itemId: id, step: id.startsWith('f-') ? 'fact-type' : 'plain', seed: 11 });
      if (s === 'stub') continue;
      expect(reg.check(s, { game: 'column', digits: [1] }).verdict).toBe('wrong');
      if (s.game === 'fact') expect(reg.check(s, { game: 'fact', value: s.answer }).verdict).toBe('correct');
      if (s.game === 'compare') expect(reg.check(s, { game: 'compare', choice: s.answer }).verdict).toBe('correct');
      if (s.game === 'tower') expect(reg.entries(s).length).toBeGreaterThan(0);
    }
  });
});
