/**
 * Word problems word.1–6 (math-phase2-pedagogy §3.5): property tests over 2,000 seeds per level and step against a
 * per-template formula written here, an independent expression evaluator for the plan tiles, and an independent
 * string-digit ladder check (regroupings counted on decimal strings, limits read from the ladder data only).
 * Never calls word.ts helpers for expected values.
 */
import { describe, expect, it } from 'vitest';
import {
  WORD_FALLBACK, WORD_LEVEL_PARAMS, WORD_RECOVERY_FIRST, WORD_UNITS, checkWord, checkWordPart, genWord, wordSolution,
} from '../../../src/math/word';
import { MATH_LEVELS, type ColumnParams, type LevelDef } from '../../../src/math/ladders';
import { TOWER_LEVELS } from '../../../src/math/tower';
import type { MathExerciseRef, MathLevelId, MathStep, Misconception, PartValue, WordSpec } from '../../../src/core/types';

const SEEDS = 2000;
const LEVELS = ['word.1', 'word.2', 'word.3', 'word.4', 'word.5', 'word.6'] as const;
type Lvl = (typeof LEVELS)[number];
const TEMPLATE: Record<Lvl, string> = { 'word.1': 'W1', 'word.2': 'W2', 'word.3': 'W5', 'word.4': 'W3', 'word.5': 'W6', 'word.6': 'W4' };
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const UNITS = ['cards', 'flowers', 'trees', 'shekels', 'km', 'pages', 'books', 'blocks', 'emeralds', 'people'];

const def = (id: Lvl): LevelDef => ({ id: id as MathLevelId, skill: 'word', order: LEVELS.indexOf(id), biome: 'village' });
const ref = (id: Lvl, step: MathStep, seed: number, variant?: 'recovery'): MathExerciseRef =>
  (variant ? { itemId: `m-${id}`, step, seed, variant } : { itemId: `m-${id}`, step, seed });

// ───────────── Independent oracle ─────────────

/** Ladder levels allowed per template and operation (written here, from pedagogy §3.5 and math-ladders). */
const ALLOWED: Record<string, Record<string, string[]>> = {
  W1: { '-': ['sub.3', 'sub.4', 'sub.5'], '+': ['add.3', 'add.4', 'add.5'] },
  W1r: { '-': ['sub.3'], '+': ['add.3'] },
  W2: { '×': ['mul.3', 'mul.4'] },
  W5: { ':': ['fact'] },
  W3: { '-': ['sub.5'], '+': ['add.5'] },
  W6: { '×': ['mul.1'], '+': ['add.1', 'add.2', 'add.3', 'add.4'] },
  W4: { '×': ['mul.1'] },
};

const ds = (n: number): number[] => [...String(n)].reverse().map((c) => c.charCodeAt(0) - 48);
const L = (n: number) => String(n).length;
const within = (x: number, r: readonly [number, number]) => x >= r[0] && x <= r[1];

