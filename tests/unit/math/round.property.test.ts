/**
 * Rounding and the product estimate (math-phase2-pedagogy §3.4), task M-ROUND.
 * Property tests over 2,000 seeds per level and step (+ recovery) against an independent oracle:
 * string rounding per place (half up) cross-checked with Math.round(n / p) * p. The trap shares are measured.
 * Hand-built checker tests cover every tag (wrong-place, truncated, double-rounding, not-zeroed, other).
 * Level expectations are written out from the pedagogy table, not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { MathExerciseRef, MathLevelId, MathPart, MathStep, RoundSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { ROUND_LEVEL_PARAMS, checkRound, checkRoundPart, genRound, roundSolution } from '../../../src/math/round';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
type Place = 10 | 100 | 1000 | 10000;

const def = (n: number): LevelDef => ({ id: `round.${n}` as MathLevelId, skill: 'round', order: n - 1, biome: 'towers' });
const ref = (n: number, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: `m-round.${n}`, step, seed, variant } : { itemId: `m-round.${n}`, step, seed });
const gen = (n: number, step: MathStep, seed: number, variant?: 'recovery') => genRound(ref(n, step, seed, variant), def(n));

// ───────────── Independent oracle (decimal strings + BigInt) ─────────────

const zerosOf = (p: number) => String(p).length - 1;

/** Half-up rounding on the decimal string: keep the head, look at the deciding digit, append zeros. */
function strRound(n: number, p: number): number {
  const s = String(n);
  const k = zerosOf(p);
  const head = s.length > k ? s.slice(0, s.length - k) : '0';
  const dec = s.length >= k ? (s[s.length - k] ?? '0') : '0';
  let h = BigInt(head);
  if (dec >= '5') h += 1n;
  return Number(h * 10n ** BigInt(k));
}
/** Both oracles must agree, or the oracle itself is broken. */
function oracle(n: number, p: number): number {
  const a = strRound(n, p);
  const b = Math.round(n / p) * p;
  if (a !== b) throw new Error(`oracle disagreement ${n} @ ${p}: ${a} vs ${b}`);
  return a;
}
const decidingDigit = (n: number, p: number): string => {
  const s = String(n); const i = s.length - zerosOf(p);
  return i >= 0 && i < s.length ? s[i]! : '0';
};
/** More than one digit at or above the place changes (padded strings). */
function isCascadeAt(n: number, p: number): boolean {
  const r = String(oracle(n, p)); const s = String(n).padStart(r.length, '0');
  const k = zerosOf(p);
  let diff = 0;
  for (let i = 0; i < r.length - k; i++) if (r[i] !== s[i]) diff++;
  return diff > 1;
}
const isTrapAt = (n: number, p: number) => p >= 100 && strRound(strRound(n, p / 10), p) !== strRound(n, p);
const KEY: Record<Place, string> = { 10: 'tens', 100: 'hundreds', 1000: 'thousands', 10000: 'ten-thousands' };
const highest = (x: number) => 10 ** (String(x).length - 1);

const tileNum = (part: MathPart, i: number): string => {
  if (part.kind !== 'tile') throw new Error('not a tile');
  const t = part.options[i]!;
  if (!('math' in t)) throw new Error('not a math tile');
  return t.math;
};

// ───────────── Level expectations (pedagogy §3.4) ─────────────

interface NumExpect { places: Place[][]; digits: [number, number]; half: number; cascade: number; trap: number; min4?: number }
const NUM: Record<1 | 2 | 3, NumExpect> = {
  1: { places: [[10]], digits: [2, 3], half: 0.2, cascade: 0, trap: 0 },
  2: { places: [[10], [100]], digits: [3, 4], half: 0.2, cascade: 0.3, trap: 0 },
  3: { places: [[10, 100, 1000, 10000]], digits: [4, 5], half: 0.2, cascade: 0.3, trap: 0.3, min4: 5000 },
};
const TOL = 0.045;

