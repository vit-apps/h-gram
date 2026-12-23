/**
 * checkRect / checkRectPart (M-RECT): hand-built specs for every nudge, every misconception tag (in the checking
 * order of pedagogy §3.1), the three equivalent perimeter forms, missing and malformed answers, and leading zeros.
 * The specs follow the RectSpec contract and the part keys documented in src/math/rect.ts.
 */
import { describe, expect, it } from 'vitest';
import type { MathPart, MathTile, Misconception, PartValue, RectSpec, UnitFamily } from '../../../src/core/types';
import { checkRect, checkRectPart, rectSolution } from '../../../src/math/rect';

const base = { itemId: 'm-rect.4', step: 'plain', seed: 0, timerKey: 'area-perimeter' } as const;
const num = (key: string, answer: number, unit?: { family: UnitFamily; square: boolean }): MathPart =>
  ({ kind: 'number', key, answer, ...(unit ? { unit } : {}) });
const tile = (key: string, options: MathTile[], answer: number): MathPart => ({ kind: 'tile', key, options, answer });
const m = (...xs: string[]): MathTile[] => xs.map((math) => ({ math }));
const units = (f: UnitFamily): MathTile[] => [{ term: f }, { term: `${f}-sq` }];

function spec(over: Partial<RectSpec> & Pick<RectSpec, 'ask' | 'parts'>): RectSpec {
  return { ...base, game: 'rect', shape: 'rect', w: 6, h: 2, unit: 'cm', grid: false, labels: [0, 1], given: {}, ...over } as RectSpec;
}
const wrong = (expected: string, misconception: Misconception, index: number) =>
  ({ verdict: 'wrong', expected, misconception, cells: [{ row: 'part', col: index }] });
const part = (s: RectSpec, i: number, v: PartValue) => checkRectPart(s, i, v);
const tagOf = (s: RectSpec, i: number, v: PartValue): Misconception | undefined => {
  const r = part(s, i, v);
  return r.verdict === 'wrong' ? r.misconception : undefined;
};
const seen = new Set<Misconception>();
const note = (t: Misconception | undefined): Misconception | undefined => { if (t) seen.add(t); return t; };

// AP1: 6 ס"מ × 2 ס"מ → 6 × 2 = 12 סמ"ר; 6 + 2 + 6 + 2 = 16 ס"מ
const ap1 = (perimTile = '6 + 2 + 6 + 2'): RectSpec => spec({
  ask: 'both',
  parts: [
    tile('area-exercise', m('6 + 2', '6 × 2', '6 + 2 + 6 + 2'), 1),
    num('area', 12),
    tile('area-unit', units('cm'), 1),
    tile('perimeter-exercise', m('6 × 2', perimTile, '6 + 2'), 1),
    num('perimeter', 16),
    tile('perimeter-unit', units('cm'), 0),
  ],
});