function oCarries(x: number, y: number): number {
  const a = ds(x); const b = ds(y); let c = 0; let k = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) { c = Math.floor(((a[i] ?? 0) + (b[i] ?? 0) + c) / 10); k += c; }
  return k;
}
function oBorrows(x: number, y: number): { k: number; z: number } {
  const a = ds(x); const b = ds(y); let lend = 0; let k = 0; let z = 0;
  for (let i = 0; i < a.length; i++) {
    const top = a[i]! - lend;
    if (lend === 1 && a[i] === 0) z++;
    lend = top < (b[i] ?? 0) ? 1 : 0; k += lend;
  }
  return { k, z };
}
function oFitColumn(op: string, x: number, y: number, p: ColumnParams): boolean {
  if (op === '+') {
    const s = x + y; const hi = Math.max(L(x), L(y)); const lo = Math.min(L(x), L(y));
    return hi === p.topDigits && within(lo, p.bottomDigits) && within(oCarries(x, y), p.regroup) && s <= p.maxResult
      && (p.carryOut || L(s) === hi);
  }
  if (x <= y || L(x) !== p.topDigits || !within(L(y), p.bottomDigits)) return false;
  const { k, z } = oBorrows(x, y);
  return within(k, p.regroup) && (!p.zeroLenders || within(z, p.zeroLenders));
}
/** Tower carries: carries on digits of a in each floor a × m (math-ladders §4). */
function oTowerCarries(a: number, b: number): number {
  let n = 0;
  for (const m of ds(b)) { let c = 0; for (const d of ds(a)) { if (c > 0) n++; c = Math.floor((d * m + c) / 10); } }
  return n;
}
function oFit(op: string, x: number, y: number, id: string): boolean {
  if (id === 'fact') {
    if (op !== ':' || y % 10 !== 0 || x % y !== 0) return false;
    const k = y / 10; const m = x / y;
    return m % 10 === 0 && within(k, [2, 9]) && within(m / 10, [2, 9]);
  }
  if (id.startsWith('mul.')) {
    const p = TOWER_LEVELS[id]!; const [a, b] = L(x) >= L(y) ? [x, y] : [y, x];
    return op === '×' && within(L(a), p.aDigits) && a % 10 !== 0 && L(b) === p.bDigits && within(b, p.bRange)
      && !(L(b) === 2 && b % 10 === 0) && a * b <= p.maxProduct && (p.carries === null || within(oTowerCarries(a, b), p.carries));
  }
  const d = [...MATH_LEVELS.add, ...MATH_LEVELS.sub].find((l) => l.id === id)!;
  const forms = d.guided ? [d.params!, { ...d.params!, ...d.guided } as ColumnParams] : [d.params!];
  return forms.some((p) => p.op === op && oFitColumn(op, x, y, p));
}

type OStep = [string, number, number, number];
/** The template formula: steps (op, a, b, result) from the story numbers. */
function oSteps(t: string, n: number[]): OStep[] {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  switch (t) {
    case 'W1': return [['-', a, b, a - b], ['+', a - b, c, a - b + c]];
    case 'W2': return [['×', a, b, a * b]];
    case 'W5': return [[':', a, b, a / b]];
    case 'W3': return [['-', a, b, a - b], ['+', a, a - b, 2 * a - b]];
    case 'W6': return [['×', a, b, a * b], ['×', c, d, c * d], ['+', a * b, c * d, a * b + c * d]];
    default: return [['×', a, b, a * b], ['×', c, d, c * d]];
  }
}
function oAnswer(t: string, n: number[]): number {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  switch (t) {
    case 'W1': return a - b + c;
    case 'W2': return a * b;
    case 'W5': return a / b;
    case 'W3': return a + (a - b);
    case 'W6': return a * b + c * d;
    default: return Math.max(a * b, c * d);
  }
}
/** Misconception values of the final answer, in the tag priority order of pedagogy §3.5. */
function oFinalAlts(t: string, n: number[]): [number, Misconception][] {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  const w = 'wrong-operation' as const;
  const out: [number, Misconception][] =
    t === 'W1' ? [[a + b + c, w], [a - b - c, w], [a + b - c, w], [a - b, 'one-step-only']]
      : t === 'W2' ? [[a + b, w]]
        : t === 'W5' ? [[a * b, w], [a - b, w], [a + b, w]]
          : t === 'W3' ? [[2 * a + b, w], [a + b, w], [b, w], [a - b, 'one-step-only']]
            : t === 'W6' ? [[a + b + c * d, w], [a * b + c + d, w], [Math.abs(a * b - c * d), w], [a + b + c + d, w],
              [a * b, 'missed-group'], [c * d, 'missed-group']]
              : [];
  return out.filter(([v]) => v > 0);
}
const oFlip = (op: string, a: number, b: number): number =>
  (op === '+' ? a - b : op === '-' ? a + b : op === '×' ? a + b : a * b);

/** A small recursive-descent evaluator for the tile strings: + − × : and parentheses. */
function evalExpr(src: string): number {
  const toks = src.replace(/\s+/g, '').match(/\d+|[+−×:()]/g) ?? [];
  let i = 0;
  const atom = (): number => {
    const t = toks[i++];
    if (t === '(') { const v = sum(); i++; return v; }
    return Number(t);
  };
  const prod = (): number => {
    let v = atom();
    while (toks[i] === '×' || toks[i] === ':') { const o = toks[i++]; const r = atom(); v = o === '×' ? v * r : v / r; }
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (toks[i] === '+' || toks[i] === '−') { const o = toks[i++]; const r = prod(); v = o === '+' ? v + r : v - r; }
    return v;
  };
  const v = sum();
  if (i !== toks.length) throw new Error(`bad expression ${src}`);
  return v;
}