function checkNumberSpec(s: RoundSpec, e: NumExpect, step: MathStep): { half: boolean; cascade: boolean; trap: boolean } {
  expect(s.game).toBe('round');
  expect(s.timerKey).toBe('rounding');
  expect(s.product).toBeUndefined();
  expect(e.places.map((x) => x.join(','))).toContain(s.places.join(','));
  const len = String(s.n).length;
  expect(Number.isInteger(s.n) && s.n > 0).toBe(true);
  expect(len).toBeGreaterThanOrEqual(e.digits[0]);
  expect(len).toBeLessThanOrEqual(e.digits[1]);
  if (e.min4 && len === 4) expect(s.n).toBeGreaterThanOrEqual(e.min4);
  expect(s.parts).toHaveLength(s.places.length);
  let half = false; let cascade = false; let trap = false;
  s.places.forEach((p, i) => {
    expect(s.n % p).not.toBe(0);
    const want = oracle(s.n, p);
    const part = s.parts[i]!;
    expect(part.key).toBe(KEY[p]);
    if (step === 'guided') {
      expect(part.kind).toBe('tile');
      if (part.kind !== 'tile') return;
      const lo = Number(String(s.n).slice(0, Math.max(0, String(s.n).length - zerosOf(p))) || '0') * p;
      expect([tileNum(part, 0), tileNum(part, 1)]).toEqual([String(lo), String(lo + p)]);
      expect(tileNum(part, part.answer)).toBe(String(want));
    } else {
      expect(part.kind).toBe('number');
      if (part.kind === 'number') expect(part.answer).toBe(want);
    }
    if (decidingDigit(s.n, p) === '5') half = true;
    if (isCascadeAt(s.n, p)) cascade = true;
    if (s.places.length > 1 && isTrapAt(s.n, p)) trap = true;
  });
  return { half, cascade, trap };
}

function solves(s: RoundSpec): void {
  const sol = roundSolution(s);
  sol.forEach((v, i) => expect(checkRoundPart(s, i, v)).toEqual({ verdict: 'correct' }));
  expect(checkRound(s, { game: 'round', parts: sol })).toEqual({ verdict: 'correct' });
}

describe('round.1–3: generator vs the string oracle', () => {
  for (const lvl of [1, 2, 3] as const) {
    for (const step of STEPS) {
      it(`round.${lvl} @ ${step}: answers, stations and feature shares over ${SEEDS} seeds`, () => {
        const e = NUM[lvl];
        let half = 0; let cascade = 0; let trap = 0; let four = 0;
        const placeCount = new Map<string, number>();
        for (let seed = 1; seed <= SEEDS; seed++) {
          const s = gen(lvl, step, seed);
          expect(s.step).toBe(step);
          expect(s.itemId).toBe(`m-round.${lvl}`);
          const f = checkNumberSpec(s, e, step);
          if (f.half) half++;
          if (f.cascade) cascade++;
          if (f.trap) trap++;
          if (String(s.n).length === 4) four++;
          placeCount.set(s.places.join(','), (placeCount.get(s.places.join(',')) ?? 0) + 1);
          solves(s);
        }
        expect(Math.abs(half / SEEDS - e.half)).toBeLessThan(TOL);
        if (e.cascade === 0) expect(cascade).toBe(0);
        else expect(Math.abs(cascade / SEEDS - e.cascade)).toBeLessThan(TOL);
        if (lvl === 3) {
          expect(Math.abs(trap / SEEDS - e.trap)).toBeLessThan(TOL);
          expect(Math.abs(four / SEEDS - 0.2)).toBeLessThan(TOL);
        }
        if (lvl === 2) for (const pl of ['10', '100']) expect((placeCount.get(pl) ?? 0) / SEEDS).toBeGreaterThan(0.4);
      });
    }
  }

  it('round.3 traps are nameable: the double-rounding value is not a neighbouring place rounding', () => {
    for (const step of STEPS) {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = gen(3, step, seed);
        const traps = s.places.filter((p) => isTrapAt(s.n, p));
        if (traps.length === 0) continue;
        const named = traps.some((p) => {
          const dr = strRound(strRound(s.n, p / 10), p);
          return dr !== strRound(s.n, p * 10) && dr !== strRound(s.n, p / 10);
        });
        expect(named).toBe(true);
        const i = s.places.indexOf(traps.find((p) => {
          const dr = strRound(strRound(s.n, p / 10), p);
          return dr !== strRound(s.n, p * 10);
        })!);
        if (i < 0 || step === 'guided') continue;
        const p = s.places[i]!;
        const r = checkRoundPart(s, i, strRound(strRound(s.n, p / 10), p));
        expect(r).toMatchObject({ verdict: 'wrong', misconception: 'double-rounding' });
      }
    }
  });

  it('is deterministic in (itemId, step, seed, variant)', () => {
    for (const lvl of [1, 2, 3, 4]) {
      for (const step of STEPS) {
        for (let seed = 1; seed <= 200; seed++) expect(gen(lvl, step, seed)).toEqual(gen(lvl, step, seed));
      }
    }
  });

  it('the level table has round.1–4', () => {
    expect(Object.keys(ROUND_LEVEL_PARAMS).sort()).toEqual(['round.1', 'round.2', 'round.3', 'round.4']);
  });
});