describe('rect.4 (AP1 6 × 2): exercise tile + number + unit tile, twice', () => {
  const s = ap1();
  it('the solution is correct, part by part and as a whole', () => {
    expect(rectSolution(s)).toEqual([1, 12, 1, 1, 16, 0]);
    expect(checkRect(s, { game: 'rect', parts: rectSolution(s) })).toEqual({ verdict: 'correct' });
  });
  it('the area exercise tiles: a + b + a + b is the swap, a + b counts two sides', () => {
    expect(part(s, 0, 1)).toEqual({ verdict: 'correct' });
    expect(part(s, 0, 2)).toEqual(wrong('6 × 2', 'area-perimeter-swap', 0));
    expect(part(s, 0, 0)).toEqual(wrong('6 × 2', 'half-perimeter', 0));
  });
  it('the area number: 16 is the perimeter, 8 is half of it, 13 is other', () => {
    expect(part(s, 1, 12)).toEqual({ verdict: 'correct' });
    expect(part(s, 1, 16)).toEqual(wrong('12', 'area-perimeter-swap', 1));
    expect(part(s, 1, 8)).toEqual(wrong('12', 'half-perimeter', 1));
    expect(part(s, 1, 13)).toEqual(wrong('12', 'other', 1));
  });
  it('a wrong unit after a right number is a nudge (want-unit), never a miss', () => {
    expect(part(s, 2, 0)).toEqual({ verdict: 'nudge', reason: 'want-unit' });
    expect(part(s, 5, 1)).toEqual({ verdict: 'nudge', reason: 'want-unit' });
    expect(checkRect(s, { game: 'rect', parts: [1, 12, 0, 1, 16, 1] })).toEqual({ verdict: 'nudge', reason: 'want-unit' });
  });
  it('the right unit with a wrong number is wrong (the number decides)', () => {
    expect(checkRect(s, { game: 'rect', parts: [1, 13, 1, 1, 16, 0] })).toEqual(wrong('12', 'other', 1));
  });
  it('a wrong number and a wrong unit is wrong, not a nudge', () => {
    expect(checkRect(s, { game: 'rect', parts: [1, 12, 1, 1, 12, 1] })).toEqual(wrong('16', 'area-perimeter-swap', 4));
  });
  it('the perimeter number: 12 is the area, 8 counts two sides', () => {
    expect(note(tagOf(s, 4, 12))).toBe('area-perimeter-swap');
    expect(note(tagOf(s, 4, 8))).toBe('half-perimeter');
  });
  it('the perimeter exercise tiles: a × b is the swap, a + b counts two sides', () => {
    expect(part(s, 3, 0)).toEqual(wrong('6 + 2 + 6 + 2', 'area-perimeter-swap', 3));
    expect(part(s, 3, 2)).toEqual(wrong('6 + 2 + 6 + 2', 'half-perimeter', 3));
  });
  it('all 3 equivalent perimeter forms are accepted as the right tile', () => {
    for (const f of ['6 + 2 + 6 + 2', '2 × (6 + 2)', '2 × 6 + 2 × 2']) {
      const t = ap1(f);
      expect(part(t, 3, 1), f).toEqual({ verdict: 'correct' });
      expect(checkRect(t, { game: 'rect', parts: rectSolution(t) })).toEqual({ verdict: 'correct' });
    }
  });
  it('an equivalent perimeter form shown at another index is accepted too (a right value is never wrong)', () => {
    const t = spec({ ask: 'both', parts: [tile('perimeter-exercise', m('2 × (6 + 2)', '6 × 2', '2 × 6 + 2 × 2'), 0), num('perimeter', 16)] });
    expect(part(t, 0, 2)).toEqual({ verdict: 'correct' });
  });
  it('several wrong parts: the first one is reported, every wrong part is in cells', () => {
    const r = checkRect(s, { game: 'rect', parts: [2, 16, 1, 1, 16, 0] });
    expect(r).toEqual({ verdict: 'wrong', expected: '6 × 2', misconception: 'area-perimeter-swap',
      cells: [{ row: 'part', col: 0 }, { row: 'part', col: 1 }] });
  });
  it('missing and malformed answers are wrong, never a crash', () => {
    expect(checkRect(s, { game: 'rect', parts: [] }).verdict).toBe('wrong');
    expect(checkRect(s, { game: 'rect', parts: [1, null, 1, 1, 16, 0] }).verdict).toBe('wrong');
    expect(checkRect(s, { game: 'poly', parts: rectSolution(s) }).verdict).toBe('wrong');
    expect(checkRect(s, { game: 'fact', value: 12 }).verdict).toBe('wrong');
    expect(part(s, 1, null)).toEqual(wrong('12', 'other', 1));
    expect(part(s, 1, [12, 12])).toEqual(wrong('12', 'other', 1));
    expect(part(s, 0, 7)).toMatchObject({ verdict: 'wrong' });
    expect(part(s, 0, null)).toMatchObject({ verdict: 'wrong' });
    expect(part(s, 2, null)).toMatchObject({ verdict: 'wrong' });
    expect(part(s, 99, 1)).toMatchObject({ verdict: 'wrong' });
  });
  it('leading zeros are ignored (the keypad value "012" is the number 12)', () => {
    expect(part(s, 1, Number('012'))).toEqual({ verdict: 'correct' });
    expect(part(s, 4, Number('0016'))).toEqual({ verdict: 'correct' });
  });
});

describe('a square (rect.4, side 5): s × 2 is doubled-side', () => {
  const s = spec({
    shape: 'square', w: 5, h: 5, labels: [2], ask: 'both',
    parts: [
      tile('area-exercise', m('5 × 2', '5 × 5', '5 × 4'), 1), num('area', 25), tile('area-unit', units('m'), 1),
      tile('perimeter-exercise', m('5 + 5 + 5 + 5', '5 × 5', '5 × 2'), 0), num('perimeter', 20), tile('perimeter-unit', units('m'), 0),
    ],
    unit: 'm',
  });
  it('area: 20 is the swap, 10 the doubled side', () => {
    expect(note(tagOf(s, 1, 20))).toBe('area-perimeter-swap');
    expect(note(tagOf(s, 1, 10))).toBe('doubled-side');
    expect(tagOf(s, 0, 0)).toBe('doubled-side');
    expect(tagOf(s, 0, 2)).toBe('area-perimeter-swap');
  });
  it('perimeter: 25 is the swap, 10 the doubled side; both square perimeter forms are right', () => {
    expect(tagOf(s, 4, 25)).toBe('area-perimeter-swap');
    expect(tagOf(s, 4, 10)).toBe('doubled-side');
    expect(tagOf(s, 3, 1)).toBe('area-perimeter-swap');
    expect(tagOf(s, 3, 2)).toBe('doubled-side');
    const t = spec({ ...s, parts: [tile('perimeter-exercise', m('5 × 5', '5 × 4', '5 × 2'), 1), num('perimeter', 20)] });
    expect(part(t, 0, 1)).toEqual({ verdict: 'correct' });
  });
});

