/**
 * Phase-2 tower levels (math-phase2-pedagogy §2.3): mul.5 (a zero tens digit, a carry into the zero column,
 * the `zero-times` misconception) and mul.6 (the estimate tiles). Property tests over 2,000 seeds per level and
 * step against an independent string-digit / BigInt oracle and string rounding. Never calls tower.ts helpers
 * for the expected values.
 */
import { describe, expect, it } from 'vitest';
import { TOWER_LEVELS, checkTower, genTower, towerParamsFor } from '../../../src/math/tower';
import { MATH_LADDER } from '../../../src/core/types';
import type { MathAnswer, MathCheck, MathExerciseRef, MathLevelId, MathStep, TowerSpec } from '../../../src/core/types';

type Wrong = Extract<MathCheck, { verdict: 'wrong' }>;
/** The wrong-verdict fields (undefined on a correct or nudge verdict). */
const w = (r: MathCheck): Partial<Wrong> => r as Partial<Wrong>;
import type { LevelDef } from '../../../src/math/ladders';

const SEEDS = 2000;
const ORDER = ['mul.1', 'mul.2', 'mul.3', 'mul.4', 'mul.5', 'mul.6'] as const;
type MulLevel = (typeof ORDER)[number];
const P2 = ['mul.5', 'mul.6'] as const;

const def = (id: MulLevel): LevelDef => ({ id: id as MathLevelId, skill: 'mul', order: ORDER.indexOf(id), biome: 'towers' });
const ref = (id: MulLevel, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: `m-${id}`, step, seed, variant } : { itemId: `m-${id}`, step, seed });

// ───────────── Independent oracle (strings + BigInt) ─────────────

const str = (n: number | bigint) => BigInt(n).toString();
/** Digits ones first, from the decimal string. */
const digits = (n: number | bigint): number[] => [...str(n)].reverse().map((c) => c.charCodeAt(0) - 48);
const fromDigits = (ds: readonly (number | null)[]): bigint => BigInt([...ds].reverse().map((d) => d ?? 0).join('') || '0');

/** Schoolbook a × m as digits, ones first (string long multiplication). */
function oracleMul(a: string, m: number): number[] {
  const out: number[] = [];
  let carry = 0;
  for (const ch of [...a].reverse()) {
    const t = (ch.charCodeAt(0) - 48) * m + carry;
    out.push(t % 10);
    carry = Math.floor(t / 10);
  }
  while (carry > 0) { out.push(carry % 10); carry = Math.floor(carry / 10); }
  return out;
}

/** "0 × n = n": every 0 digit of a is multiplied as if it were 1 (string replace), carries propagated. */
const zeroTimesOracle = (a: number, m: number): bigint => BigInt(str(a).replace(/0/g, '1')) * BigInt(m);

/** Carries INTO each column of a × m, ones first (index j = carry into column j). */
function carriesInto(a: number, m: number): number[] {
  const out: number[] = [];
  let carry = 0;
  for (const d of digits(a)) {
    out.push(carry);
    carry = Math.floor((d * m + carry) / 10);
  }
  return out;
}

/** Round to the highest place, half up, on the decimal string: 676 → 700, 950 → 1000, 83 → 80, 95 → 100. */
function roundHighest(n: number): bigint {
  const s = str(n);
  const first = BigInt(s.charCodeAt(0) - 48);
  const up = s.length > 1 && s[1]! >= '5';
  return (first + (up ? 1n : 0n)) * 10n ** BigInt(s.length - 1);
}
/** The first digit followed by zeros: 676 → 600. */
const truncHighest = (n: number): bigint => BigInt(str(n)[0]! + '0'.repeat(str(n).length - 1));

function oracleEstimate(a: number, b: number) {
  const fa = roundHighest(a);
  const fb = roundHighest(b);
  const value = fa * fb;
  const trunc = truncHighest(a) * truncHighest(b);
  return { value, factors: [fa, fb], dropped: value / 10n, third: trunc === value ? value * 10n : trunc, truncCollides: trunc === value };
}

/** The full answer with each floor replaced by the given digits (ones first, from the floor's shift) and the roof summed. */
function answerFromFloors(s: TowerSpec, floorDigits: number[][]): MathAnswer {
  const floors = floorDigits.map((ds, i) => [...Array.from({ length: i }, () => null), ...ds]);
  const roof = s.roof ? digits(floorDigits.reduce((sum, ds, i) => sum + fromDigits(ds) * 10n ** BigInt(i), 0n)) : null;
  return { game: 'tower', floors, roof };
}