/** The expected part keys and values for (template, step). */
function oParts(t: string, step: MathStep, n: number[]): [string, number | 'tile'][] {
  const st = oSteps(t, n);
  const out: [string, number | 'tile'][] = [];
  if (step === 'solo') {
    if (t === 'W4') return [['total-0', st[0]![3]], ['total-1', st[1]![3]], ['who', 'tile']];
    if (t === 'W3') return [['answer-a', st[0]![3]], ['answer', oAnswer(t, n)]];
    return [['answer', oAnswer(t, n)]];
  }
  if (step === 'guided') out.push(['plan', 'tile']);
  st.forEach((s, i) => { if (step === 'plain') out.push([`op-${i}`, 'tile']); out.push([`step-${i}`, s[3]]); });
  if (t === 'W4') out.push(['who', 'tile']);
  return out;
}

/** Misconception values per number part key (oracle side). */
function oPartAlts(t: string, n: number[], key: string): [number, Misconception][] {
  const st = oSteps(t, n);
  const m = /^(step|total)-(\d+)$/.exec(key);
  let out: [number, Misconception][] = [];
  if (m) {
    const s = st[Number(m[2])]!;
    out = [[oFlip(s[0], s[1], s[2]), 'wrong-operation']];
    if (m[1] === 'step' && Number(m[2]) === st.length - 1) out = out.concat(oFinalAlts(t, n));
  } else if (key === 'answer') out = oFinalAlts(t, n);
  else if (key === 'answer-a') out = [[n[0]! + n[1]!, 'wrong-operation']];
  return out.filter(([v]) => v > 0);
}

/** The template's ranges (pedagogy §3.5, as tightened in WORD_LEVEL_PARAMS). */
function oRanges(t: string, n: number[], recovery: boolean): boolean {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  switch (t) {
    case 'W1': return recovery
      ? L(a) === 3 && L(b) === 2 && L(c) === 2 && a - b >= 100
      : (L(a) === 3 || L(a) === 4) && L(b) === 3 && L(c) === 3 && b < a && a - b >= 100;
    case 'W2': return (L(a) === 2 || L(a) === 3) && within(b, [12, 99]) && b % 10 !== 0 && a % 10 !== 0;
    case 'W5': {
      const k = b / 10; const m = a / b / 10;
      return Number.isInteger(k) && Number.isInteger(m) && within(k, [2, 9]) && within(m, [2, 9]) && k !== m && k * m >= 10
        && a === 100 * k * m;
    }
    case 'W3': return within(a, [2000, 9999]) && L(b) === 3;
    case 'W6': return within(a, [2, 9]) && within(c, [2, 9]) && within(b, [11, 29]) && within(d, [11, 29])
      && b % 10 !== 0 && d % 10 !== 0 && !(a === c && b === d);
    default: return within(a, [2, 9]) && within(c, [2, 9]) && within(b, [12, 99]) && within(d, [12, 99])
      && b % 10 !== 0 && d % 10 !== 0 && a !== c && b !== d && a * b !== c * d;
  }
}

