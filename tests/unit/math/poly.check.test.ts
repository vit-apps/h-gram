/**
 * Polygons (מקדש הקרניים), M-POLY: the checkers. A right value is never marked wrong; a true but less precise
 * name is a nudge (want-precise); wrong values carry the misconception of pedagogy §3.2.
 */
import { describe, expect, it } from 'vitest';
import type { MathCheck, MathExerciseRef, MathPart, PartValue, PolySpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { checkPoly, checkPolyPart, genPoly, polySolution } from '../../../src/math/poly';
import { adjacent, classifyDiagonal } from '../../../src/math/polygons';

const def = (n: number): LevelDef => ({ id: `poly.${n}`, skill: 'poly', order: n - 1, biome: 'temple' });
const gen = (n: number, seed: number, step: MathExerciseRef['step'] = 'plain'): PolySpec =>
  genPoly({ itemId: `m-poly.${n}`, step, seed }, def(n));
function find(level: number, pred: (s: PolySpec) => boolean): PolySpec {
  for (let seed = 0; seed < 5000; seed++) { const s = gen(level, seed); if (pred(s)) return s; }
  throw new Error(`no poly.${level} spec found`);
}
const termAt = (p: MathPart | undefined, i: number) => (p?.kind === 'tile' ? (p.options[i] as { term?: string }).term : undefined);
const indexOfTerm = (p: MathPart | undefined, t: string) => (p?.kind === 'tile' ? p.options.findIndex((o) => 'term' in o && o.term === t) : -1);
const wrongWith = (m: string) => expect.objectContaining({ verdict: 'wrong', misconception: m });
const correct: MathCheck = { verdict: 'correct' };
const precise: MathCheck = { verdict: 'nudge', reason: 'want-precise' };

describe('every tile of every generated item (a right value is never wrong)', () => {
  for (let lv = 1; lv <= 9; lv++) {
    it(`poly.${lv}: 400 seeds, every option of every tile part`, () => {
      for (let seed = 0; seed < 400; seed++) {
        const s = gen(lv, seed, (['guided', 'plain', 'solo'] as const)[seed % 3]);
        s.parts.forEach((p, i) => {
          if (p.kind !== 'tile') return;
          p.options.forEach((_, k) => {
            const r = checkPolyPart(s, i, k);
            if (k === p.answer) expect(r).toEqual(correct);
            else if (p.alsoTrue?.includes(k)) expect(r).toEqual(precise);
            else expect(r.verdict).toBe('wrong');
          });
        });
        // the whole solution is correct; a wrong first part makes the whole wrong
        expect(checkPoly(s, { game: 'poly', parts: polySolution(s) })).toEqual(correct);
      }
    });
  }
});

describe('poly.1 count and name', () => {
  it('right counts and name; off by one; named-by-look for the look-alike of a concave shape', () => {
    const s = find(1, (x) => x.parts[2]?.kind === 'tile' && indexOfTerm(x.parts[2], 'rectangle') >= 0);
    const n = s.vertices.length;
    expect(n).toBe(6);   // the L-shape
    expect(checkPolyPart(s, 0, n)).toEqual(correct);
    expect(checkPolyPart(s, 1, n)).toEqual(correct);
    expect(checkPolyPart(s, 0, n - 1)).toEqual(wrongWith('other'));
    expect(checkPolyPart(s, 0, n - 1)).toMatchObject({ expected: String(n) });
    expect(checkPolyPart(s, 2, indexOfTerm(s.parts[2], 'rectangle'))).toEqual(wrongWith('named-by-look'));
    expect(checkPolyPart(s, 2, indexOfTerm(s.parts[2], 'pentagon'))).toEqual(wrongWith('other'));
    expect(checkPolyPart(s, 2, indexOfTerm(s.parts[2], 'hexagon'))).toEqual(correct);
  });
  it('the dart named משולש is named-by-look; a convex quadrilateral called משולש is other', () => {
    const dart = find(1, (x) => x.vertices.length === 4 && indexOfTerm(x.parts[2], 'triangle') >= 0
      && classifyDiagonal(x.vertices, 0, 2) !== classifyDiagonal(x.vertices, 1, 3));
    expect(checkPolyPart(dart, 2, indexOfTerm(dart.parts[2], 'triangle'))).toEqual(wrongWith('named-by-look'));
    const quad = find(1, (x) => x.vertices.length === 4 && indexOfTerm(x.parts[2], 'triangle') >= 0
      && classifyDiagonal(x.vertices, 0, 2) === 'in' && classifyDiagonal(x.vertices, 1, 3) === 'in');
    expect(checkPolyPart(quad, 2, indexOfTerm(quad.parts[2], 'triangle'))).toEqual(wrongWith('other'));
  });
  it('bad values are wrong, never a crash', () => {
    const s = gen(1, 1);
    for (const v of [null, -1, 1.5, 99, [1, 2], NaN] as unknown as PartValue[]) {
      expect(checkPolyPart(s, 2, v).verdict).toBe('wrong');
    }
    expect(checkPolyPart(s, 0, 2.5 as PartValue).verdict).toBe('wrong');
    expect(checkPolyPart(s, 7, 1).verdict).toBe('wrong');
    expect(checkPolyPart(s, -1, 1).verdict).toBe('wrong');
  });
});

describe('poly.2 sides', () => {
  it('tap two adjacent sides: either order; two far sides or the same side twice are wrong', () => {
    const s = find(2, (x) => x.parts[0]?.kind === 'side-pair');
    const n = s.vertices.length;
    for (let i = 0; i < n; i++) {
      expect(checkPolyPart(s, 0, [i, (i + 1) % n])).toEqual(correct);
      expect(checkPolyPart(s, 0, [(i + 1) % n, i])).toEqual(correct);
      expect(checkPolyPart(s, 0, [i, (i + 2) % n]).verdict).toBe('wrong');
      expect(checkPolyPart(s, 0, [i, i]).verdict).toBe('wrong');
    }
    expect(checkPolyPart(s, 0, [0, n]).verdict).toBe('wrong');
    expect(checkPolyPart(s, 0, [0]).verdict).toBe('wrong');
  });
  it('the relation tile: right is right, the other is wrong', () => {
    const s = find(2, (x) => x.parts[0]?.kind === 'tile');
    const p = s.parts[0]!;
    if (p.kind !== 'tile') throw new Error('tile');
    expect(checkPolyPart(s, 0, p.answer)).toEqual(correct);
    expect(checkPolyPart(s, 0, 1 - p.answer)).toEqual(wrongWith('other'));
  });
});

describe('poly.3 / poly.4 diagonal or not, and why', () => {
  const kinds = [
    ['side', 'side-is-diagonal', 'reason-side'],
    ['vertex-to-side', 'not-vertex-is-diagonal', 'reason-not-vertex'],
    ['side-to-side', 'not-vertex-is-diagonal', 'reason-not-vertex'],
    ['curved', 'curve-is-diagonal', 'reason-not-straight'],
  ] as const;
  for (const [kind, mis, reason] of kinds) {
    it(`${kind}: "a diagonal" is ${mis}; the reason ${reason} is right, the others wrong`, () => {
      const s = find(4, (x) => x.segment?.kind === kind);
      expect(s.parts).toHaveLength(2);
      expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'diagonal'))).toEqual(wrongWith(mis));
      expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'not-diagonal'))).toEqual(correct);
      expect(checkPolyPart(s, 1, indexOfTerm(s.parts[1], reason))).toEqual(correct);
      for (const other of ['reason-side', 'reason-not-vertex', 'reason-not-straight'].filter((r) => r !== reason)) {
        expect(checkPolyPart(s, 1, indexOfTerm(s.parts[1], other))).toEqual(wrongWith('other'));
      }
      // the whole: right verdict + wrong reason is wrong; a missing reason is wrong
      expect(checkPoly(s, { game: 'poly', parts: [indexOfTerm(s.parts[0], 'not-diagonal'), indexOfTerm(s.parts[1], reason)] })).toEqual(correct);
      expect(checkPoly(s, { game: 'poly', parts: [indexOfTerm(s.parts[0], 'not-diagonal')] }).verdict).toBe('wrong');
      expect(checkPoly(s, { game: 'poly', parts: [indexOfTerm(s.parts[0], 'diagonal')] })).toEqual(wrongWith(mis));
    });
  }
  it('diag-out IS a diagonal (TB p32): "not a diagonal" is outside-not-diagonal', () => {
    const s = find(4, (x) => x.segment?.kind === 'diag-out');
    expect(s.parts).toHaveLength(1);
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'diagonal'))).toEqual(correct);
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'not-diagonal'))).toEqual(wrongWith('outside-not-diagonal'));
    expect(checkPoly(s, { game: 'poly', parts: [indexOfTerm(s.parts[0], 'not-diagonal')] })).toEqual(wrongWith('outside-not-diagonal'));
  });
  it('diag-in: "not a diagonal" is other', () => {
    const s = find(3, (x) => x.segment?.kind === 'diag-in');
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'not-diagonal'))).toEqual(wrongWith('other'));
  });
  it('which shape has no diagonal: the triangle; any other shape is wrong', () => {
    const s = find(4, (x) => x.ask === 'no-diagonal');
    const p = s.parts[0]!;
    if (p.kind !== 'shape') throw new Error('shape');
    for (let i = 0; i < 4; i++) expect(checkPolyPart(s, 0, i).verdict).toBe(i === p.answer ? 'correct' : 'wrong');
  });
});