function forLevel(id: MulLevel, fn: (spec: TowerSpec, step: MathStep, seed: number) => void, seeds = SEEDS): void {
  for (const step of MATH_LADDER) {
    for (let seed = 0; seed < seeds; seed++) fn(genTower(ref(id, step, seed), def(id)), step, seed);
  }
}

// ─────────────────────────────── Shared shape ───────────────────────────────

describe('mul.5 / mul.6: 3 digits × 12–99, the schoolbook tower (oracle)', () => {
  for (const id of P2) {
    describe(id, () => {
      it('a: 3 digits, not ending in 0; b: 12–99, ones digit ≠ 0; answer = a × b (BigInt) ≤ 100,000', () => {
        forLevel(id, (s) => {
          expect(str(s.a)).toMatch(/^[1-9]\d[1-9]$/);
          expect(s.b).toBeGreaterThanOrEqual(12);
          expect(s.b).toBeLessThanOrEqual(99);
          expect(s.b % 10).not.toBe(0);
          expect(BigInt(s.answer)).toBe(BigInt(s.a) * BigInt(s.b));
          expect(s.answer).toBeLessThanOrEqual(100_000);
          expect(s.timerKey).toBe('vertical-mul');
        });
      });

      it('floors and roof reassemble to the oracle\'s long multiplication', () => {
        forLevel(id, (s) => {
          const bd = digits(s.b);
          expect(s.floors).toHaveLength(2);
          s.floors.forEach((f, i) => {
            expect(f.shift).toBe(i);
            expect(BigInt(f.value)).toBe(BigInt(s.a) * BigInt(bd[i]!));
            expect(f.cols.slice(f.shift).map((c) => c.result)).toEqual(oracleMul(str(s.a), bd[i]!));
            expect(f.cols.slice(f.shift).map((c) => c.regroupIn).slice(0, 3)).toEqual(carriesInto(s.a, bd[i]!));
          });
          expect(s.roof!.map((c) => c.result)).toEqual(digits(s.answer));
        });
      });

      it('the filled answer is correct; a blank one is wrong', () => {
        forLevel(id, (s) => {
          const full = answerFromFloors(s, digits(s.b).map((m) => oracleMul(str(s.a), m)));
          expect(checkTower(s, full).verdict).toBe('correct');
          expect(checkTower(s, { game: 'tower', floors: [[], []], roof: [] }).verdict).toBe('wrong');
        }, 300);
      });

      it('deterministic per (itemId, step, seed)', () => {
        for (const step of MATH_LADDER) {
          for (let seed = 0; seed < 50; seed++) expect(genTower(ref(id, step, seed), def(id))).toEqual(genTower(ref(id, step, seed), def(id)));
        }
      });

      it('varied: many distinct exercises', () => {
        const seen = new Set<string>();
        // the exercise depends on the seed, not the step
        for (let seed = 0; seed < SEEDS; seed++) seen.add(`${genTower(ref(id, 'plain', seed), def(id)).a}×${genTower(ref(id, 'plain', seed), def(id)).b}`);
        expect(seen.size).toBeGreaterThan(1200);
      });
    });
  }
});

// ─────────────────────────────── mul.5 ───────────────────────────────

