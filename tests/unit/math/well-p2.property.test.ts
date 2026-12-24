/**
 * Phase-2 wells (M-WELL): fadd.4–6, fsub.1–2, fmix.1–2. Generator properties over ≥ 2,000 seeds per
 * level × step (+ recovery) against an independent oracle: rationals by BigInt cross-multiplication and
 * the mixed form by BigInt integer division. Level expectations are written out from the pedagogy spec
 * (math-phase2-pedagogy §2.5), not read from the code.
 *
 * The collision rule (plan Review Focus 6): no generated item has a tagged misconception value equal to
 * the answer. Each tagged wrong answer is built here from the spec and must come back `wrong` with its tag.
 */
import { describe, expect, it } from 'vitest';
import type { MathAnswer, MathExerciseRef, MathItemId, MathStep, WellSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { checkWell, FADD_LEVEL_PARAMS, FMIX_LEVEL_PARAMS, FSUB_LEVEL_PARAMS, genWell } from '../../../src/math/well';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
type Skill = 'fadd' | 'fsub' | 'fmix';
const ORDER: Record<string, number> = { 'fadd.4': 3, 'fadd.5': 4, 'fadd.6': 5, 'fsub.1': 0, 'fsub.2': 1, 'fmix.1': 0, 'fmix.2': 1 };
const def = (id: string): LevelDef => ({ id: id as LevelDef['id'], skill: id.split('.')[0] as Skill, order: ORDER[id] ?? 0, biome: 'falls' });
const ref = (id: string, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-${id}` as MathItemId, step, seed, ...(variant ? { variant } : {}) });
const gen = (id: string, seed: number, step: MathStep = 'plain', variant?: 'recovery') => genWell(ref(id, seed, step, variant), def(id));

// ───── the oracle (BigInt, independent of src/math/fractions) ─────
type Q = { p: bigint; q: bigint };
const B = (x: number) => BigInt(x);
const qEq = (x: Q, y: Q) => x.p * y.q === y.p * x.q;
const qAdd = (x: Q, y: Q): Q => ({ p: x.p * y.q + y.p * x.q, q: x.q * y.q });
const qSub = (x: Q, y: Q): Q => ({ p: x.p * y.q - y.p * x.q, q: x.q * y.q });
/** The operands as the child sees them: aWhole + a.n/a.d, and b.n/b.d. */
function operands(s: WellSpec): [Q, Q] {
  const w = B(s.aWhole ?? 0);
  return [{ p: w * B(s.a.d) + B(s.a.n), q: B(s.a.d) }, { p: B(s.b.n), q: B(s.b.d) }];
}
/** The true result of the exercise, from the operands and the operation only. */
function truth(s: WellSpec): Q {
  const [a, b] = operands(s);
  const op = s.op ?? '+';
  return op === '-' ? qSub(a, b) : op === '+' ? qAdd(a, b) : a;
}
/** Mixed form of the truth over the well's denominator D, by integer division. */
function oracleMixed(s: WellSpec) {
  const t = truth(s);
  const D = B(s.a.d);
  // t = N/D exactly (the denominators are all D): N = t.p · D / t.q
  expect((t.p * D) % t.q).toBe(0n);
  const N = (t.p * D) / t.q;
  return { N: Number(N), whole: Number(N / D), n: Number(N % D), d: Number(D) };
}
const valueOf = (whole: number, n: number, d: number): Q => ({ p: B(whole) * B(d) + B(n), q: B(d) });
const ans = (whole: number | null, n: number | null, d: number | null,
  addends?: { an: number | null; ad: number | null; bn: number | null; bd: number | null }): MathAnswer =>
  ({ game: 'well', whole, n, d, ...(addends ? { addends } : {}) });
const pictureAddends = (s: WellSpec) => ({ an: s.a.n, ad: s.a.d, bn: s.b.n, bd: s.b.d });
/** The canonical answer the child types: whole box empty when 0, no fraction part for a whole result. */
function canonical(s: WellSpec): MathAnswer {
  const e = s.expected;
  const hasWhole = s.fields.includes('whole');
  const add = s.ask === 'picture' ? pictureAddends(s) : undefined;
  if (e.n === 0) return hasWhole ? ans(e.whole, null, null, add) : ans(null, e.whole * e.d, e.d, add);
  return ans(hasWhole && e.whole > 0 ? e.whole : null, e.n, e.d, add);
}
const tagOf = (s: WellSpec, a: MathAnswer) => {
  const c = checkWell(s, a);
  return c.verdict === 'wrong' ? c.misconception : c.verdict;
};

interface LevelExpect {
  op: '+' | '-' | 'convert'; form: WellSpec['form']; fields: WellSpec['fields']; minD: number; maxD: number;
}
const EXPECT: Record<string, LevelExpect> = {
  'fadd.4': { op: '+', form: 'fraction-or-whole', fields: ['an', 'ad', 'bn', 'bd', 'n', 'd'], minD: 3, maxD: 8 },
  'fadd.5': { op: '+', form: 'fraction', fields: ['n', 'd'], minD: 11, maxD: 50 },
  'fadd.6': { op: '+', form: 'mixed', fields: ['whole', 'n', 'd'], minD: 3, maxD: 10 },
  'fsub.1': { op: '-', form: 'fraction', fields: ['n', 'd'], minD: 3, maxD: 10 },
  'fsub.2': { op: '-', form: 'fraction', fields: ['n', 'd'], minD: 3, maxD: 10 },
  'fmix.1': { op: 'convert', form: 'mixed', fields: ['whole', 'n', 'd'], minD: 2, maxD: 5 },
  'fmix.2': { op: 'convert', form: 'mixed', fields: ['whole', 'n', 'd'], minD: 2, maxD: 10 },
};
const LEVELS = Object.keys(EXPECT);
const FAVOURED = [12, 15, 17, 21, 36, 42, 50];

describe('the phase-2 well parameters', () => {
  it('fadd has fadd.1 … fadd.6, fsub fsub.1–2, fmix fmix.1–2', () => {
    expect(Object.keys(FADD_LEVEL_PARAMS).sort()).toEqual(['fadd.1', 'fadd.2', 'fadd.3', 'fadd.4', 'fadd.5', 'fadd.6']);
    expect(Object.keys(FSUB_LEVEL_PARAMS).sort()).toEqual(['fsub.1', 'fsub.2']);
    expect(Object.keys(FMIX_LEVEL_PARAMS).sort()).toEqual(['fmix.1', 'fmix.2']);
  });
  it('phase-1 parameters are unchanged (append only)', () => {
    expect(FADD_LEVEL_PARAMS['fadd.1']).toEqual({ form: 'fraction', reduce: false, fields: ['n', 'd'], sum: 'lt1', minD: 3, maxD: 10, wholeShare: 0 });
    expect(FADD_LEVEL_PARAMS['fadd.2']).toEqual({ form: 'fraction-or-whole', reduce: false, fields: ['n', 'd'], sum: 'le1', minD: 2, maxD: 10, wholeShare: 0.3 });
    expect(FADD_LEVEL_PARAMS['fadd.3']).toEqual({ form: 'mixed', reduce: false, fields: ['whole', 'n', 'd'], sum: 'gt1', minD: 3, maxD: 10, wholeShare: 0 });
  });
  it('throws a clear error for an unknown level or a skill that is not a well', () => {
    expect(() => gen('fsub.3', 1)).toThrow(/fsub\.3/);
    expect(() => gen('fmix.3', 1)).toThrow(/fmix\.3/);
    expect(() => gen('fadd.7', 1)).toThrow(/fadd\.7/);
    expect(() => genWell(ref('fsub.1', 1), { ...def('fsub.1'), skill: 'cmp' })).toThrow();
  });
});

for (const id of LEVELS) {
  const ex = EXPECT[id]!;
  describe(`${id} (${ex.op}, ${ex.form})`, () => {
    for (const step of STEPS) {
      it(`${SEEDS} seeds at ${step}: shape, range, oracle value and mixed form, no collisions`, () => {
        const ds = new Set<number>();
        const items = new Set<string>();
        let special = 0; // fadd.5 favoured d · fadd.6 cross · fsub.2 whole minuend 'd/d' · fmix.2 whole result · fadd.4 sum = 1
        let oneMinus = 0; // fsub.2: the '1 − b/d' form
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(id, seed, step);
          const tag = `${id} ${step} #${seed}`;
          expect(s.game).toBe('well');
          expect(s.itemId).toBe(`m-${id}`);
          expect(s.step).toBe(step);
          expect(s.seed).toBe(seed);
          expect(s.variant).toBeUndefined();
          expect(s.timerKey).toBe(ex.op === 'convert' ? 'frac-convert' : 'frac-add'); // the conversion is timed on its own key
          expect(s.op ?? '+').toBe(ex.op);
          expect(s.form).toBe(ex.form);
          expect(s.fields).toEqual(ex.fields);
          expect(s.reduce).toBe(false);
          expect(s.ask).toBe(id === 'fadd.4' ? 'picture' : undefined);
          // same denominator (מכנה) everywhere
          const D = s.a.d;
          expect(s.b.d, tag).toBe(D);
          expect(s.sum.d, tag).toBe(D);
          expect(D, tag).toBeGreaterThanOrEqual(ex.minD);
          expect(D, tag).toBeLessThanOrEqual(ex.maxD);
          ds.add(D);
          for (const x of [s.a.n, s.b.n, s.aWhole ?? 0]) expect(Number.isInteger(x)).toBe(true);
          // the raw result equals the oracle's value; expected is its mixed form by integer division
          const o = oracleMixed(s);
          expect(s.sum, tag).toEqual({ n: o.N, d: D });
          expect(qEq(valueOf(s.expected.whole, s.expected.n, s.expected.d), truth(s)), tag).toBe(true);
          if (ex.form === 'fraction') expect(s.expected, tag).toEqual({ whole: 0, n: o.N, d: D });
          else expect(s.expected, tag).toEqual({ whole: o.whole, n: o.n, d: D });
          // a difference (הפרש) is never 0, and nothing is ever 0 or negative
          expect(o.N, tag).toBeGreaterThan(0);
          items.add(`${s.aWhole ?? 0}|${s.a.n}|${s.b.n}|${D}`);

          // ── per-level ranges ──
          if (ex.op === '+') {
            for (const f of [s.a, s.b]) { expect(f.n, tag).toBeGreaterThanOrEqual(1); expect(f.n, tag).toBeLessThan(D); }
          }
          if (id === 'fadd.4') {
            expect(s.aWhole).toBeUndefined();
            expect(o.N, tag).toBeLessThanOrEqual(D);
            if (o.N === D) special++;
            // no half-shaded bar: counting the empty parts would give the right numerator
            expect(2 * s.a.n, tag).not.toBe(D);
            expect(2 * s.b.n, tag).not.toBe(D);
            expect(2 * o.N, tag).not.toBe(D);
          }
          if (id === 'fadd.5') {
            expect(s.aWhole).toBeUndefined();
            expect(o.N, tag).toBeLessThan(D);
            if (FAVOURED.includes(D)) special++;
          }
          if (id === 'fadd.6') {
            expect(s.aWhole, tag).toBeGreaterThanOrEqual(1);
            expect(s.aWhole, tag).toBeLessThanOrEqual(3);
            if (s.a.n + s.b.n >= D) special++;
          }
          if (id === 'fsub.1') {
            expect(s.aWhole).toBeUndefined();
            expect(s.a.n, tag).toBeLessThan(D);
            expect(s.b.n, tag).toBeGreaterThanOrEqual(1);
            expect(s.b.n, tag).toBeLessThan(s.a.n);
          }
          if (id === 'fsub.2') {
            expect(s.b.n, tag).toBeGreaterThanOrEqual(1);
            expect(s.b.n, tag).toBeLessThan(D);
            if (s.aWhole === 1) { expect(s.a.n, tag).toBe(0); oneMinus++; }
            else { expect(s.aWhole).toBeUndefined(); expect(s.a.n, tag).toBe(D); special++; }
            expect(o.N, tag).toBe(D - s.b.n);
          }
          if (ex.op === 'convert') {
            expect(s.aWhole).toBeUndefined();
            expect(s.b, tag).toEqual({ n: 0, d: D });
            expect(s.sum, tag).toEqual(s.a);
            expect(s.a.n, tag).toBeGreaterThanOrEqual(D); // an improper fraction (≥ 1)
            const q = Number(B(s.a.n) / B(D)), r = Number(B(s.a.n) % B(D));
            expect(q, tag).not.toBe(r); // the swap collision (15/4 → 3 3/4) is rejected
            if (id === 'fmix.1') { expect(q).toBeGreaterThanOrEqual(1); expect(q).toBeLessThanOrEqual(3); expect(r, tag).toBeGreaterThan(0); }
            if (id === 'fmix.2') { expect(q).toBeGreaterThanOrEqual(1); expect(q).toBeLessThanOrEqual(5); if (r === 0) special++; }
          }

          // ── the canonical answer is correct ──
          expect(checkWell(s, canonical(s)), tag).toEqual({ verdict: 'correct' });

          // ── collision rule: every tagged misconception value is wrong, with its tag ──
          const add = s.ask === 'picture' ? pictureAddends(s) : undefined;
          if (ex.op === '+') {
            // adding the denominators: aWhole + (a.n + b.n)/(2d)
            const w = s.aWhole ?? 0;
            expect(tagOf(s, ans(w || null, s.a.n + s.b.n, 2 * D, add)), tag).toBe('added-denominators');
          }
          if (ex.op === '-') {
            expect(tagOf(s, ans(null, o.N, 0)), tag).toBe('subtracted-denominators');
            const [A, Bq] = operands(s);
            const added = qAdd(A, Bq); // (a + b)/d over D
            const aN = Number((added.p * B(D)) / added.q);
            expect(tagOf(s, ans(null, aN, D)), tag).toBe('added-instead');
          }
          if (id === 'fadd.6') {
            // only the fraction part: the whole of the first מחובר is dropped
            const w = s.aWhole!;
            const rest = o.N - w * D;
            const m = { whole: Math.floor(rest / D), n: rest % D };
            expect(tagOf(s, ans(m.whole || null, m.n || null, m.n ? D : null)), tag).toBe('dropped-whole');
            expect(tagOf(s, ans(null, rest, D)), tag).toBe('dropped-whole');
          }
          if (ex.op === 'convert') {
            const q = Math.floor(s.a.n / D), r = s.a.n % D;
            expect(tagOf(s, ans(r, q, D)), tag).toBe('swapped-quotient-remainder');
          }
          if (id === 'fadd.4') {
            // counting the empty parts of the first bar, of the second bar, and of the well
            expect(tagOf(s, ans(null, o.N, D, { ...add!, an: D - s.a.n })), tag).toBe('counted-empty');
            expect(tagOf(s, ans(null, o.N, D, { ...add!, bn: D - s.b.n })), tag).toBe('counted-empty');
            expect(tagOf(s, ans(null, D - o.N, D, add)), tag).toBe('counted-empty');
          }
        }
        // distribution
        const share = special / SEEDS;
        if (id === 'fadd.4') { expect(share).toBeGreaterThan(0.2); expect(share).toBeLessThan(0.4); }
        if (id === 'fadd.5') { expect(share).toBeGreaterThan(0.45); expect(share).toBeLessThan(0.65); }
        if (id === 'fadd.6') { expect(share).toBeGreaterThan(0.33); expect(share).toBeLessThan(0.47); }
        if (id === 'fsub.2') { expect(share).toBeGreaterThan(0.43); expect(oneMinus / SEEDS).toBeGreaterThan(0.43); }
        if (id === 'fmix.2') { expect(share).toBeGreaterThan(0.06); expect(share).toBeLessThan(0.14); }
        expect(items.size).toBeGreaterThan(id === 'fmix.1' ? 12 : 40);
        // every allowed denominator shows up (fadd.5: the favoured ones at least, and plenty of others)
        if (id === 'fadd.5') { for (const d of FAVOURED) expect(ds.has(d), `d=${d}`).toBe(true); expect(ds.size).toBeGreaterThan(30); }
        else for (let d = ex.minD; d <= ex.maxD; d++) expect(ds.has(d), `${id} d=${d}`).toBe(true);
      });
    }

    it('is deterministic: the same ref gives a deep-equal spec', () => {
      for (let seed = 0; seed < 300; seed++) {
        for (const step of STEPS) {
          expect(gen(id, seed, step)).toEqual(gen(id, seed, step));
          expect(gen(id, seed, step, 'recovery')).toEqual(gen(id, seed, step, 'recovery'));
        }
      }
    });

    it(`recovery (${SEEDS} seeds per step): the level below at guided, keyed by the item, answer correct`, () => {
      const [skill, nStr] = id.split('.') as [Skill, string];
      const n = Number(nStr);
      const lowerId = n > 1 ? `${skill}.${n - 1}` : id;
      for (const step of STEPS) {
        for (let seed = 0; seed < SEEDS; seed++) {
          const s = gen(id, seed, step, 'recovery');
          expect(s.itemId).toBe(`m-${id}`);
          expect(s.variant).toBe('recovery');
          expect(s.step).toBe('guided');
          const lower = EXPECT[lowerId];
          if (lower) {
            expect(s.op ?? '+').toBe(lower.op);
            expect(s.form).toBe(lower.form);
            expect(s.fields).toEqual(lower.fields);
          } else {
            // fadd.4 → fadd.3 (phase 1): the mixed sum of two fractions
            expect(s.form).toBe('mixed');
            expect(s.fields).toEqual(['whole', 'n', 'd']);
          }
          // small wells (≤ 6 parts), except the big-denominator level, whose point is the big d
          if (lowerId !== 'fadd.5') expect(s.a.d).toBeLessThanOrEqual(6);
          expect(qEq(valueOf(s.expected.whole, s.expected.n, s.expected.d), truth(s))).toBe(true);
          expect(checkWell(s, canonical(s))).toEqual({ verdict: 'correct' });
        }
      }
    });
  });
}