describe('poly.5 every diagonal from the marked vertex', () => {
  const s = find(5, (x) => {
    const m = x.marked!;
    const p = x.parts[0];
    return p?.kind === 'vertex-set' && p.answer.some((j) => classifyDiagonal(x.vertices, m, j) === 'out')
      && p.answer.some((j) => classifyDiagonal(x.vertices, m, j) === 'in');
  });
  const m = s.marked!;
  const n = s.vertices.length;
  const p = s.parts[0]!;
  if (p.kind !== 'vertex-set') throw new Error('set');
  const outs = p.answer.filter((j) => classifyDiagonal(s.vertices, m, j) === 'out');
  const ins = p.answer.filter((j) => classifyDiagonal(s.vertices, m, j) === 'in');
  it('the set in any order (and a repeated tap) is right', () => {
    expect(checkPolyPart(s, 0, [...p.answer].reverse())).toEqual(correct);
    expect(checkPolyPart(s, 0, [...p.answer, p.answer[0]!])).toEqual(correct);
  });
  it('a neighbour is drew-side; only the outside ones missing is missed-outside; other gaps are other', () => {
    expect(checkPolyPart(s, 0, [...p.answer, (m + 1) % n])).toEqual(wrongWith('drew-side'));
    expect(checkPolyPart(s, 0, ins)).toEqual(wrongWith('missed-outside'));
    expect(checkPolyPart(s, 0, outs)).toEqual(wrongWith('other'));
    expect(checkPolyPart(s, 0, [...p.answer, m])).toEqual(wrongWith('other'));
    expect(checkPolyPart(s, 0, [...p.answer, n])).toEqual(wrongWith('other'));
    expect(checkPolyPart(s, 0, [])).toEqual(wrongWith('other'));
  });
  it('the count: n − 3; n − 1, n − 2 and n carry their misconception', () => {
    expect(checkPolyPart(s, 1, n - 3)).toEqual(correct);
    expect(checkPolyPart(s, 1, n - 1)).toEqual(wrongWith('counted-all-others'));
    expect(checkPolyPart(s, 1, n - 2)).toEqual(wrongWith('excluded-one-neighbour'));
    expect(checkPolyPart(s, 1, n)).toEqual(wrongWith('counted-all'));
    expect(checkPolyPart(s, 1, n + 5)).toEqual(wrongWith('other'));
  });
});

