/**
 * Order of operations (סדר פעולות חשבון), M-OPS. Property tests over ≥ 2,000 seeds per level × step,
 * plus the recovery variant, against an independent oracle written here (math-phase2-pedagogy §3.3, §8):
 *   - a tokenizer + shunting-yard evaluator over the DISPLAYED token string, in BigInt rationals;
 *   - the three alternative evaluators (ignored-parentheses, left-to-right, mul-before-div), each its
 *     own small function, never imported from src;
 *   - a display-based readiness rule ("both neighbours are numbers, and no neighbouring operator binds
 *     first"), used to walk every legal step order and to derive the expected tag of every illegal tap.
 * The level expectations are written out from the pedagogy table, not read from the code.
 */
import { describe, expect, it } from 'vitest';
import type { MathExerciseRef, MathStep, Misconception, OpsSpec } from '../../../src/core/types';
import type { LevelDef } from '../../../src/math/ladders';
import { MATH_LEVELS } from '../../../src/math/ladders';
import { checkOps, genOps, OPS_LEVEL_PARAMS, opsSolution, opsStep, parseOpsExpr } from '../../../src/math/ops';

const SEEDS = 2000;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const LEVELS = [1, 2, 3, 4, 5];

const def = (n: number): LevelDef => ({ id: `ops.${n}`, skill: 'ops', order: n - 1, biome: 'village' });
const ref = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): MathExerciseRef =>
  ({ itemId: `m-ops.${n}`, step, seed, ...(variant ? { variant } : {}) });
const gen = (n: number, seed: number, step: MathStep = 'plain', variant?: 'recovery'): OpsSpec =>
  genOps(ref(n, seed, step, variant), def(n));

// ---------------------------------------------------------------------------------------------
// The independent oracle
// ---------------------------------------------------------------------------------------------

type Sym = '+' | '−' | '×' | ':';
type Tok = { k: 'n'; v: bigint } | { k: 'op'; s: Sym } | { k: '(' } | { k: ')' };

/** Render the spec's tokens as the child sees them (LTR row). */
function display(spec: OpsSpec): string {
  return spec.tokens.map((t) => {
    if (t.t === 'num') return String(t.v);
    if (t.t === '(' || t.t === ')') return t.t;
    const node = spec.nodes.find((n) => n.id === t.node);
    if (!node) throw new Error(`token points at a missing node ${t.node}`);
    return node.op === '-' ? '−' : node.op;
  }).join(' ');
}

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  for (const m of s.matchAll(/\d+|[+\-−×:()]|\S/g)) {
    const x = m[0];
    if (/^\d+$/.test(x)) out.push({ k: 'n', v: BigInt(x) });
    else if (x === '(' || x === ')') out.push({ k: x });
    else if (x === '+' || x === '×' || x === ':') out.push({ k: 'op', s: x });
    else if (x === '-' || x === '−') out.push({ k: 'op', s: '−' });
    else throw new Error(`unexpected character ${x} in ${s}`);
  }
  return out;
}