describe('mul.5: a zero tens digit with a carry into the zero column', () => {
  it('the tens digit of a is 0 (string) and at least one floor carries into it', () => {
    forLevel('mul.5', (s) => {
      expect(str(s.a)[1]).toBe('0');
      const into = digits(s.b).map((m) => carriesInto(s.a, m)[1]!);
      expect(into.some((c) => c > 0), `${s.a}×${s.b}`).toBe(true);
      // the spec carries it too: the zero column of some floor has regroupIn > 0
      expect(s.floors.some((f) => f.cols[f.shift + 1]!.regroupIn > 0)).toBe(true);
    });
  });

  it('the zero column writes only the carry: result = carry-in (0 × n = 0)', () => {
    forLevel('mul.5', (s) => {
      s.floors.forEach((f) => {
        const c = f.cols[f.shift + 1]!;
        expect(c.top).toBe(0);
        expect(c.result).toBe(c.regroupIn);
      });
    });
  });

  it('no collision: the zero-times value of each floor and of the whole product never equals the answer', () => {
    let collisions = 0;
    forLevel('mul.5', (s) => {
      digits(s.b).forEach((m, i) => {
        if (zeroTimesOracle(s.a, m) === BigInt(s.floors[i]!.value)) collisions++;
      });
      if (zeroTimesOracle(s.a, s.b) === BigInt(s.answer)) collisions++;
    });
    expect(collisions).toBe(0);
  });

  it('a zero-times floor (either floor, or both) is tagged zero-times', () => {
    forLevel('mul.5', (s) => {
      const bd = digits(s.b);
      const right = bd.map((m) => oracleMul(str(s.a), m));
      const wrong = bd.map((m) => digits(zeroTimesOracle(s.a, m)));
      for (const pick of [[wrong[0]!, right[1]!], [right[0]!, wrong[1]!], wrong]) {
        const r = checkTower(s, answerFromFloors(s, pick));
        expect(r.verdict).toBe('wrong');
        expect(w(r).misconception, `${s.a}×${s.b}`).toBe('zero-times');
        expect(w(r).expected).toBe(String(s.answer));
      }
    }, 700);
  });

  it('dropping the carry into the zero column is still forgot-carry, never zero-times', () => {
    let tagged = 0;
    forLevel('mul.5', (s) => {
      const bd = digits(s.b);
      bd.forEach((m, i) => {
        const into = carriesInto(s.a, m)[1]!;
        if (into === 0) return;
        // write 0 in the zero column (the carry dropped), carries after it follow what was written
        const ad = digits(s.a);
        const ds: number[] = [];
        let carry = 0;
        ad.forEach((d, j) => {
          const t = d * m + (j === 1 ? 0 : carry);
          ds.push(t % 10);
          carry = Math.floor(t / 10);
        });
        if (carry > 0) ds.push(carry);
        const floors = bd.map((mm, k) => (k === i ? ds : oracleMul(str(s.a), mm)));
        const r = checkTower(s, answerFromFloors(s, floors));
        expect(r.verdict).toBe('wrong');
        expect(w(r).misconception, `${s.a}×${s.b} floor ${i}`).toBe('forgot-carry');
        tagged++;
      });
    }, 300);
    expect(tagged).toBeGreaterThanOrEqual(900);
  });

  it('has no estimate', () => {
    forLevel('mul.5', (s) => { expect(s.estimate).toBeUndefined(); }, 200);
  });

  it('the carry into the zero column comes from both floors sometimes, and from one floor only sometimes', () => {
    let both = 0;
    let one = 0;
    forLevel('mul.5', (s) => {
      const n = digits(s.b).filter((m) => carriesInto(s.a, m)[1]! > 0).length;
      if (n === 2) both++; else one++;
    }, 1000);
    expect(both).toBeGreaterThan(300);
    expect(one).toBeGreaterThan(300);
  });
});

// ─────────────────────────────── mul.6 ───────────────────────────────