describe('rect.2 on a grid (4 × 3 → 14)', () => {
  const s = spec({ w: 4, h: 3, grid: true, labels: [], ask: 'perimeter', parts: [num('perimeter', 14, { family: 'cm', square: false })] });
  it('10 counts the border squares, 12 is the area, 7 half the fence', () => {
    expect(part(s, 0, 14)).toEqual({ verdict: 'correct' });
    expect(note(tagOf(s, 0, 10))).toBe('counted-border-squares');
    expect(tagOf(s, 0, 12)).toBe('area-perimeter-swap');
    expect(tagOf(s, 0, 7)).toBe('half-perimeter');
  });
  it('a grid square (3): 8 border squares, 9 the area, 6 the doubled side', () => {
    const q = spec({ shape: 'square', w: 3, h: 3, grid: true, labels: [], ask: 'perimeter', parts: [num('perimeter', 12)] });
    expect(tagOf(q, 0, 8)).toBe('counted-border-squares');
    expect(tagOf(q, 0, 9)).toBe('area-perimeter-swap');
    expect(tagOf(q, 0, 6)).toBe('doubled-side');
  });
  it('without a grid the border-square slip is not named', () => {
    const t = spec({ ...s, grid: false });
    expect(tagOf(t, 0, 10)).toBe('other');
  });
  it('tags are checked in order: when two values coincide (a 5 × 2 plot, which the generator rejects) the swap wins', () => {
    const t = spec({ w: 5, h: 2, grid: true, labels: [], ask: 'perimeter', parts: [num('perimeter', 14)] });
    // area 10 = border squares 2 × (5 + 2) − 4 = 10
    expect(tagOf(t, 0, 10)).toBe('area-perimeter-swap');
  });
});

describe('rect.1 on a grid (4 × 3 → 12)', () => {
  const s = spec({ w: 4, h: 3, grid: true, labels: [], ask: 'area', parts: [num('area', 12, { family: 'cm', square: true })] });
  it('14 is the fence, 7 half of it', () => {
    expect(part(s, 0, 12)).toEqual({ verdict: 'correct' });
    expect(tagOf(s, 0, 14)).toBe('area-perimeter-swap');
    expect(tagOf(s, 0, 7)).toBe('half-perimeter');
    expect(tagOf(s, 0, 10)).toBe('other');
  });
});

describe('rect.3 missing sides (AP2 8, 3)', () => {
  const s = spec({ w: 8, h: 3, labels: [0, 1], ask: 'sides',
    parts: [num('side-2', 8, { family: 'cm', square: false }), num('side-3', 3, { family: 'cm', square: false })] });
  it('opposite sides are equal', () => {
    expect(checkRect(s, { game: 'rect', parts: [8, 3] })).toEqual({ verdict: 'correct' });
    expect(checkRect(s, { game: 'rect', parts: [3, 8] })).toEqual({ verdict: 'wrong', expected: '8', misconception: 'other',
      cells: [{ row: 'part', col: 0 }, { row: 'part', col: 1 }] });
  });
});