interface Rat { n: bigint; d: bigint }
const ratGcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
function rat(n: bigint, d: bigint): Rat {
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = ratGcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
function apply(s: Sym, a: Rat, b: Rat): Rat {
  switch (s) {
    case '+': return rat(a.n * b.d + b.n * a.d, a.d * b.d);
    case '−': return rat(a.n * b.d - b.n * a.d, a.d * b.d);
    case '×': return rat(a.n * b.n, a.d * b.d);
    case ':': return rat(a.n * b.d, a.d * b.n);
  }
}
const isNat = (r: Rat): boolean => r.d === 1n && r.n >= 0n;

interface Applied { s: Sym; a: Rat; b: Rat; r: Rat }
interface Eval { value: Rat; applied: Applied[] }

/** Shunting-yard (Dijkstra), all operators left-associative, `prec` decides the binding. */
function shuntingYard(toks: Tok[], prec: Record<Sym, number>): Eval {
  const rpn: Tok[] = [];
  const stack: Tok[] = [];
  for (const t of toks) {
    if (t.k === 'n') rpn.push(t);
    else if (t.k === 'op') {
      for (;;) {
        const top = stack[stack.length - 1];
        if (top && top.k === 'op' && prec[top.s] >= prec[t.s]) rpn.push(stack.pop()!);
        else break;
      }
      stack.push(t);
    } else if (t.k === '(') stack.push(t);
    else {
      for (;;) {
        const top = stack.pop();
        if (!top) throw new Error('unbalanced )');
        if (top.k === '(') break;
        rpn.push(top);
      }
    }
  }
  while (stack.length) {
    const top = stack.pop()!;
    if (top.k === '(') throw new Error('unbalanced (');
    rpn.push(top);
  }
  const vals: Rat[] = [];
  const applied: Applied[] = [];
  for (const t of rpn) {
    if (t.k === 'n') vals.push({ n: t.v, d: 1n });
    else if (t.k === 'op') {
      const b = vals.pop(), a = vals.pop();
      if (!a || !b) throw new Error('malformed expression');
      const r = apply(t.s, a, b);
      applied.push({ s: t.s, a, b, r });
      vals.push(r);
    }
  }
  if (vals.length !== 1) throw new Error('malformed expression');
  return { value: vals[0]!, applied };
}

const STANDARD: Record<Sym, number> = { '+': 1, '−': 1, '×': 2, ':': 2 };
const FLAT: Record<Sym, number> = { '+': 1, '−': 1, '×': 1, ':': 1 };
const STRICT: Record<Sym, number> = { '+': 2, '−': 1, '×': 4, ':': 3 };

/** A wrong-order value counts only when the child could have got it: every step a natural number. */
function naturalOrNull(e: Eval | null): number | null {
  if (!e) return null;
  if (!e.applied.every((x) => isNat(x.r)) || !isNat(e.value)) return null;
  return Number(e.value.n);
}
function safe(f: () => Eval): Eval | null {
  try { return f(); } catch { return null; }
}

/** The correct value of the displayed expression. */
function oracle(s: string): Eval { return shuntingYard(tokenize(s), STANDARD); }

/** Alternative 1: the same tokens without the parentheses. */
function altIgnoredParentheses(s: string): number | null {
  return naturalOrNull(safe(() => shuntingYard(tokenize(s).filter((t) => t.k !== '(' && t.k !== ')'), STANDARD)));
}
/** Alternative 2: strictly left to right, parentheses honoured. */
function altLeftToRight(s: string): number | null {
  return naturalOrNull(safe(() => shuntingYard(tokenize(s), FLAT)));
}
/** Alternative 3: × before :, and + before −, parentheses honoured. */
function altMulBeforeDiv(s: string): number | null {
  return naturalOrNull(safe(() => shuntingYard(tokenize(s), STRICT)));
}
const ALTS: [Misconception, (s: string) => number | null][] = [
  ['ignored-parentheses', altIgnoredParentheses],
  ['left-to-right', altLeftToRight],
  ['mul-before-div', altMulBeforeDiv],
];

/** The tag the spec's final-mode check must give for a wrong value (first matching alternative). */
function expectedTag(s: string, value: number): Misconception {
  for (const [tag, f] of ALTS) if (f(s) === value) return tag;
  return 'other';
}

// Display walk: the expression as a row of tokens, collapsed one operation at a time.
type DTok = { k: 'n'; v: number } | { k: 'op'; s: Sym; node: number } | { k: '(' } | { k: ')' };
function displayTokens(spec: OpsSpec): DTok[] {
  return spec.tokens.map((t): DTok => {
    if (t.t === 'num') return { k: 'n', v: t.v };
    if (t.t === 'op') {
      const op = spec.nodes.find((n) => n.id === t.node)!.op;
      return { k: 'op', s: op === '-' ? '−' : op, node: t.node };
    }
    return { k: t.t };
  });
}
const PREC = (s: Sym): number => (s === '×' || s === ':' ? 2 : 1);
const isAdd = (s: Sym): boolean => s === '+' || s === '−';

/** Is the operator at display index i the one to do now (or one of them)? */
function ready(row: DTok[], i: number): boolean {
  const op = row[i]!;
  if (op.k !== 'op') return false;
  const L = row[i - 1], R = row[i + 1];
  if (!L || !R || L.k !== 'n' || R.k !== 'n') return false;
  const lo = row[i - 2], ro = row[i + 2];
  if (lo && lo.k === 'op' && PREC(lo.s) >= PREC(op.s)) return false;
  if (ro && ro.k === 'op' && PREC(ro.s) > PREC(op.s)) return false;
  return true;
}

/** The misconception of tapping the operator at i when it is not ready (display reasoning only). */
function tapTag(row: DTok[], i: number): Misconception {
  const op = row[i] as Extract<DTok, { k: 'op' }>;
  if (row[i - 1]?.k === ')' || row[i + 1]?.k === '(') return 'ignored-parentheses';
  const lo = row[i - 2], ro = row[i + 2];
  const blockers: Sym[] = [];
  if (lo && lo.k === 'op' && PREC(lo.s) >= PREC(op.s)) blockers.push(lo.s);
  if (ro && ro.k === 'op' && PREC(ro.s) > PREC(op.s)) blockers.push(ro.s);
  if (isAdd(op.s) && blockers.some((b) => !isAdd(b))) return 'left-to-right';
  return 'mul-before-div';
}

function collapse(row: DTok[], i: number): { row: DTok[]; value: number } {
  const L = row[i - 1] as { k: 'n'; v: number }, R = row[i + 1] as { k: 'n'; v: number };
  const op = row[i] as Extract<DTok, { k: 'op' }>;
  const r = apply(op.s, { n: BigInt(L.v), d: 1n }, { n: BigInt(R.v), d: 1n });
  if (!isNat(r)) throw new Error('a legal step gave a non-natural value');
  const value = Number(r.n);
  let next: DTok[] = [...row.slice(0, i - 1), { k: 'n', v: value }, ...row.slice(i + 2)];
  const j = i - 1;
  if (next[j - 1]?.k === '(' && next[j + 1]?.k === ')') next = [...next.slice(0, j - 1), next[j]!, ...next.slice(j + 2)];
  return { row: next, value };
}
const rowText = (row: DTok[]): string => row.map((t) => (t.k === 'n' ? String(t.v) : t.k === 'op' ? t.s : t.k)).join(' ');

// ---------------------------------------------------------------------------------------------
// Level expectations (from the pedagogy table)
// ---------------------------------------------------------------------------------------------

interface LevelExpect { ops: [number, number]; parens: number; kinds: Sym[]; mulDiv: 'none' | 'one-not-first' | 'some' | 'chain'; trap: Misconception[] }
const EXPECT: Record<number, LevelExpect> = {
  1: { ops: [2, 2], parens: 0, kinds: ['+', '−'], mulDiv: 'none', trap: ['mul-before-div'] },
  2: { ops: [2, 2], parens: 0, kinds: ['+', '−', '×', ':'], mulDiv: 'one-not-first', trap: ['left-to-right'] },
  3: { ops: [2, 3], parens: 1, kinds: ['+', '−', '×', ':'], mulDiv: 'some', trap: ['ignored-parentheses'] },
  4: { ops: [3, 4], parens: 0, kinds: ['+', '−', '×', ':'], mulDiv: 'chain', trap: ['mul-before-div'] },
  5: { ops: [4, 4], parens: 1, kinds: ['+', '−', '×', ':'], mulDiv: 'some', trap: ['ignored-parentheses', 'left-to-right', 'mul-before-div'] },
};

function bites(s: string, answer: number, tags: Misconception[]): boolean {
  return ALTS.some(([tag, f]) => {
    if (!tags.includes(tag)) return false;
    const v = f(s);
    return v !== null && v !== answer;
  });
}

/** Every structural and numeric rule of §3.3 for one spec; returns the ×1 / :1 counts for the share test. */
function checkSpec(spec: OpsSpec, lv: LevelExpect, maxValue: number): { muls: number; ones: number } {
  const s = display(spec);
  const toks = tokenize(s);
  const ops = toks.filter((t): t is Extract<Tok, { k: 'op' }> => t.k === 'op');
  expect(ops.length, s).toBeGreaterThanOrEqual(lv.ops[0]);
  expect(ops.length, s).toBeLessThanOrEqual(lv.ops[1]);
  expect(toks.filter((t) => t.k === '(').length, s).toBe(lv.parens);
  for (const o of ops) expect(lv.kinds, s).toContain(o.s);
  const md = ops.map((o) => o.s === '×' || o.s === ':');
  if (lv.mulDiv === 'none') expect(md.some(Boolean), s).toBe(false);
  if (lv.mulDiv === 'one-not-first') {
    expect(md.filter(Boolean).length, s).toBe(1);
    expect(md[0], s).toBe(false);
  }
  if (lv.mulDiv === 'some' || lv.mulDiv === 'chain') {
    expect(md.some(Boolean), s).toBe(true);
    expect(md.some((x) => !x), s).toBe(true);
  }
  if (lv.mulDiv === 'chain') expect(md.some((x, i) => x && md[i + 1]), s).toBe(true);

  // Every number shown is a natural number 1..maxValue.
  for (const t of toks) if (t.k === 'n') { expect(t.v >= 1n && t.v <= BigInt(maxValue), s).toBe(true); }
  // The oracle value, and every intermediate a natural number 1..maxValue; × and : from the table.
  const e = oracle(s);
  expect(isNat(e.value), s).toBe(true);
  expect(Number(e.value.n), s).toBe(spec.answer);
  let muls = 0, ones = 0;
  for (const x of e.applied) {
    expect(isNat(x.r) && x.r.n >= 1n && x.r.n <= BigInt(maxValue), `${s}: ${x.a.n} ${x.s} ${x.b.n}`).toBe(true);
    if (x.s === '×') {
      expect(x.a.n >= 1n && x.a.n <= 10n && x.b.n >= 1n && x.b.n <= 10n, `${s}: factors`).toBe(true);
      muls++; if (x.a.n === 1n || x.b.n === 1n) ones++;
    }
    if (x.s === ':') {
      expect(x.b.n >= 1n && x.b.n <= 10n && x.r.n >= 1n && x.r.n <= 10n, `${s}: divisor, quotient`).toBe(true);
      muls++; if (x.b.n === 1n) ones++;
    }
  }

  // The tree is consistent with the tokens.
  expect(spec.nodes.length).toBe(ops.length);
  const opTokNodes = spec.tokens.flatMap((t) => (t.t === 'op' ? [t.node] : []));
  expect(new Set(opTokNodes).size).toBe(ops.length);
  expect([...opTokNodes].sort((a, b) => a - b)).toEqual(spec.nodes.map((n) => n.id).sort((a, b) => a - b));
  const root = spec.nodes.find((n) => n.id === spec.root);
  expect(root, 'root node').toBeDefined();
  expect(root!.value).toBe(spec.answer);
  const leaves = spec.nodes.flatMap((n) => [n.left, n.right]).flatMap((r) => ('leaf' in r ? [r.leaf] : []));
  const numIdx = spec.tokens.flatMap((t, i) => (t.t === 'num' ? [i] : []));
  expect([...leaves].sort((a, b) => a - b)).toEqual(numIdx);
  return { muls, ones };
}

describe('the ops ladder parameters', () => {
  it('cover exactly ops.1 … ops.5', () => {
    expect(Object.keys(OPS_LEVEL_PARAMS).sort()).toEqual(['ops.1', 'ops.2', 'ops.3', 'ops.4', 'ops.5']);
  });
  it('every ops level in MATH_LEVELS has parameters (once the ladder lists them)', () => {
    for (const d of MATH_LEVELS.ops) expect(OPS_LEVEL_PARAMS[d.id], d.id).toBeDefined();
  });
  it('the trap share and the value cap are those of the pedagogy spec', () => {
    for (const p of Object.values(OPS_LEVEL_PARAMS)) {
      expect(p.trapShare).toBe(0.7);
      expect(p.maxValue).toBe(100);
    }
  });
  it('throws a clear error for an unknown level or a wrong skill', () => {
    expect(() => gen(9, 1)).toThrow(/ops\.9/);
    expect(() => genOps(ref(1, 1), { ...def(1), skill: 'add' })).toThrow();
  });
});

describe('the independent oracle itself', () => {
  it('evaluates the worksheet examples of §3.3', () => {
    const cases: [string, number][] = [
      ['48 − 20 + 5', 33], ['40 − 18 : 3', 34], ['6 + 4 × 5', 26], ['(23 − 18) × 4 + 9 × 6', 74],
      ['30 : (5 × 2) + 9', 12], ['24 : 3 × 2 + 21 : 7', 19], ['27 : 3 × 6 + 16 : 8', 56],
      ['48 − 18 : 3 × 4 : 1', 24], ['80 − 5 × 6 + (18 : 3)', 56], ['10 + (58 − 18) : 5 × 2', 26],
      ['48 − 3 × (54 : 6) + 5', 26], ['36 : 6 + 20 × 3 − 2', 64],
    ];
    for (const [s, v] of cases) expect(oracle(s).value, s).toEqual({ n: BigInt(v), d: 1n });
  });
  it('the alternatives give the classic wrong answers', () => {
    expect(altMulBeforeDiv('48 − 20 + 5')).toBe(23);
    expect(altLeftToRight('6 + 4 × 5')).toBe(50);
    expect(altLeftToRight('40 − 18 : 3')).toBeNull(); // 22 : 3 is not a whole number
    expect(altIgnoredParentheses('30 : (5 × 2) + 9')).toBe(21);
    expect(altMulBeforeDiv('24 : 3 × 2 + 21 : 7')).toBe(7);
    expect(altIgnoredParentheses('(23 − 18) × 4 + 9 × 6')).toBeNull(); // 23 − 72 goes below zero
  });
});

describe('genOps: ≥ 2,000 seeds per level and step, against the oracle', () => {
  for (const n of LEVELS) {
    for (const step of STEPS) {
      it(`ops.${n} at ${step}`, () => {
        const lv = EXPECT[n]!;
        let trapped = 0, muls = 0, ones = 0;
        const seen = new Set<string>();
        for (let seed = 0; seed < SEEDS; seed++) {
          const spec = gen(n, seed, step);
          expect(spec.game).toBe('ops');
          expect(spec.itemId).toBe(`m-ops.${n}`);
          expect(spec.step).toBe(step);
          expect(spec.seed).toBe(seed);
          expect(spec.timerKey).toBe('order-ops');
          expect(spec.mode).toBe(step === 'solo' ? 'final' : 'step');
          const c = checkSpec(spec, lv, 100);
          muls += c.muls; ones += c.ones;
          const s = display(spec);
          seen.add(s);
          if (bites(s, spec.answer, lv.trap)) trapped++;
        }
        // trapShare 0.7: the kept trap items, plus the untrapped ones that bite anyway.
        expect(trapped / SEEDS, `ops.${n} trap share`).toBeGreaterThanOrEqual(0.67);
        // ×1 and :1 are rare (TP has ": 1"), at most 10% of the × and : operations.
        if (muls > 0) expect(ones / muls, `ops.${n} ×1/:1 share`).toBeLessThanOrEqual(0.1);
        // Plenty of variety.
        expect(seen.size, `ops.${n} distinct expressions`).toBeGreaterThan(SEEDS * 0.6);
      });
    }
  }

  it('the recovery variant: one level easier (ops.1: small numbers), always guided, step mode', () => {
    for (const n of LEVELS) {
      const lv = EXPECT[Math.max(1, n - 1)]!;
      const max = n === 1 ? 20 : 100;
      for (let seed = 0; seed < SEEDS; seed++) {
        const spec = gen(n, seed, 'solo', 'recovery');
        expect(spec.itemId).toBe(`m-ops.${n}`);
        expect(spec.variant).toBe('recovery');
        expect(spec.step).toBe('guided');
        expect(spec.mode).toBe('step');
        checkSpec(spec, lv, max);
      }
    }
  });

  it('is deterministic per ref and varies with the seed and the step', () => {
    for (const n of LEVELS) expect(gen(n, 42, 'plain')).toEqual(gen(n, 42, 'plain'));
    const a = new Set<string>(), b = new Set<string>();
    for (let seed = 0; seed < 50; seed++) { a.add(display(gen(3, seed, 'guided'))); b.add(display(gen(3, seed, 'plain'))); }
    expect([...a].filter((x) => b.has(x)).length).toBeLessThan(10);
  });
});

// ---------------------------------------------------------------------------------------------
// Step mode: every legal order is accepted, every illegal tap is refused and tagged
// ---------------------------------------------------------------------------------------------

/** Walk every reachable state; returns the number of complete orders. */
function walkAllOrders(spec: OpsSpec, onComplete: (steps: { node: number; value: number }[]) => void): number {
  let count = 0;
  const go = (row: DTok[], done: number[], steps: { node: number; value: number }[]): void => {
    const opIdx = row.flatMap((t, i) => (t.k === 'op' ? [i] : []));
    if (opIdx.length === 0) {
      expect(row).toEqual([{ k: 'n', v: spec.answer }]);
      count++;
      onComplete(steps);
      return;
    }
    let anyReady = false;
    for (const i of opIdx) {
      const op = row[i] as Extract<DTok, { k: 'op' }>;
      const res = opsStep(spec, done, op.node);
      if (ready(row, i)) {
        anyReady = true;
        const { row: next, value } = collapse(row, i);
        expect(res, `${rowText(row)}: tap ${op.s} at ${i}`).toEqual({ valid: true, value });
        go(next, [...done, op.node], [...steps, { node: op.node, value }]);
      } else {
        expect(res, `${rowText(row)}: tap ${op.s} at ${i}`).toEqual({ valid: false, misconception: tapTag(row, i) });
      }
    }
    expect(anyReady, rowText(row)).toBe(true);
  };
  go(displayTokens(spec), [], []);
  return count;
}

describe('opsStep and checkOps (step mode): every legal order is accepted', () => {
  for (const n of LEVELS) {
    it(`ops.${n}: 2,000 seeds, all orders, all illegal taps tagged`, () => {
      let multiOrder = 0;
      for (let seed = 0; seed < SEEDS; seed++) {
        const spec = gen(n, seed, seed % 2 ? 'guided' : 'plain');
        const orders = walkAllOrders(spec, (steps) => {
          expect(checkOps(spec, { game: 'ops', steps, final: spec.answer })).toEqual({ verdict: 'correct' });
          expect(checkOps(spec, { game: 'ops', steps, final: null })).toEqual({ verdict: 'correct' });
        });
        expect(orders).toBeGreaterThanOrEqual(1);
        if (orders > 1) multiOrder++;
        // The solution helper gives one legal order.
        expect(checkOps(spec, { game: 'ops', steps: opsSolution(spec), final: spec.answer })).toEqual({ verdict: 'correct' });
      }
      // From ops.3 up, many items have two operations that may go first (e.g. 36 : 6 + 20 × 3 − 2).
      if (n >= 4) expect(multiOrder, `ops.${n} items with several legal orders`).toBeGreaterThan(SEEDS * 0.3);
    });
  }

  it('the recovery variant too', () => {
    for (const n of LEVELS) for (let seed = 0; seed < 400; seed++) walkAllOrders(gen(n, seed, 'plain', 'recovery'), () => {});
  });

  it('refuses a wrong typed value, an illegal order, a repeated node and an unfinished row', () => {
    for (const n of LEVELS) {
      for (let seed = 0; seed < 300; seed++) {
        const spec = gen(n, seed, 'plain');
        const sol = opsSolution(spec);
        const bad = sol.map((x, i) => (i === 0 ? { ...x, value: x.value + 1 } : x));
        const r1 = checkOps(spec, { game: 'ops', steps: bad, final: spec.answer });
        expect(r1.verdict).toBe('wrong');
        if (r1.verdict === 'wrong') expect(r1.cells).toEqual([{ row: 'part', col: 0 }]);
        expect(checkOps(spec, { game: 'ops', steps: sol.slice(0, -1), final: null }).verdict).toBe('wrong');
        expect(checkOps(spec, { game: 'ops', steps: [...sol, sol[0]!], final: null }).verdict).toBe('wrong');
        // The root first is never legal (at least 2 operations): tagged like the live check.
        const rootFirst = [{ node: spec.root, value: spec.answer }];
        const r2 = checkOps(spec, { game: 'ops', steps: rootFirst, final: spec.answer });
        const tag = opsStep(spec, [], spec.root);
        expect(tag.valid).toBe(false);
        expect(r2).toMatchObject({ verdict: 'wrong', cells: [{ row: 'part', col: 0 }] });
        if (!tag.valid && r2.verdict === 'wrong') expect(r2.misconception).toBe(tag.misconception);
      }
    }
  });

  it('opsStep refuses an unknown node or one already done', () => {
    const spec = gen(5, 7);
    const first = opsSolution(spec)[0]!;
    expect(opsStep(spec, [], 99)).toEqual({ valid: false, misconception: 'other' });
    expect(opsStep(spec, [first.node], first.node)).toEqual({ valid: false, misconception: 'other' });
  });
});

// ---------------------------------------------------------------------------------------------
// Final mode (solo): the value, and the alternative evaluators in their order
// ---------------------------------------------------------------------------------------------

describe('checkOps (final mode)', () => {
  for (const n of LEVELS) {
    it(`ops.${n}: right, every bitten alternative tagged in order, other values 'other'`, () => {
      const tagsSeen = new Set<Misconception>();
      for (let seed = 0; seed < SEEDS; seed++) {
        const spec = gen(n, seed, 'solo');
        const s = display(spec);
        expect(checkOps(spec, { game: 'ops', steps: [], final: spec.answer })).toEqual({ verdict: 'correct' });
        const tried = new Set<number>([spec.answer]);
        for (const [, f] of ALTS) {
          const v = f(s);
          if (v === null || tried.has(v)) continue;
          tried.add(v);
          const r = checkOps(spec, { game: 'ops', steps: [], final: v });
          const tag = expectedTag(s, v);
          tagsSeen.add(tag);
          expect(r, `${s} = ${spec.answer}, typed ${v}`).toMatchObject({ verdict: 'wrong', misconception: tag });
        }
        for (const v of [spec.answer + 1, spec.answer + 10, 0, 1000]) {
          if (tried.has(v)) continue;
          const r = checkOps(spec, { game: 'ops', steps: [], final: v });
          expect(r, `${s}, typed ${v}`).toMatchObject({ verdict: 'wrong', misconception: expectedTag(s, v) });
        }
        expect(checkOps(spec, { game: 'ops', steps: [], final: null }).verdict).toBe('wrong');
        expect(checkOps(spec, { game: 'ops', steps: [], final: spec.answer + 0.5 }).verdict).toBe('wrong');
      }
      for (const t of EXPECT[n]!.trap) expect(tagsSeen, `ops.${n} reaches ${t}`).toContain(t);
    });
  }

  it('the expected text is the worksheet chain, every line equal to the answer', () => {
    for (const n of LEVELS) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const spec = gen(n, seed, 'solo');
        const r = checkOps(spec, { game: 'ops', steps: [], final: spec.answer + 1 });
        if (r.verdict !== 'wrong') throw new Error('expected wrong');
        const lines = r.expected.split(' = ');
        expect(lines.length, r.expected).toBeGreaterThanOrEqual(2);
        expect(lines[lines.length - 1]).toBe(String(spec.answer));
        expect(lines[0]).not.toBe(display(spec));
        for (const l of lines) expect(oracle(l).value, `${r.expected}: ${l}`).toEqual({ n: BigInt(spec.answer), d: 1n });
        // Each line has fewer operations than the one before.
        const opsIn = (l: string): number => tokenize(l).filter((t) => t.k === 'op').length;
        for (let i = 1; i < lines.length; i++) expect(opsIn(lines[i]!)).toBeLessThan(opsIn(lines[i - 1]!));
        expect(r.expected).not.toMatch(/[A-Za-z]/);
      }
    }
  });

  it('a step-mode answer with only a final value is judged by the value; another game is wrong', () => {
    const spec = gen(3, 5, 'plain');
    expect(checkOps(spec, { game: 'ops', steps: [], final: spec.answer })).toEqual({ verdict: 'correct' });
    expect(checkOps(spec, { game: 'fact', value: spec.answer }).verdict).toBe('wrong');
  });
});