describe('checker properties over generated specs', () => {
  for (const id of LEVELS) {
    it(`${id}: equal values in other terms are never wrong; off-by-one is wrong`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const s = gen(id, seed);
        const e = s.expected;
        const D = e.d;
        const add = s.ask === 'picture' ? pictureAddends(s) : undefined;
        const tag = `${id} #${seed}`;
        // ×2 in the fraction part: the value is right, a nudge to simplify (no try used)
        if (e.n > 0) expect(checkWell(s, ans(e.whole || null, e.n * 2, D * 2, add)), tag).toEqual({ verdict: 'nudge', reason: 'want-reduced' });
        // lowest terms are always accepted (12/9 → 1 1/3)
        if (e.n > 0) {
          let g = e.n, x = D;
          while (x) [g, x] = [x, g % x];
          expect(checkWell(s, ans(e.whole || null, e.n / g, D / g, add)), tag).toEqual({ verdict: 'correct' });
        }
        // the improper form when a mixed number is asked: whole 0 → want-mixed; a whole short → want-proper
        if (s.form === 'mixed') {
          const N = s.sum.n;
          expect(checkWell(s, ans(null, N, D)), tag).toEqual({ verdict: 'nudge', reason: e.n === 0 ? 'want-whole' : 'want-mixed' });
          if (e.whole >= 2 || (e.whole >= 1 && e.n > 0)) {
            const w = e.whole - 1;
            if (w >= 1) expect(checkWell(s, ans(w, e.n + D, D)), tag).toEqual({ verdict: 'nudge', reason: 'want-proper' });
          }
        }
        // numerator off by one is wrong
        if (e.n > 0) {
          expect(checkWell(s, ans(e.whole || null, e.n + 1, D, add)).verdict, tag).toBe('wrong');
          if (e.n > 1) expect(checkWell(s, ans(e.whole || null, e.n - 1, D, add)).verdict, tag).toBe('wrong');
        }
        // a 0 denominator never crashes and is never correct
        expect(checkWell(s, ans(null, 3, 0, add)).verdict, tag).toBe('wrong');
      }
    });
  }

  it('the expected string is the oracle in LTR display form', () => {
    for (let seed = 0; seed < 500; seed++) {
      for (const id of LEVELS) {
        const s = gen(id, seed);
        const c = checkWell(s, ans(null, 0, 1));
        expect(c.verdict).toBe('wrong');
        if (c.verdict !== 'wrong') continue;
        const o = oracleMixed(s);
        const want = s.form === 'fraction' ? `${o.N}/${o.d}` : o.n === 0 ? String(o.whole) : `${o.whole} ${o.n}/${o.d}`;
        // fadd.4 at exactly one: the fraction-or-whole form displays the whole ('1')
        const want4 = id === 'fadd.4' && o.N === o.d ? '1' : id === 'fadd.4' ? `${o.N}/${o.d}` : want;
        expect(c.expected).toBe(want4);
      }
    }
  });
});