describe('poly.6 the rule', () => {
  it('forward: n − 3, the misconception values never equal the answer (2,000 seeds)', () => {
    let checked = 0;
    for (let seed = 0; seed < 2000; seed++) {
      const s = gen(6, seed);
      if (s.given?.n !== undefined) {
        const n = s.given.n;
        expect(checkPolyPart(s, 1, n - 3)).toEqual(correct);
        expect(checkPolyPart(s, 1, n - 1)).toEqual(wrongWith('counted-all-others'));
        expect(checkPolyPart(s, 1, n - 2)).toEqual(wrongWith('excluded-one-neighbour'));
        expect(checkPolyPart(s, 1, n)).toEqual(wrongWith('counted-all'));
        const ex = s.parts[0]!;
        if (ex.kind !== 'tile') throw new Error('tile');
        const tags = ex.options.map((_, i) => checkPolyPart(s, 0, i));
        expect(tags.filter((t) => t.verdict === 'correct')).toHaveLength(1);
        expect(tags.map((t) => (t.verdict === 'wrong' ? t.misconception : 'ok')).sort())
          .toEqual(['counted-all-others', 'excluded-one-neighbour', 'ok']);
      } else {
        const k = s.given!.k!;
        expect(checkPolyPart(s, 1, k + 3)).toEqual(correct);
        expect(checkPolyPart(s, 1, k + 1)).toEqual(wrongWith('counted-all-others'));
        expect(checkPolyPart(s, 1, k + 2)).toEqual(wrongWith('excluded-one-neighbour'));
        if (k >= 4) expect(checkPolyPart(s, 1, k - 3)).toEqual(wrongWith('subtracted-instead'));
        else expect(checkPolyPart(s, 1, k - 3)).toEqual(wrongWith('other'));
      }
      checked++;
    }
    expect(checked).toBe(2000);
  });
  it('the textbook items: 20 sides → 17; 11 from each vertex → 14 (TB p36)', () => {
    const fwd = find(6, (x) => x.given?.n === 20);
    expect(polySolution(fwd)[1]).toBe(17);
    const rev = find(6, (x) => x.given?.k === 11);
    expect(polySolution(rev)[1]).toBe(14);
    expect(checkPolyPart(rev, 1, 8)).toEqual(wrongWith('subtracted-instead'));
  });
});