// ---------------------------------------------------------------------------------------------
// Hand-built worksheet items (parseOpsExpr)
// ---------------------------------------------------------------------------------------------

function hand(text: string, mode: 'step' | 'final' = 'step'): OpsSpec {
  return { game: 'ops', itemId: 'm-ops.5', step: mode === 'final' ? 'solo' : 'plain', seed: 0, timerKey: 'order-ops', mode, ...parseOpsExpr(text) };
}
const nodeAt = (spec: OpsSpec, k: number): number => {
  const ops = spec.tokens.flatMap((t) => (t.t === 'op' ? [t.node] : []));
  return ops[k]!;
};

describe('hand-built worksheet items', () => {
  it('parses into tokens and a tree that the oracle agrees with', () => {
    for (const s of ['48 − 3 × (54 : 6) + 5', '10 + (58 - 18) : 5 × 2', '80 − 5 × 6 + (18 : 3)', '36 : 6 + 20 × 3 − 2']) {
      const spec = hand(s);
      expect(display(spec).replace(/ /g, '')).toBe(s.replace('-', '−').replace(/ /g, ''));
      expect(BigInt(spec.answer)).toBe(oracle(s).value.n);
    }
    expect(() => parseOpsExpr('40 − 18 : 4')).toThrow();
    expect(() => parseOpsExpr('5 − 8 + 9')).toThrow();
    expect(() => parseOpsExpr('(5 + 3')).toThrow();
  });

  it('36 : 6 + 20 × 3 − 2: both 36 : 6 and 20 × 3 may go first; + and − may not', () => {
    const spec = hand('36 : 6 + 20 × 3 − 2');
    expect(opsStep(spec, [], nodeAt(spec, 0))).toEqual({ valid: true, value: 6 });
    expect(opsStep(spec, [], nodeAt(spec, 2))).toEqual({ valid: true, value: 60 });
    expect(opsStep(spec, [], nodeAt(spec, 1))).toEqual({ valid: false, misconception: 'left-to-right' });
    // 3 − 2 takes the 3 of 20 × 3: still "× before −".
    expect(opsStep(spec, [], nodeAt(spec, 3))).toEqual({ valid: false, misconception: 'left-to-right' });
    // 6 + 60 − 2: the − before the + is "right before left".
    const both = [nodeAt(spec, 0), nodeAt(spec, 2)];
    expect(opsStep(spec, both, nodeAt(spec, 3))).toEqual({ valid: false, misconception: 'mul-before-div' });
    expect(opsStep(spec, both, nodeAt(spec, 1))).toEqual({ valid: true, value: 66 });
  });

  it('80 − 30 + 6: 30 + 6 is not a step (+ before −)', () => {
    const spec = hand('80 − 30 + 6');
    expect(opsStep(spec, [], nodeAt(spec, 1))).toEqual({ valid: false, misconception: 'mul-before-div' });
    expect(opsStep(spec, [], nodeAt(spec, 0))).toEqual({ valid: true, value: 50 });
  });

  it('24 : 3 × 2: × before : is tagged', () => {
    const spec = hand('24 : 3 × 2 + 21 : 7');
    expect(opsStep(spec, [], nodeAt(spec, 1))).toEqual({ valid: false, misconception: 'mul-before-div' });
    expect(opsStep(spec, [], nodeAt(spec, 3))).toEqual({ valid: true, value: 3 });
  });

  it('40 − 18 : 3 and (23 − 18) × 4: left to right, and ignored parentheses', () => {
    const a = hand('40 − 18 : 3');
    expect(opsStep(a, [], nodeAt(a, 0))).toEqual({ valid: false, misconception: 'left-to-right' });
    const b = hand('(23 − 18) × 4 + 9 × 6');
    expect(opsStep(b, [], nodeAt(b, 1))).toEqual({ valid: false, misconception: 'ignored-parentheses' });
    expect(opsStep(b, [nodeAt(b, 0)], nodeAt(b, 1))).toEqual({ valid: true, value: 20 });
    const c = hand('80 − 5 × 6 + (18 : 3)');
    expect(opsStep(c, [nodeAt(c, 1)], nodeAt(c, 2))).toEqual({ valid: false, misconception: 'ignored-parentheses' });
  });

  it('final mode tags the classic answers', () => {
    expect(checkOps(hand('48 − 20 + 5', 'final'), { game: 'ops', steps: [], final: 23 })).toMatchObject({ misconception: 'mul-before-div' });
    expect(checkOps(hand('6 + 4 × 5', 'final'), { game: 'ops', steps: [], final: 50 })).toMatchObject({ misconception: 'left-to-right' });
    expect(checkOps(hand('30 : (5 × 2) + 9', 'final'), { game: 'ops', steps: [], final: 21 })).toMatchObject({ misconception: 'ignored-parentheses' });
    expect(checkOps(hand('40 − 18 : 3', 'final'), { game: 'ops', steps: [], final: 7 })).toMatchObject({ misconception: 'other' });
    const r = checkOps(hand('36 : 6 + 20 × 3 − 2', 'final'), { game: 'ops', steps: [], final: 1 });
    expect(r).toMatchObject({ verdict: 'wrong', expected: '6 + 60 − 2 = 66 − 2 = 64' });
  });
});