describe('recovery: one level easier, at guided', () => {
  it(`round.1 recovery: two digits, no half, no cascade (${SEEDS} seeds)`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = gen(1, 'plain', seed, 'recovery');
      expect(s.step).toBe('guided');
      expect(s.variant).toBe('recovery');
      expect(s.itemId).toBe('m-round.1');
      expect(String(s.n)).toHaveLength(2);
      expect(decidingDigit(s.n, 10)).not.toBe('5');
      expect(isCascadeAt(s.n, 10)).toBe(false);
      checkNumberSpec(s, NUM[1], 'guided');
      solves(s);
    }
  });
  for (const lvl of [2, 3] as const) {
    it(`round.${lvl} recovery plays a round.${lvl - 1} exercise (${SEEDS} seeds)`, () => {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = gen(lvl, 'solo', seed, 'recovery');
        expect(s.step).toBe('guided');
        expect(s.itemId).toBe(`m-round.${lvl}`);
        checkNumberSpec(s, NUM[(lvl - 1) as 1 | 2], 'guided');
        solves(s);
      }
    });
  }
  it(`round.4 recovery plays a round.3 table (${SEEDS} seeds)`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = gen(4, 'plain', seed, 'recovery');
      expect(s.step).toBe('guided');
      checkNumberSpec(s, NUM[3], 'guided');
      solves(s);
    }
  });
});

// ───────────── round.4: the estimate ─────────────

const parsePair = (m: string): [number, number] => {
  const mm = /^(\d+) × (\d+)$/.exec(m);
  if (!mm) throw new Error(`bad tile ${m}`);
  return [Number(mm[1]), Number(mm[2])];
};

describe('round.4: estimate a product', () => {
  for (const step of STEPS) {
    it(`round.4 @ ${step}: estimate tiles and value over ${SEEDS} seeds`, () => {
      let half = 0; let trap = 0; let three = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = gen(4, step, seed);
        expect(s.game).toBe('round');
        expect(s.timerKey).toBe('rounding');
        const [a, b] = s.product!;
        expect([2, 3]).toContain(String(a).length);
        expect(String(b)).toHaveLength(2);
        expect(a % highest(a)).not.toBe(0);
        expect(b % highest(b)).not.toBe(0);
        expect(s.n).toBe(a * b);
        expect(s.places).toEqual([highest(a), highest(b)]);
        const ca = oracle(a, highest(a)); const cb = oracle(b, highest(b));
        // no cascade at round.4: the rounded factor keeps its number of digits
        expect(String(ca)).toHaveLength(String(a).length);
        expect(String(cb)).toHaveLength(2);
        const est = parts(s);
        if (step === 'solo') {
          expect(s.parts).toHaveLength(1);
        } else {
          expect(s.parts).toHaveLength(2);
          const t = s.parts[0]!;
          expect(t.kind).toBe('tile');
          expect(t.key).toBe('exercise');
          if (t.kind === 'tile') {
            expect(t.options).toHaveLength(3);
            const strs = t.options.map((_, i) => tileNum(t, i));
            expect(new Set(strs).size).toBe(3);
            expect(parsePair(tileNum(t, t.answer))).toEqual([ca, cb]);
            for (const m of strs) {
              const [fa, fb] = parsePair(m);
              expect(fa).toBeGreaterThan(0);
              expect(fb).toBeGreaterThan(0);
            }
          }
        }
        expect(est.kind).toBe('number');
        expect(est.key).toBe('estimate');
        if (est.kind === 'number') expect(est.answer).toBe(ca * cb);
        if (decidingDigit(a, highest(a)) === '5' || decidingDigit(b, highest(b)) === '5') half++;
        if (String(a).length === 3 && isTrapAt(a, 100)) trap++;
        if (String(a).length === 3) three++;
        solves(s);
      }
      expect(Math.abs(half / SEEDS - 0.2)).toBeLessThan(TOL);
      expect(Math.abs(trap / SEEDS - 0.2)).toBeLessThan(TOL);
      expect(three / SEEDS).toBeGreaterThan(0.4);
    });
  }
  it('the worksheet item 676 × 83 → 700 × 80 = 56000', () => {
    const s = estimateSpec(676, 83, ['600 × 80', '700 × 80', '680 × 80'], 1);
    expect(checkRoundPart(s, 0, 1)).toEqual({ verdict: 'correct' });
    expect(checkRoundPart(s, 1, 56000)).toEqual({ verdict: 'correct' });
  });
});

function parts(s: RoundSpec): MathPart {
  return s.parts[s.parts.length - 1]!;
}

// ───────────── Hand-built checker tests ─────────────