/** Every oracle property of one spec. Returns the W4 trap flag (or null). */
function verify(spec: WordSpec, lvl: Lvl, step: MathStep, recovery = false, firstForm = recovery && lvl === 'word.1'): boolean | null {
  const t = spec.story.template;
  const n = spec.story.nums;
  expect(spec.game).toBe('word');
  expect(spec.timerKey).toBe('word-problem');
  expect(spec.step).toBe(recovery ? 'guided' : step);
  expect(spec.story.variant).toBeGreaterThanOrEqual(0);
  expect(spec.story.variant).toBeLessThan(3);
  expect(Number.isInteger(spec.story.variant)).toBe(true);
  expect(spec.story.names.length).toBe(t === 'W4' ? 2 : 1);
  for (const x of spec.story.names) { expect(Number.isInteger(x)).toBe(true); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(12); }
  if (t === 'W4') expect(spec.story.names[0]).not.toBe(spec.story.names[1]);
  expect(UNITS).toContain(spec.unit);
  expect(spec.unit).toBe(WORD_UNITS[t][spec.story.variant]);
  expect(n.length).toBe({ W1: 3, W2: 2, W5: 2, W3: 2, W6: 4, W4: 4 }[t]);

  // formula
  const st = oSteps(t, n);
  expect(spec.steps.map((s) => [s.op, s.a, s.b, s.result])).toEqual(st);
  expect(spec.answer).toBe(oAnswer(t, n));
  for (const s of st) { expect(Number.isSafeInteger(s[3])).toBe(true); expect(s[3]).toBeGreaterThan(0); }
  expect(oRanges(t, n, firstForm)).toBe(true);

  // ladders
  const allowed = ALLOWED[firstForm ? 'W1r' : t]!;
  for (const [op, a, b, r] of st) {
    expect(allowed[op]!.some((id) => oFit(op, a, b, id)), `${a} ${op} ${b} in ${t}`).toBe(true);
    if (op === '+' || op === '-') {
      const k = op === '+' ? oCarries(a, b) : oBorrows(a, b).k;
      const lim = t === 'W1' ? (firstForm ? [1, 1] : [1, 3]) : t === 'W3' ? [1, 4] : [0, 9];
      expect(within(k, lim as [number, number])).toBe(true);
    }
    // a flipped operation never coincides with the step
    expect(oFlip(op, a, b)).not.toBe(r);
  }

  // parts
  const want = oParts(t, spec.step as MathStep, n);
  expect(spec.parts.map((p) => p.key)).toEqual(want.map(([k]) => k));
  spec.parts.forEach((p, i) => {
    const w = want[i]![1];
    if (w !== 'tile') {
      expect(p.kind).toBe('number');
      if (p.kind !== 'number') return;
      expect(p.answer).toBe(w);
      expect(n).not.toContain(w); // never a story number
      for (const [v] of oPartAlts(t, n, p.key)) expect(v).not.toBe(w); // alternatives never equal the answer
    } else {
      expect(p.kind).toBe('tile');
      if (p.kind !== 'tile') return;
      if (p.key === 'plan') {
        expect(p.options.length).toBe(3);
        const texts = p.options.map((o) => ('math' in o ? o.math : ''));
        expect(new Set(texts).size).toBe(3);
        const right = evalExpr(texts[p.answer]!);
        expect(right).toBe(t === 'W4' ? n[0]! * n[1]! : t === 'W3' ? oAnswer(t, n) : spec.answer);
        texts.forEach((x, j) => { if (j !== p.answer) expect(evalExpr(x)).not.toBe(right); });
        // every tile is a natural number: a negative distractor is ruled out without reading the story
        for (const x of texts) { const v = evalExpr(x); expect(Number.isInteger(v) && v > 0, x).toBe(true); }
        for (const x of t === 'W4' ? n.slice(0, 2) : n) expect(texts[p.answer]).toContain(String(x));
      } else if (p.key.startsWith('op-')) {
        expect(p.options).toEqual([{ math: '+' }, { math: '−' }, { math: '×' }, { math: ':' }]);
        const op = st[Number(p.key.slice(3))]![0];
        expect(p.answer).toBe(['+', '-', '×', ':'].indexOf(op));
      } else {
        expect(p.key).toBe('who');
        expect(p.options).toEqual([{ term: 'name0' }, { term: 'name1' }]);
        expect(p.answer).toBe(n[0]! * n[1]! > n[2]! * n[3]! ? 0 : 1);
      }
    }
  });

  // the solution checks correct, part by part and as a whole
  const sol = wordSolution(spec);
  sol.forEach((v, i) => expect(checkWordPart(spec, i, v)).toEqual({ verdict: 'correct' }));
  expect(checkWord(spec, { game: 'word', parts: sol })).toEqual({ verdict: 'correct' });

  if (t !== 'W4') return null;
  const pickUnit = n[1]! > n[3]! ? 0 : 1;
  const winner = n[0]! * n[1]! > n[2]! * n[3]! ? 0 : 1;
  return pickUnit !== winner;
}