describe('poly.7 split with one diagonal', () => {
  it('every valid pair in either order; a side is drew-side; outside is outside-cannot-split; wrong counts wrong-split', () => {
    let sawOut = false, sawWrongSplit = false;
    for (let seed = 0; seed < 500; seed++) {
      const s = gen(7, seed);
      const n = s.vertices.length;
      const p = s.parts[0]!;
      if (p.kind !== 'vertex-pair') throw new Error('pair');
      for (const [a, b] of p.valid) {
        expect(checkPolyPart(s, 0, [a, b])).toEqual(correct);
        expect(checkPolyPart(s, 0, [b, a])).toEqual(correct);
      }
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        if (a === b) { expect(checkPolyPart(s, 0, [a, b])).toEqual(wrongWith('other')); continue; }
        if (p.valid.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) continue;
        const r = checkPolyPart(s, 0, [a, b]);
        if (adjacent(n, a, b)) expect(r).toEqual(wrongWith('drew-side'));
        else if (classifyDiagonal(s.vertices, a, b) === 'out') { expect(r).toEqual(wrongWith('outside-cannot-split')); sawOut = true; }
        else { expect(r).toEqual(wrongWith('wrong-split')); sawWrongSplit = true; }
      }
    }
    expect(sawOut).toBe(true);
    expect(sawWrongSplit).toBe(true);
  });
});

describe('poly.8 convex', () => {
  it('the wrong answer is wrong', () => {
    const s = gen(8, 3);
    const p = s.parts[0]!;
    if (p.kind !== 'tile') throw new Error('tile');
    expect(checkPolyPart(s, 0, 1 - p.answer)).toEqual(wrongWith('other'));
  });
});

describe('poly.9 the quadrilateral from its diagonals', () => {
  const byClass = (c: string) => find(9, (x) => termAt(x.parts[0], (x.parts[0] as { answer: number }).answer) === c);
  it('square: מלבן, מעוין, מקבילית, דלתון are nudges (want-precise), no try used', () => {
    const s = byClass('square');
    for (const t of ['rectangle', 'rhombus', 'parallelogram', 'kite']) expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], t))).toEqual(precise);
    expect(checkPoly(s, { game: 'poly', parts: [indexOfTerm(s.parts[0], 'rectangle')] })).toEqual(precise);
  });
  it('rectangle: מקבילית is a nudge; ריבוע or מעוין is rectangle-perpendicular; דלתון is other', () => {
    const s = byClass('rectangle');
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'parallelogram'))).toEqual(precise);
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'square'))).toEqual(wrongWith('rectangle-perpendicular'));
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'rhombus'))).toEqual(wrongWith('rectangle-perpendicular'));
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'kite'))).toEqual(wrongWith('other'));
  });
  it('rhombus: מקבילית and דלתון are nudges; ריבוע is wrong', () => {
    const s = byClass('rhombus');
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'parallelogram'))).toEqual(precise);
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'kite'))).toEqual(precise);
    expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], 'square'))).toEqual(wrongWith('other'));
  });
  it('parallelogram and kite: every other name is wrong', () => {
    for (const c of ['parallelogram', 'kite']) {
      const s = byClass(c);
      for (const t of ['square', 'rectangle', 'rhombus', 'parallelogram', 'kite']) {
        expect(checkPolyPart(s, 0, indexOfTerm(s.parts[0], t)).verdict).toBe(t === c ? 'correct' : 'wrong');
      }
    }
  });
});

describe('checkPoly, the whole exercise', () => {
  it('a wrong game, a missing parts array or missing parts are wrong', () => {
    const s = gen(5, 7);
    expect(checkPoly(s, { game: 'rect', parts: polySolution(s) }).verdict).toBe('wrong');
    expect(checkPoly(s, { game: 'fact', value: 3 }).verdict).toBe('wrong');
    expect(checkPoly(s, { game: 'poly', parts: [] }).verdict).toBe('wrong');
    expect(checkPoly(s, { game: 'poly', parts: [polySolution(s)[0]!] }).verdict).toBe('wrong');
    expect(checkPoly(s, { game: 'poly', parts: [null, null] }).verdict).toBe('wrong');
  });
  it('the first wrong part decides; expected shows the number answers', () => {
    const s = gen(5, 7);
    const n = s.vertices.length;
    const sol = polySolution(s);
    const r = checkPoly(s, { game: 'poly', parts: [sol[0]!, n - 1] });
    expect(r).toEqual({ verdict: 'wrong', expected: String(n - 3), misconception: 'counted-all-others' });
    const r2 = checkPoly(s, { game: 'poly', parts: [[(s.marked! + 1) % n], n - 1] });
    expect(r2).toMatchObject({ verdict: 'wrong', misconception: 'drew-side' });
  });
});