function numSpec(n: number, places: Place[], step: MathStep = 'plain'): RoundSpec {
  return {
    game: 'round', itemId: 'm-round.3', step, seed: 1, timerKey: 'rounding', n, places,
    parts: places.map((p): MathPart => {
      const answer = oracle(n, p);
      if (step !== 'guided') return { kind: 'number', key: KEY[p], answer };
      const lo = n - (n % p);
      return { kind: 'tile', key: KEY[p], options: [{ math: String(lo) }, { math: String(lo + p) }], answer: answer === lo ? 0 : 1 };
    }),
  };
}
function estimateSpec(a: number, b: number, tiles: string[] | null, answer = 0): RoundSpec {
  const ca = oracle(a, highest(a)); const cb = oracle(b, highest(b));
  const ps: MathPart[] = [];
  if (tiles) ps.push({ kind: 'tile', key: 'exercise', options: tiles.map((math) => ({ math })), answer });
  ps.push({ kind: 'number', key: 'estimate', answer: ca * cb });
  return { game: 'round', itemId: 'm-round.4', step: tiles ? 'plain' : 'solo', seed: 1, timerKey: 'rounding',
    n: a * b, places: [highest(a) as Place, highest(b) as Place], product: [a, b], parts: ps };
}
const tag = (s: RoundSpec, i: number, v: number | null | number[]) => {
  const r = checkRoundPart(s, i, v as never);
  return r.verdict === 'wrong' ? r.misconception : r.verdict;
};