// ───────────── Tests ─────────────

describe('word: generator vs per-template oracle', () => {
  for (const lvl of LEVELS) {
    for (const step of STEPS) {
      it(`${lvl} (${TEMPLATE[lvl]}) ${step}: ${SEEDS} seeds`, () => {
        let traps = 0;
        const variants = new Set<number>();
        for (let seed = 0; seed < SEEDS; seed++) {
          const spec = genWord(ref(lvl, step, seed), def(lvl));
          expect(spec.story.template).toBe(TEMPLATE[lvl]);
          if (verify(spec, lvl, step)) traps++;
          variants.add(spec.story.variant);
        }
        expect(variants.size).toBe(3);
        if (lvl === 'word.6') {
          expect(traps / SEEDS).toBeGreaterThan(0.45);
          expect(traps / SEEDS).toBeLessThan(0.55);
        }
      });
    }
  }

  it('is deterministic in (itemId, step, seed, variant)', () => {
    for (const lvl of LEVELS) for (const step of STEPS) for (let seed = 0; seed < 50; seed++) {
      expect(genWord(ref(lvl, step, seed), def(lvl))).toEqual(genWord(ref(lvl, step, seed), def(lvl)));
    }
  });

  it('spreads the numbers (W1 has both 3- and 4-digit minuends; W2 both mul.3 and mul.4 sizes)', () => {
    const w1 = new Set<number>(); const w2 = new Set<number>(); const nums = new Set<string>();
    for (let seed = 0; seed < 500; seed++) {
      const a = genWord(ref('word.1', 'plain', seed), def('word.1'));
      w1.add(L(a.story.nums[0]!)); nums.add(a.story.nums.join());
      w2.add(L(genWord(ref('word.2', 'plain', seed), def('word.2')).story.nums[0]!));
    }
    expect([...w1].sort()).toEqual([3, 4]);
    expect([...w2].sort()).toEqual([2, 3]);
    expect(nums.size).toBeGreaterThan(490);
  });

  it('recovery: guided, one level easier (word.1 → 3 digits, one regrouping per step)', () => {
    for (const lvl of LEVELS) {
      for (let seed = 0; seed < SEEDS / 4; seed++) {
        const spec = genWord(ref(lvl, 'solo', seed, 'recovery'), def(lvl));
        expect(spec.variant).toBe('recovery');
        const below = LEVELS[LEVELS.indexOf(lvl) - 1];
        expect(spec.story.template).toBe(below ? TEMPLATE[below] : 'W1');
        verify(spec, below ?? 'word.1', 'guided', true, !below);
      }
    }
    for (let seed = 0; seed < SEEDS; seed++) verify(genWord(ref('word.1', 'plain', seed, 'recovery'), def('word.1')), 'word.1', 'guided', true);
  });

  it('a fact step is played at the same-index math step', () => {
    const s = genWord({ itemId: 'm-word.1', step: 'fact-missing', seed: 3 }, def('word.1'));
    expect(s.step).toBe('solo');
  });

  it('rejects a non-word level', () => {
    expect(() => genWord(ref('word.1', 'plain', 1), { id: 'add.1', skill: 'add', order: 0, biome: 'quarry' })).toThrow();
  });

  it('the fallbacks follow the TP examples and fit their ladders', () => {
    const cases: [string, string, number][] = [['word.1', 'W1', 2073], ['word.2', 'W2', 1932], ['word.3', 'W5', 70],
      ['word.4', 'W3', 6292], ['word.5', 'W6', 229], ['word.6', 'W4', 348], ['recovery', 'W1r', 381]];
    for (const [k, t, ans] of cases) {
      const n = WORD_FALLBACK[k]!;
      const tt = t === 'W1r' ? 'W1' : t;
      expect(oAnswer(tt, n)).toBe(ans);
      for (const [op, a, b] of oSteps(tt, n)) expect(ALLOWED[t]![op]!.some((id) => oFit(op, a, b, id))).toBe(true);
    }
    expect(Object.keys(WORD_LEVEL_PARAMS)).toEqual([...LEVELS]);
    expect(WORD_RECOVERY_FIRST.template).toBe('W1');
  });
});