describe('mul.6: the estimate (each factor rounded to its highest place, half up)', () => {
  it('value and factors match string rounding; options are the 3 oracle tiles, distinct positive integers', () => {
    forLevel('mul.6', (s) => {
      const o = oracleEstimate(s.a, s.b);
      const e = s.estimate!;
      expect(e).toBeDefined();
      expect(BigInt(e.value)).toBe(o.value);
      expect(e.factors.map((f) => BigInt(f))).toEqual(o.factors);
      expect(BigInt(e.factors[0]) * BigInt(e.factors[1])).toBe(BigInt(e.value));
      expect(e.options).toHaveLength(3);
      expect(new Set(e.options).size).toBe(3);
      for (const v of e.options) expect(Number.isSafeInteger(v) && v > 0).toBe(true);
      expect(e.options.map((v) => BigInt(v)).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)))
        .toEqual([o.value, o.dropped, o.third].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
    });
  });

  it('cross-check: the rounding agrees with Math.round-free arithmetic (n rounded at its top place)', () => {
    forLevel('mul.6', (s) => {
      for (const n of [s.a, s.b]) {
        const p = 10 ** (str(n).length - 1);
        const want = Math.floor(n / p) * p + (n % p >= p / 2 ? p : 0);
        expect(BigInt(want)).toBe(roundHighest(n));
      }
    }, 300);
  });

  it('the truncation collision is replaced by a zero added, and both branches occur', () => {
    let collide = 0;
    let plain = 0;
    forLevel('mul.6', (s) => {
      const o = oracleEstimate(s.a, s.b);
      if (o.truncCollides) {
        collide++;
        expect(s.estimate!.options).toContain(Number(o.value * 10n));
      } else {
        plain++;
        expect(s.estimate!.options).toContain(Number(truncHighest(s.a) * truncHighest(s.b)));
      }
    });
    expect(collide).toBeGreaterThan(100);
    expect(plain).toBeGreaterThan(1000);
  });

  it('the correct tile is not always in the same place (each position ≥ 20%)', () => {
    const at = [0, 0, 0];
    let n = 0;
    forLevel('mul.6', (s) => { at[s.estimate!.options.indexOf(s.estimate!.value)]!++; n++; });
    for (const k of at) expect(k / n).toBeGreaterThan(0.2);
  });

  it('the estimate never decides correctness: any picked tile (or none) with a right tower is correct', () => {
    forLevel('mul.6', (s) => {
      const base = answerFromFloors(s, digits(s.b).map((m) => oracleMul(str(s.a), m)));
      for (const pick of [...s.estimate!.options, null, undefined, 12345]) {
        const r = checkTower(s, { ...base, estimate: pick } as MathAnswer);
        expect(r.verdict).toBe('correct');
      }
      const blank: MathAnswer = { game: 'tower', floors: [[], []], roof: [], estimate: s.estimate!.value };
      expect(checkTower(s, blank).verdict).toBe('wrong');
    }, 300);
  });

  it('the estimate is close: within a factor of 2.5 of the real product', () => {
    forLevel('mul.6', (s) => {
      const r = s.estimate!.value / s.answer;
      expect(r).toBeGreaterThan(0.4);
      expect(r).toBeLessThan(2.5);
    });
  });
});

// ─────────────────────────────── Params and recovery ───────────────────────────────

describe('params and recovery', () => {
  it('TOWER_LEVELS has mul.5 and mul.6 as in the pedagogy spec; the phase-1 levels have no p2 flags', () => {
    expect(TOWER_LEVELS['mul.5']).toMatchObject({ aDigits: [3, 3], bDigits: 2, bRange: [12, 99], carries: null, maxProduct: 100_000, aZeroTens: true, zeroColumnCarry: true });
    expect(TOWER_LEVELS['mul.6']).toMatchObject({ aDigits: [3, 3], bDigits: 2, bRange: [12, 99], carries: null, maxProduct: 100_000, estimate: true });
    for (const id of ['mul.1', 'mul.2', 'mul.3', 'mul.4']) {
      const p = TOWER_LEVELS[id]!;
      expect(p.aZeroTens).toBeUndefined();
      expect(p.zeroColumnCarry).toBeUndefined();
      expect(p.estimate).toBeUndefined();
    }
  });

  it('phase-1 levels never get an estimate', () => {
    for (const id of ['mul.1', 'mul.2', 'mul.3', 'mul.4'] as const) {
      forLevel(id, (s) => { expect(s.estimate).toBeUndefined(); }, 200);
    }
  });

  it('mul.5 recovery is a guided mul.4 exercise; mul.6 recovery a guided mul.5 one (no estimate)', () => {
    expect(towerParamsFor(def('mul.5'), { itemId: 'm-mul.5', variant: 'recovery' })).toBe(TOWER_LEVELS['mul.4']);
    expect(towerParamsFor(def('mul.6'), { itemId: 'm-mul.6', variant: 'recovery' })).toBe(TOWER_LEVELS['mul.5']);
    expect(towerParamsFor(def('mul.5'), { itemId: 'm-mul.6', variant: 'recovery' })).toBe(TOWER_LEVELS['mul.5']);
    for (let seed = 0; seed < SEEDS; seed++) {
      const r5 = genTower(ref('mul.5', 'solo', seed, 'recovery'), def('mul.5'));
      expect(r5.step).toBe('guided');
      expect(r5.itemId).toBe('m-mul.5');
      expect(str(r5.a)).toHaveLength(3);
      expect(r5.estimate).toBeUndefined();
      const r6 = genTower(ref('mul.6', 'plain', seed, 'recovery'), def('mul.6'));
      expect(r6.step).toBe('guided');
      expect(r6.itemId).toBe('m-mul.6');
      expect(r6.variant).toBe('recovery');
      expect(str(r6.a)[1]).toBe('0');
      expect(r6.estimate).toBeUndefined();
    }
  });
});