describe('checkRoundPart: every tag on hand-built answers', () => {
  it('correct, and the full number is required (48,300, not 483)', () => {
    const s = numSpec(48278, [100]);
    expect(tag(s, 0, 48300)).toBe('correct');
    expect(tag(s, 0, 483)).toBe('other');
    const r = checkRoundPart(s, 0, 483);
    expect(r).toEqual({ verdict: 'wrong', expected: '48300', cells: [{ row: 'part', col: 0 }], misconception: 'other' });
  });
  it('truncated: rounded down when the deciding digit is 5 or more', () => {
    expect(tag(numSpec(47, [10]), 0, 40)).toBe('truncated');
    expect(tag(numSpec(45, [10]), 0, 40)).toBe('truncated');
    expect(tag(numSpec(2950, [100]), 0, 2900)).toBe('truncated');
    // never "truncated" when the right rounding is down
    expect(tag(numSpec(44, [10]), 0, 30)).toBe('other');
  });
  it('wrong-place: the value is the rounding at a neighbouring place', () => {
    expect(tag(numSpec(2347, [100]), 0, 2350)).toBe('wrong-place');
    expect(tag(numSpec(2347, [10]), 0, 2300)).toBe('wrong-place');
    expect(tag(numSpec(69794, [1000]), 0, 69800)).toBe('wrong-place');
    expect(tag(numSpec(69794, [1000]), 0, 70000)).toBe('correct');
  });
  it('a collision is simply correct: 51,396 is 51,400 for tens and for hundreds', () => {
    const s = numSpec(51396, [10, 100, 1000, 10000]);
    expect(tag(s, 0, 51400)).toBe('correct');
    expect(tag(s, 1, 51400)).toBe('correct');
    expect(tag(s, 2, 51000)).toBe('correct');
    expect(tag(s, 3, 50000)).toBe('correct');
  });
  it('double-rounding: rounded from the previous column (48,450 → 48,500 → 49,000)', () => {
    const s = numSpec(48450, [10, 100, 1000, 10000]);
    expect(tag(s, 1, 48500)).toBe('correct');
    expect(tag(s, 2, 49000)).toBe('double-rounding');
    expect(tag(s, 2, 48000)).toBe('correct');
    // the chain from the tens: 1,445 → 1,450 → 1,500
    expect(tag(numSpec(1445, [100]), 0, 1500)).toBe('double-rounding');
    // the full chain across columns: 1,445 → 1,450 → 1,500 → 2,000 for thousands
    expect(tag(numSpec(1445, [1000]), 0, 2000)).toBe('double-rounding');
  });
  it('not-zeroed: the place digit is right but the lower digits were kept', () => {
    expect(tag(numSpec(48278, [100]), 0, 48378)).toBe('not-zeroed');
    expect(tag(numSpec(69794, [100]), 0, 69894)).toBe('not-zeroed');
  });
  it('the 4-digit number at ten-thousands: 9,257 → 10,000', () => {
    const s = numSpec(9257, [10, 100, 1000, 10000]);
    expect(roundSolution(s)).toEqual([9260, 9300, 9000, 10000]);
    expect(tag(s, 2, 10000)).toBe('wrong-place');
  });
  it('invalid values are wrong (other), never a crash', () => {
    const s = numSpec(47, [10]);
    for (const v of [null, -50, 49.5, Number.NaN, [50], [5, 0]]) expect(tag(s, 0, v as never)).toBe('other');
    expect(checkRoundPart(s, 5, 50)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkRoundPart(s, -1, 50)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
  });
  it('guided station tiles: truncated for the lower station, double-rounding or other for the upper', () => {
    const s = numSpec(47, [10], 'guided');
    expect(tag(s, 0, 1)).toBe('correct');
    expect(tag(s, 0, 0)).toBe('truncated');
    expect(tag(numSpec(43, [10], 'guided'), 0, 1)).toBe('other');
    const t = numSpec(48450, [10, 100, 1000, 10000], 'guided');
    expect(tag(t, 2, 1)).toBe('double-rounding');
    expect(tag(t, 2, 0)).toBe('correct');
    expect(checkRoundPart(t, 2, 1)).toMatchObject({ expected: '48000' });
    for (const v of [2, -1, 0.5, null]) expect(tag(s, 0, v)).toBe('other');
  });
  it('the leading-zero-free number value: 050 is just 50', () => {
    expect(tag(numSpec(47, [10]), 0, Number('050'))).toBe('correct');
  });
});

describe('round.4 checks', () => {
  const tiles = ['600 × 80', '700 × 80', '680 × 80', '700 × 90', '600 × 90'];
  const s = estimateSpec(676, 83, tiles, 1);
  it('tile tags', () => {
    expect(tag(s, 0, 1)).toBe('correct');
    expect(tag(s, 0, 0)).toBe('truncated');
    expect(tag(s, 0, 2)).toBe('wrong-place');
    expect(tag(s, 0, 3)).toBe('other');
    expect(tag(s, 0, 4)).toBe('other');
    expect(checkRoundPart(s, 0, 0)).toMatchObject({ expected: '700 × 80' });
  });
  it('number tags', () => {
    expect(tag(s, 1, 56000)).toBe('correct');
    expect(tag(s, 1, 48000)).toBe('truncated');
    expect(tag(s, 1, 680 * 80)).toBe('wrong-place');
    expect(tag(s, 1, 56108)).toBe('other');
    expect(tag(s, 1, 5600)).toBe('other');
  });
  it('double-rounding of a factor: 649 → 650 → 700', () => {
    const t = estimateSpec(649, 32, ['600 × 30', '700 × 30', '500 × 30'], 0);
    expect(tag(t, 0, 1)).toBe('double-rounding');
    expect(tag(t, 1, 700 * 30)).toBe('double-rounding');
    expect(tag(t, 1, 600 * 30)).toBe('correct');
  });
  it('solo: one number part', () => {
    const t = estimateSpec(676, 83, null);
    expect(t.parts).toHaveLength(1);
    expect(tag(t, 0, 56000)).toBe('correct');
    expect(tag(t, 0, 48000)).toBe('truncated');
  });
});

describe('checkRound: the whole answer', () => {
  const s = numSpec(48450, [10, 100, 1000, 10000]);
  it('correct when every part is correct', () => {
    expect(checkRound(s, { game: 'round', parts: [48450, 48500, 48000, 50000] })).toEqual({ verdict: 'correct' });
  });
  it('wrong parts are listed, the tag is the first wrong part', () => {
    const r = checkRound(s, { game: 'round', parts: [48450, 48500, 49000, 40000] });
    expect(r).toEqual({
      verdict: 'wrong', expected: '48450   48500   48000   50000',
      cells: [{ row: 'part', col: 2 }, { row: 'part', col: 3 }], misconception: 'double-rounding',
    });
  });
  it('a missing part, a wrong game or a short array is wrong (other)', () => {
    expect(checkRound(s, { game: 'round', parts: [48450, 48500, 48000] })).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkRound(s, { game: 'rect', parts: [48450, 48500, 48000, 50000] })).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkRound(s, { game: 'fact', value: 1 })).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkRound(s, { game: 'round', parts: [48450, null, 48000, 50000] })).toMatchObject({
      verdict: 'wrong', cells: [{ row: 'part', col: 1 }], misconception: 'other' });
  });
  it('round.4 expected text is the estimate exercise', () => {
    const t = estimateSpec(676, 83, ['600 × 80', '700 × 80', '680 × 80'], 1);
    expect(checkRound(t, { game: 'round', parts: [0, 48000] })).toMatchObject({
      verdict: 'wrong', expected: '700 × 80 = 56000', misconception: 'truncated' });
  });
});