describe('word: checker tags', () => {
  it('names the misconception of every alternative value, in priority order', () => {
    const seen = new Set<Misconception>();
    for (const lvl of LEVELS) for (const step of STEPS) for (let seed = 0; seed < 300; seed++) {
      const spec = genWord(ref(lvl, step, seed), def(lvl));
      const t = spec.story.template;
      spec.parts.forEach((p, i) => {
        if (p.kind !== 'number') return;
        const alts = oPartAlts(t, spec.story.nums, p.key);
        const done = new Set<number>();
        for (const [v, tag] of alts) {
          if (done.has(v)) continue;
          done.add(v);
          const c = checkWordPart(spec, i, v);
          expect(c).toEqual({ verdict: 'wrong', expected: String(p.answer), misconception: tag });
          seen.add(tag);
        }
        const odd = p.answer + 1;
        if (!alts.some(([v]) => v === odd)) expect(checkWordPart(spec, i, odd)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
      });
    }
    expect([...seen].sort()).toEqual(['missed-group', 'one-step-only', 'wrong-operation']);
  });

  it('plan tile: W1 3 tiles as in the pedagogy (a − b − c only when positive, else a + b − c); wrong picks are tagged', () => {
    const forms = new Set<string>();
    for (let seed = 0; seed < 400; seed++) {
      const spec = genWord(ref('word.1', 'guided', seed), def('word.1'));
      const [a, b, c] = spec.story.nums as [number, number, number];
      const plan = spec.parts[0]!;
      if (plan.kind !== 'tile') throw new Error('plan');
      const texts = plan.options.map((o) => ('math' in o ? o.math : ''));
      const third = a - b - c > 0 ? `${a} − ${b} − ${c}` : `${a} + ${b} − ${c}`;
      forms.add(a - b - c > 0 ? 'a-b-c' : 'a+b-c');
      expect(new Set(texts)).toEqual(new Set([`${a} − ${b} + ${c}`, `${a} + ${b} + ${c}`, third]));
      for (let j = 0; j < 3; j++) {
        const r = checkWordPart(spec, 0, j);
        if (j === plan.answer) expect(r).toEqual({ verdict: 'correct' });
        else expect(r).toEqual({ verdict: 'wrong', expected: `${a} − ${b} + ${c}`, misconception: 'wrong-operation' });
      }
    }
    expect([...forms].sort()).toEqual(['a+b-c', 'a-b-c']);
  });

  it('plan tile tags: W3 one-step-only, W6 missed-group', () => {
    for (const [lvl, text, tag] of [['word.4', (n: number[]) => `${n[0]} − ${n[1]}`, 'one-step-only'],
      ['word.5', (n: number[]) => `${n[0]} × ${n[1]}`, 'missed-group']] as const) {
      for (let seed = 0; seed < 100; seed++) {
        const spec = genWord(ref(lvl, 'guided', seed), def(lvl));
        const plan = spec.parts[0]!;
        if (plan.kind !== 'tile') throw new Error('plan');
        const j = plan.options.findIndex((o) => 'math' in o && o.math === text(spec.story.nums));
        expect(j).toBeGreaterThanOrEqual(0);
        expect(checkWordPart(spec, 0, j)).toMatchObject({ verdict: 'wrong', misconception: tag });
      }
    }
  });

  it('plain: a wrong operation tile is wrong-operation', () => {
    for (let seed = 0; seed < 200; seed++) {
      const spec = genWord(ref('word.5', 'plain', seed), def('word.5'));
      spec.parts.forEach((p, i) => {
        if (p.kind !== 'tile' || !p.key.startsWith('op-')) return;
        for (let j = 0; j < 4; j++) {
          if (j === p.answer) continue;
          expect(checkWordPart(spec, i, j)).toEqual({ verdict: 'wrong', expected: ['+', '−', '×', ':'][p.answer], misconception: 'wrong-operation' });
        }
      });
    }
  });

  it('W4: the per-trip pick is compared-unit-values on trap items, other otherwise; a right name with wrong totals is wrong', () => {
    let traps = 0; let plain = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const spec = genWord(ref('word.6', 'solo', seed), def('word.6'));
      const [p, a, q, b] = spec.story.nums as [number, number, number, number];
      const who = spec.parts.findIndex((x) => x.key === 'who');
      const wrong = p * a > q * b ? 1 : 0;
      const trap = (a > b ? 0 : 1) === wrong;
      const c = checkWordPart(spec, who, wrong);
      expect(c).toMatchObject({ verdict: 'wrong', misconception: trap ? 'compared-unit-values' : 'other' });
      if (trap) traps++; else plain++;
      const sol = wordSolution(spec);
      const bad: PartValue[] = [...sol]; bad[0] = (sol[0] as number) + 10;
      expect(checkWord(spec, { game: 'word', parts: bad })).toMatchObject({ verdict: 'wrong' });
      const unitWrong: PartValue[] = [...sol]; unitWrong[who] = wrong;
      expect(checkWord(spec, { game: 'word', parts: unitWrong }))
        .toEqual({ verdict: 'wrong', expected: `${p} × ${a} = ${p * a}, ${q} × ${b} = ${q * b}`, misconception: trap ? 'compared-unit-values' : 'other' });
    }
    expect(traps).toBeGreaterThan(0);
    expect(plain).toBeGreaterThan(0);
  });

  it('whole check: the first wrong part names the misconception; expected is the step chain', () => {
    const spec = genWord(ref('word.1', 'solo', 11), def('word.1'));
    const [a, b, c] = spec.story.nums as [number, number, number];
    expect(checkWord(spec, { game: 'word', parts: [a - b] })).toEqual({
      verdict: 'wrong', expected: `${a} − ${b} = ${a - b}, ${a - b} + ${c} = ${a - b + c}`, misconception: 'one-step-only',
    });
    expect(checkWord(spec, { game: 'word', parts: [a + b + c] })).toMatchObject({ misconception: 'wrong-operation' });
    // W3 solo: both answers needed
    const w3 = genWord(ref('word.4', 'solo', 5), def('word.4'));
    const [x, d] = w3.story.nums as [number, number];
    expect(checkWord(w3, { game: 'word', parts: [x - d, 2 * x - d] })).toEqual({ verdict: 'correct' });
    expect(checkWord(w3, { game: 'word', parts: [x - d, x - d] })).toMatchObject({ verdict: 'wrong', misconception: 'one-step-only' });
    expect(checkWord(w3, { game: 'word', parts: [x + d, 2 * x + d] })).toMatchObject({ verdict: 'wrong', misconception: 'wrong-operation' });
  });

  it('bad input is wrong, never a crash', () => {
    const spec = genWord(ref('word.5', 'guided', 2), def('word.5'));
    expect(checkWord(spec, { game: 'column', digits: [] })).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkWord(spec, { game: 'word', parts: [] })).toMatchObject({ verdict: 'wrong' });
    expect(checkWordPart(spec, 99, 1)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkWordPart(spec, 0, null)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkWordPart(spec, 0, 7)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkWordPart(spec, 0, [1, 2])).toMatchObject({ verdict: 'wrong', misconception: 'other' });
    expect(checkWordPart(spec, 1, 2.5)).toMatchObject({ verdict: 'wrong', misconception: 'other' });
  });

  it('matches the December test examples by hand', () => {
    // TP (5): 2,265 − 879 + 687 = 2,073 (each step 3 regroupings, sub.5 and add.5)
    expect(oFit('-', 2265, 879, 'sub.5') && oFit('+', 1386, 687, 'add.5')).toBe(true);
    // TP (12): 6 × 24 + 5 × 17 = 229
    expect(oAnswer('W6', [6, 24, 5, 17])).toBe(229);
    // TP (10): 5 × 58 = 290 vs 4 × 73 = 292 → the second name
    expect(oAnswer('W4', [5, 58, 4, 73])).toBe(292);
    expect(evalExpr('3460 + (3460 − 628)')).toBe(6292);
    expect(evalExpr('2800 : 40')).toBe(70);
  });
});