describe('rect.6 reverse square', () => {
  // TP: the perimeter is 28 → side 7 → area 49
  const p28 = spec({ shape: 'square', w: 7, h: 7, labels: [], ask: 'reverse-square', given: { perimeter: 28 },
    parts: [num('side', 7, { family: 'cm', square: false }), num('area', 49, { family: 'cm', square: true })] });
  it('perimeter 28 → area 49: 7 stopped at the side, 28 the given, 14 the doubled side; side 14 counts two sides', () => {
    expect(checkRect(p28, { game: 'rect', parts: [7, 49] })).toEqual({ verdict: 'correct' });
    expect(note(tagOf(p28, 1, 7))).toBe('stopped-at-side');
    expect(tagOf(p28, 1, 28)).toBe('area-perimeter-swap');
    expect(tagOf(p28, 1, 14)).toBe('doubled-side');
    expect(tagOf(p28, 0, 14)).toBe('half-perimeter');
  });
  // TP: the area is 36 → side 6 → perimeter 24
  const a36 = spec({ shape: 'square', w: 6, h: 6, labels: [], ask: 'reverse-square', given: { area: 36 },
    parts: [num('side', 6), num('perimeter', 24)] });
  it('area 36 → perimeter 24: 9 is the area divided by 4, 36 the given, 12 the doubled side, 6 the side', () => {
    expect(note(tagOf(a36, 1, 9))).toBe('divided-area-by-4');
    expect(tagOf(a36, 1, 36)).toBe('area-perimeter-swap');
    expect(tagOf(a36, 1, 12)).toBe('doubled-side');
    expect(tagOf(a36, 1, 6)).toBe('stopped-at-side');
    expect(tagOf(a36, 0, 9)).toBe('divided-area-by-4');
    expect(tagOf(a36, 0, 18)).toBe('doubled-side');
  });
  it('the plain form (one box) is checked the same way', () => {
    const t = spec({ ...a36, parts: [num('perimeter', 24)] });
    expect(part(t, 0, 24)).toEqual({ verdict: 'correct' });
    expect(tagOf(t, 0, 9)).toBe('divided-area-by-4');
    expect(tagOf(t, 0, 6)).toBe('stopped-at-side');
  });
});

describe('rect.7 reverse rectangle', () => {
  const a24 = spec({ w: 6, h: 4, labels: [1], ask: 'reverse-rect', given: { area: 24, side: 4 }, parts: [num('side', 6), num('perimeter', 20)] });
  it('area 24, side 4 → 6 → perimeter 20', () => {
    expect(checkRect(a24, { game: 'rect', parts: [6, 20] })).toEqual({ verdict: 'correct' });
    expect(tagOf(a24, 0, 8)).toBe('area-perimeter-swap'); // 24 read as a perimeter: 12 − 4
    expect(tagOf(a24, 0, 20)).toBe('half-perimeter');     // 24 read as a + b
    expect(tagOf(a24, 1, 24)).toBe('area-perimeter-swap');
    expect(tagOf(a24, 1, 10)).toBe('half-perimeter');
    expect(tagOf(a24, 1, 6)).toBe('stopped-at-side');
  });
  const p30 = spec({ w: 9, h: 6, labels: [3], ask: 'reverse-rect', given: { perimeter: 30, side: 6 }, parts: [num('side', 9), num('area', 54)] });
  it('perimeter 30, side 6 → 9 → area 54', () => {
    expect(checkRect(p30, { game: 'rect', parts: [9, 54] })).toEqual({ verdict: 'correct' });
    expect(tagOf(p30, 0, 5)).toBe('area-perimeter-swap');
    expect(tagOf(p30, 0, 24)).toBe('half-perimeter');
    expect(tagOf(p30, 1, 30)).toBe('area-perimeter-swap');
    expect(tagOf(p30, 1, 15)).toBe('half-perimeter');
    expect(tagOf(p30, 1, 9)).toBe('stopped-at-side');
    expect(note(tagOf(p30, 1, 53))).toBe('other');
  });
});

describe('rect.8 "פי" multiple choice (AP2 (4): width 10, 3 times as long)', () => {
  const s = spec({ w: 30, h: 10, labels: [1], ask: 'times', given: { side: 10, factor: 3 },
    parts: [tile('area', m('30', '13', '300', '26'), 2)] });
  it('300 is right; 30 the length only, 13 "ב־3", 26 the perimeter of 10 × 3', () => {
    expect(part(s, 0, 2)).toEqual({ verdict: 'correct' });
    expect(part(s, 0, 0)).toEqual(wrong('300', 'length-only', 0));
    expect(note(tagOf(s, 0, 1))).toBe('times-vs-more');
    expect(tagOf(s, 0, 3)).toBe('area-perimeter-swap');
    seen.add('length-only');
  });
  it('the replacement tile w × (w + k) is "ב־" read for "פי" (width 4, factor 4: 16 = 2 × (4 + 4))', () => {
    const t = spec({ w: 16, h: 4, labels: [1], ask: 'times', given: { side: 4, factor: 4 },
      parts: [tile('area', m('64', '16', '8', '32'), 0)] });
    expect(tagOf(t, 0, 3)).toBe('times-vs-more');
    expect(tagOf(t, 0, 1)).toBe('length-only');
  });
});

describe('coverage', () => {
  it('every rect misconception tag was named at least once above', () => {
    const all: Misconception[] = ['area-perimeter-swap', 'half-perimeter', 'doubled-side', 'counted-border-squares',
      'stopped-at-side', 'divided-area-by-4', 'times-vs-more', 'length-only', 'other'];
    seen.add('area-perimeter-swap').add('half-perimeter').add('doubled-side');
    for (const t of all) expect(seen.has(t), t).toBe(true);
  });
});
