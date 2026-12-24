/**
 * Multi-step word problems, הזמנות מהכפר (math-phase2-pedagogy §3.5). math-expert (plan 2026-12-23 §C, task M-WORD).
 * An exercise is a pure function of (itemId, step, seed, variant).
 *
 * Levels and templates (in the ladder order W1, W2, W5, W3, W6, W4):
 *   word.1 W1 give and get    a − b + c          nums [a, b, c]       2 steps (−, +)
 *   word.2 W2 rows            a × b              nums [a, b]          1 step  (×)
 *   word.3 W5 equal groups    T : per            nums [T, per]        1 step  (:)   per = 10k, groups = 10m, T = 100km
 *   word.4 W3 less, then sum  y = x − d; x + y   nums [x, d]          2 steps (−, +), two answers (א: y, ב: x + y)
 *   word.5 W6 two groups      p × a + q × b      nums [p, a, q, b]    3 steps (×, ×, +)
 *   word.6 W4 who more?       p × a vs q × b     nums [p, a, q, b]    2 steps (×, ×) and the name tile
 * `story.nums` is the story's slot order {n0} {n1} …; `story.names` are {name0} (and {name1} for W4: name0 does
 * p × a, name1 does q × b). `spec.answer` is the final number (W3: x + y; W4: the winner's total).
 *
 * Every step is drawn so it lies inside an existing ladder level (`WORD_LEVEL_PARAMS[*].ladders`): + and − in a
 * column level (add.*, sub.*), × in a tower level (mul.*; the longer factor is the tower's top), : in the fact table
 * (k × m with k, m 2–9, tens appended). A generated item never has a "coincidence": no misconception value of any
 * part equals that part's answer, no answer repeats a story number, and the plan tile's wrong exercises never
 * evaluate to the answer.
 *
 * Parts by step (keys in quotes):
 *   guided: 'plan' (the exercise tile, 3 options), then 'step-0', 'step-1', … (each step's result); W4 + 'who'
 *   plain:  per step 'op-i' (the operation tile + − × :) and 'step-i'; W4 + 'who'
 *   solo:   'answer'; W3 'answer-a' then 'answer'; W4 'total-0', 'total-1', 'who'
 * The W4 'who' tile options are { term: 'name0' } and { term: 'name1' }: the UI resolves them via story.names.
 */
import type {
  MathAnswer, MathCheck, MathExerciseRef, MathPart, MathStep, MathTile, Misconception, PartValue, Rng, WordSpec,
  WordTemplate, WordUnit, FactStep,
} from '../core/types';
import { createRng } from '../core/rng';
import { hashSeed } from './hash';
import { MATH_LEVELS, type ColumnParams, type LevelDef, type Range } from './ladders';
import { TOWER_LEVELS, towerCarries, type TowerParams } from './tower';

export type WordOp = '+' | '-' | '×' | ':';
type Step = WordSpec['steps'][number];

/** A ladder level a step may use: a column or tower level id, or 'fact' (the multiplication table). */
export type WordLadder = string;

export interface WordLevelParams {
  template: WordTemplate;
  /** The levels each operation's step may lie in (a step must fit at least one). */
  ladders: Partial<Record<WordOp, readonly WordLadder[]>>;
  /** Regroupings of each + / − step, inclusive (on top of the level's own range). */
  regroup?: Range;
  /** Number ranges of the template (inclusive). Keys by template, see the draw functions. */
  ranges: Readonly<Record<string, Range>>;
  /** W4: the share of items where the per-trip comparison names the wrong winner. */
  trapShare?: number;
}

export const WORD_LEVEL_PARAMS: Readonly<Record<string, WordLevelParams>> = {
  'word.1': { template: 'W1', ladders: { '-': ['sub.3', 'sub.4', 'sub.5'], '+': ['add.3', 'add.4', 'add.5'] }, regroup: [1, 3],
    ranges: { aDigits: [3, 4], b: [100, 999], c: [100, 999], r1: [100, 9999] } },
  'word.2': { template: 'W2', ladders: { '×': ['mul.3', 'mul.4'] }, ranges: { aDigits: [2, 3], b: [12, 99] } },
  'word.3': { template: 'W5', ladders: { ':': ['fact'] }, ranges: { k: [2, 9], m: [2, 9], km: [10, 81] } },
  'word.4': { template: 'W3', ladders: { '-': ['sub.5'], '+': ['add.5'] }, regroup: [1, 4], ranges: { x: [2000, 9999], d: [100, 999] } },
  'word.5': { template: 'W6', ladders: { '×': ['mul.1'], '+': ['add.1', 'add.2', 'add.3', 'add.4'] },
    ranges: { p: [2, 9], a: [11, 29], q: [2, 9], b: [11, 29] } },
  'word.6': { template: 'W4', ladders: { '×': ['mul.1'] }, trapShare: 0.5, ranges: { p: [2, 9], a: [12, 99], q: [2, 9], b: [12, 99] } },
};

/** Golden-apple form of word.1: 3 digits − 2 digits + 2 digits, one regrouping per step (sub.3, add.3). */
export const WORD_RECOVERY_FIRST: WordLevelParams = {
  template: 'W1', ladders: { '-': ['sub.3'], '+': ['add.3'] }, regroup: [1, 1],
  ranges: { aDigits: [3, 3], b: [10, 99], c: [10, 99], r1: [100, 999] },
};

const LEVEL_ORDER = ['word.1', 'word.2', 'word.3', 'word.4', 'word.5', 'word.6'] as const;

/**
 * The units by template and story variant (HE-WORD writes each variant around its unit). Index = story.variant.
 */
export const WORD_UNITS: Readonly<Record<WordTemplate, readonly [WordUnit, WordUnit, WordUnit]>> = {
  W1: ['cards', 'flowers', 'emeralds'],
  W2: ['trees', 'shekels', 'blocks'],
  W3: ['pages', 'people', 'emeralds'],
  W4: ['km', 'pages', 'blocks'],
  W5: ['pages', 'people', 'books'],
  W6: ['shekels', 'people', 'emeralds'],
};

/** Deterministic fallbacks (from the December test where they fit), used only if the bounded search fails. */
export const WORD_FALLBACK: Readonly<Record<string, number[]>> = {
  'word.1': [2265, 879, 687],
  'word.2': [84, 23],
  'word.3': [2800, 40],
  'word.4': [3460, 628],
  'word.5': [6, 24, 5, 17],
  'word.6': [6, 58, 4, 73],
  recovery: [352, 18, 47],
};

export const WORD_NAMES = 12;
export const WORD_VARIANTS = 3;
const TRIES = 4000;
const STEPS: readonly MathStep[] = ['guided', 'plain', 'solo'];
const OP_TILES: readonly WordOp[] = ['+', '-', '×', ':'];

// ───────────────────────── Arithmetic and display ─────────────────────────

const apply = (op: WordOp, a: number, b: number): number => {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '×': return a * b;
    case ':': return a / b;
  }
};
/** The "one operation flipped" misconception (+ ↔ −, × → +, : → ×). */
const flip = (op: WordOp): WordOp => (op === '+' ? '-' : op === '-' ? '+' : op === '×' ? '+' : '×');
const sign = (op: WordOp): string => (op === '-' ? '−' : op);
const len = (n: number): number => String(n).length;
const inR = (x: number, r: Range): boolean => x >= r[0] && x <= r[1];
const mk = (op: WordOp, a: number, b: number): Step => ({ op, a, b, result: apply(op, a, b) });
const stepText = (s: Step): string => `${s.a} ${sign(s.op)} ${s.b} = ${s.result}`;

// ───────────────────────── Ladder fit ─────────────────────────

const digits = (n: number): number[] => [...String(n)].reverse().map(Number);

function carriesOf(x: number, y: number): number {
  const a = digits(x); const b = digits(y);
  let carry = 0; let n = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    carry = (a[i] ?? 0) + (b[i] ?? 0) + carry >= 10 ? 1 : 0;
    n += carry;
  }
  return n;
}

function borrowsOf(x: number, y: number): { borrows: number; zeroLenders: number } {
  const a = digits(x); const b = digits(y);
  let lent = 0; let borrows = 0; let zeroLenders = 0;
  for (let i = 0; i < a.length; i++) {
    if (lent && a[i] === 0) zeroLenders++;
    const borrow = a[i]! - lent < (b[i] ?? 0) ? 1 : 0;
    borrows += borrow;
    lent = borrow;
  }
  return { borrows, zeroLenders };
}

function fitsColumn(op: '+' | '-', x: number, y: number, p: ColumnParams): boolean {
  if (p.op !== op || p.blanks || p.topRange || p.edge) return false;
  if (op === '+') {
    const top = Math.max(len(x), len(y)); const bottom = Math.min(len(x), len(y)); const sum = x + y;
    return top === p.topDigits && inR(bottom, p.bottomDigits) && inR(carriesOf(x, y), p.regroup)
      && sum <= p.maxResult && (p.carryOut || len(sum) === top);
  }
  if (!(x > y && y > 0) || len(x) !== p.topDigits || !inR(len(y), p.bottomDigits)) return false;
  const { borrows, zeroLenders } = borrowsOf(x, y);
  return inR(borrows, p.regroup) && (!p.zeroLenders || inR(zeroLenders, p.zeroLenders));
}

function fitsTower(x: number, y: number, p: TowerParams): boolean {
  const [a, b] = len(x) >= len(y) ? [x, y] : [y, x];
  if (!inR(len(a), p.aDigits) || a % 10 === 0 || len(b) !== p.bDigits || !inR(b, p.bRange)) return false;
  if (p.bDigits === 2 && b % 10 === 0) return false;
  if (p.aZeroTens || p.zeroColumnCarry || p.estimate) return false;
  return a * b <= p.maxProduct && (p.carries === null || inR(towerCarries(a, b), p.carries));
}

/** T : per in the fact table: per = 10k, T : per = 10m, k and m 2–9 (so T = 100km). */
const fitsFact = (t: number, per: number): boolean => {
  const k = per / 10; const m = t / per / 10;
  return Number.isInteger(k) && Number.isInteger(m) && inR(k, [2, 9]) && inR(m, [2, 9]);
};

/** Does `s` lie inside ladder level `id`? (A level with a guided override fits by either form.) */
export function stepFitsLadder(s: Step, id: WordLadder): boolean {
  if (!Number.isSafeInteger(s.result) || s.result <= 0) return false;
  if (id === 'fact') return s.op === ':' && fitsFact(s.a, s.b);
  if (id.startsWith('mul.')) {
    const p = TOWER_LEVELS[id];
    return s.op === '×' && !!p && fitsTower(s.a, s.b, p);
  }
  const def = [...MATH_LEVELS.add, ...MATH_LEVELS.sub].find((d) => d.id === id);
  if (!def?.params || (s.op !== '+' && s.op !== '-')) return false;
  const forms = def.guided ? [def.params, { ...def.params, ...def.guided }] : [def.params];
  return forms.some((p) => fitsColumn(s.op as '+' | '-', s.a, s.b, p));
}

function stepOk(s: Step, p: WordLevelParams): boolean {
  if ((s.op === '+' || s.op === '-') && p.regroup) {
    const k = s.op === '+' ? carriesOf(s.a, s.b) : borrowsOf(s.a, s.b).borrows;
    if (!inR(k, p.regroup)) return false;
  }
  return (p.ladders[s.op] ?? []).some((id) => stepFitsLadder(s, id));
}

// ───────────────────────── Templates: steps, alternatives, plan tiles ─────────────────────────

type Tagged = { value: number; tag: Misconception };

function stepsOf(t: WordTemplate, n: readonly number[]): Step[] {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  switch (t) {
    case 'W1': { const s0 = mk('-', a, b); return [s0, mk('+', s0.result, c)]; }
    case 'W2': return [mk('×', a, b)];
    case 'W5': return [mk(':', a, b)];
    case 'W3': { const s0 = mk('-', a, b); return [s0, mk('+', a, s0.result)]; }
    case 'W6': { const s0 = mk('×', a, b); const s1 = mk('×', c, d); return [s0, s1, mk('+', s0.result, s1.result)]; }
    case 'W4': return [mk('×', a, b), mk('×', c, d)];
  }
}

/** W4: 0 when name0 drove more, 1 when name1 did. */
const winnerOf = (n: readonly number[]): 0 | 1 => ((n[0]! * n[1]!) > (n[2]! * n[3]!) ? 0 : 1);
/** W4: the name the per-trip comparison picks. */
const unitPickOf = (n: readonly number[]): 0 | 1 => (n[1]! > n[3]! ? 0 : 1);

function answerOf(t: WordTemplate, steps: readonly Step[], n: readonly number[]): number {
  if (t === 'W4') return steps[winnerOf(n)]!.result;
  return steps[steps.length - 1]!.result;
}

/** The misconception values of the final answer, in tag priority order. */
function finalAlternatives(t: WordTemplate, n: readonly number[]): Tagged[] {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  const wo = (value: number): Tagged => ({ value, tag: 'wrong-operation' });
  switch (t) {
    case 'W1': return [wo(a + b + c), wo(a - b - c), wo(a + b - c), { value: a - b, tag: 'one-step-only' }];
    case 'W2': return [wo(a + b)];
    case 'W5': return [wo(a * b), wo(a - b), wo(a + b)];
    case 'W3': return [wo(2 * a + b), wo(a + b), wo(b), { value: a - b, tag: 'one-step-only' }];
    case 'W6': return [wo(a + b + c * d), wo(a * b + c + d), wo(Math.abs(a * b - c * d)), wo(a + b + c + d),
      { value: a * b, tag: 'missed-group' }, { value: c * d, tag: 'missed-group' }];
    case 'W4': return [];
  }
}

/** The misconception values of a number part, in priority order (non-positive values dropped). */
function numberAlternatives(spec: Pick<WordSpec, 'story' | 'steps'>, key: string): Tagged[] {
  const t = spec.story.template; const n = spec.story.nums;
  const flipOf = (i: number): Tagged[] => {
    const s = spec.steps[i];
    return s ? [{ value: apply(flip(s.op), s.a, s.b), tag: 'wrong-operation' }] : [];
  };
  let out: Tagged[] = [];
  const m = /^(step|total)-(\d+)$/.exec(key);
  if (m) {
    const i = Number(m[2]);
    out = flipOf(i);
    if (m[1] === 'step' && i === spec.steps.length - 1) out = out.concat(finalAlternatives(t, n));
  } else if (key === 'answer') out = finalAlternatives(t, n);
  else if (key === 'answer-a') out = flipOf(0);
  return out.filter((x) => Number.isSafeInteger(x.value) && x.value > 0);
}

interface PlanOption { text: string; value: number; tag: Misconception | null }

/** The plan tile's options, the right one first (unshuffled). */
function planOptions(t: WordTemplate, n: readonly number[]): PlanOption[] {
  const [a = 0, b = 0, c = 0, d = 0] = n;
  const wo = 'wrong-operation' as const;
  switch (t) {
    case 'W1': return [
      { text: `${a} − ${b} + ${c}`, value: a - b + c, tag: null },
      { text: `${a} + ${b} + ${c}`, value: a + b + c, tag: wo },
      // a − b − c only while it stays a natural number (else a 4th grader rules it out unread): then a + b − c
      a - b - c > 0
        ? { text: `${a} − ${b} − ${c}`, value: a - b - c, tag: wo }
        : { text: `${a} + ${b} − ${c}`, value: a + b - c, tag: wo }];
    case 'W2': return [
      { text: `${a} × ${b}`, value: a * b, tag: null },
      { text: `${a} + ${b}`, value: a + b, tag: wo },
      { text: `${Math.max(a, b)} − ${Math.min(a, b)}`, value: Math.abs(a - b), tag: wo }];
    case 'W5': return [
      { text: `${a} : ${b}`, value: a / b, tag: null },
      { text: `${a} × ${b}`, value: a * b, tag: wo },
      { text: `${a} − ${b}`, value: a - b, tag: wo }];
    case 'W3': return [
      { text: `${a} + (${a} − ${b})`, value: 2 * a - b, tag: null },
      { text: `${a} + (${a} + ${b})`, value: 2 * a + b, tag: wo },
      { text: `${a} − ${b}`, value: a - b, tag: 'one-step-only' }];
    case 'W6': return [
      { text: `${a} × ${b} + ${c} × ${d}`, value: a * b + c * d, tag: null },
      { text: `${a} × ${b} + ${c} + ${d}`, value: a * b + c + d, tag: wo },
      { text: `${a} × ${b}`, value: a * b, tag: 'missed-group' }];
    case 'W4': return [
      { text: `${a} × ${b}`, value: a * b, tag: null },
      { text: `${a} + ${b}`, value: a + b, tag: wo },
      { text: `${b} − ${a}`, value: b - a, tag: wo }];
  }
}

// ───────────────────────── Parts ─────────────────────────

const num = (key: string, answer: number, unit?: WordUnit): MathPart =>
  (unit ? { kind: 'number', key, answer, unit: { word: unit } } : { kind: 'number', key, answer });

function partsFor(step: MathStep, t: WordTemplate, n: readonly number[], steps: readonly Step[], answer: number,
  unit: WordUnit, rng: Rng): MathPart[] {
  const parts: MathPart[] = [];
  const who = (): MathPart => ({ kind: 'tile', key: 'who', options: [{ term: 'name0' }, { term: 'name1' }], answer: winnerOf(n) });
  const last = steps.length - 1;
  if (step === 'guided') {
    const opts = planOptions(t, n);
    const order = rng.shuffle([0, 1, 2]);
    parts.push({ kind: 'tile', key: 'plan', options: order.map((i): MathTile => ({ math: opts[i]!.text })), answer: order.indexOf(0) });
  }
  if (step === 'guided' || step === 'plain') {
    steps.forEach((s, i) => {
      if (step === 'plain') {
        parts.push({ kind: 'tile', key: `op-${i}`, options: OP_TILES.map((o): MathTile => ({ math: sign(o) })), answer: OP_TILES.indexOf(s.op) });
      }
      parts.push(num(`step-${i}`, s.result, t === 'W4' || i === last || t === 'W3' ? unit : undefined));
    });
    if (t === 'W4') parts.push(who());
    return parts;
  }
  // solo
  if (t === 'W4') return [num('total-0', steps[0]!.result, unit), num('total-1', steps[1]!.result, unit), who()];
  if (t === 'W3') return [num('answer-a', steps[0]!.result, unit), num('answer', answer, unit)];
  return [num('answer', answer, unit)];
}

// ───────────────────────── Drawing ─────────────────────────

const rangeOf = (p: WordLevelParams, k: string): Range => p.ranges[k] ?? [0, 0];
const intIn = (rng: Rng, r: Range): number => rng.int(r[0], r[1]);
/** An n-digit number not ending in 0. */
const noZeroEnd = (rng: Rng, n: number): number => rng.int(10 ** (n - 2), 10 ** (n - 1) - 1) * 10 + rng.int(1, 9);

function drawNums(rng: Rng, p: WordLevelParams): number[] {
  switch (p.template) {
    case 'W1': {
      const aLen = intIn(rng, rangeOf(p, 'aDigits'));
      return [rng.int(10 ** (aLen - 1), 10 ** aLen - 1), intIn(rng, rangeOf(p, 'b')), intIn(rng, rangeOf(p, 'c'))];
    }
    case 'W2': return [noZeroEnd(rng, intIn(rng, rangeOf(p, 'aDigits'))), noZeroEnd(rng, 2)];
    case 'W5': {
      const k = intIn(rng, rangeOf(p, 'k')); const m = intIn(rng, rangeOf(p, 'm'));
      return [100 * k * m, 10 * k];
    }
    case 'W3': return [intIn(rng, rangeOf(p, 'x')), intIn(rng, rangeOf(p, 'd'))];
    case 'W6': case 'W4': {
      const two = (r: Range): number => { let v = intIn(rng, r); while (v % 10 === 0) v = intIn(rng, r); return v; };
      return [intIn(rng, rangeOf(p, 'p')), two(rangeOf(p, 'a')), intIn(rng, rangeOf(p, 'q')), two(rangeOf(p, 'b'))];
    }
  }
}

/** Every rule of the level for the numbers `n` (ladder fit, ranges, no coincidences, the W4 trap). */
export function wordNumsValid(p: WordLevelParams, n: readonly number[], trap?: boolean): boolean {
  const t = p.template;
  if (n.some((x) => !Number.isSafeInteger(x) || x <= 0)) return false;
  const steps = stepsOf(t, n);
  if (!steps.every((s) => stepOk(s, p))) return false;
  const answer = answerOf(t, steps, n);
  const [a = 0, b = 0, c = 0, d = 0] = n;
  // ranges
  switch (t) {
    case 'W1':
      if (!inR(len(a), rangeOf(p, 'aDigits')) || !inR(b, rangeOf(p, 'b')) || !inR(c, rangeOf(p, 'c'))) return false;
      if (!inR(steps[0]!.result, rangeOf(p, 'r1'))) return false;
      break;
    case 'W2': if (!inR(len(a), rangeOf(p, 'aDigits')) || !inR(b, rangeOf(p, 'b'))) return false; break;
    case 'W5': {
      const k = b / 10; const m = a / b / 10;
      if (!inR(k, rangeOf(p, 'k')) || !inR(m, rangeOf(p, 'm')) || k === m || !inR(k * m, rangeOf(p, 'km'))) return false;
      break;
    }
    case 'W3': if (!inR(a, rangeOf(p, 'x')) || !inR(b, rangeOf(p, 'd'))) return false; break;
    case 'W6': case 'W4':
      if (!inR(a, rangeOf(p, 'p')) || !inR(b, rangeOf(p, 'a')) || !inR(c, rangeOf(p, 'q')) || !inR(d, rangeOf(p, 'b'))) return false;
      if (t === 'W6' && a === c && b === d) return false;
      if (t === 'W4') {
        if (a === c || b === d || a * b === c * d) return false;
        if (trap !== undefined && (unitPickOf(n) !== winnerOf(n)) !== trap) return false;
      }
      break;
  }
  // no coincidences: every part's misconception values differ from its answer; no answer is a story number
  const spec = { story: { template: t, variant: 0, nums: [...n], names: [] }, steps };
  const expected: [string, number][] = steps.map((s, i): [string, number] => [`step-${i}`, s.result]);
  if (t === 'W4') steps.forEach((s, i) => expected.push([`total-${i}`, s.result]));
  else expected.push(['answer', answer]);
  if (t === 'W3') expected.push(['answer-a', steps[0]!.result]);
  for (const [key, v] of expected) {
    if (n.includes(v)) return false;
    if (numberAlternatives(spec, key).some((x) => x.value === v)) return false;
  }
  const opts = planOptions(t, n);
  if (new Set(opts.map((o) => o.text)).size !== opts.length) return false;
  if (opts.slice(1).some((o) => o.value === opts[0]!.value)) return false;
  if (opts.some((o) => !Number.isInteger(o.value) || o.value <= 0)) return false; // every tile a natural number
  return true;
}

/** The params genWord uses for (def, ref): recovery is one level easier (word.1 → WORD_RECOVERY_FIRST). */
export function wordParamsFor(def: LevelDef, ref: Pick<MathExerciseRef, 'itemId' | 'variant'>): WordLevelParams {
  const own = WORD_LEVEL_PARAMS[def.id];
  if (def.skill !== 'word' || !own) throw new Error(`genWord: ${def.id} is not a word level`);
  if (ref.variant !== 'recovery' || ref.itemId !== `m-${def.id}`) return own;
  const i = LEVEL_ORDER.indexOf(def.id as (typeof LEVEL_ORDER)[number]);
  return (i > 0 ? WORD_LEVEL_PARAMS[LEVEL_ORDER[i - 1]!] : undefined) ?? WORD_RECOVERY_FIRST;
}

const toMathStep = (s: MathStep | FactStep): MathStep =>
  ((STEPS as readonly string[]).includes(s) ? s as MathStep
    : STEPS[['fact-choose', 'fact-type', 'fact-missing'].indexOf(s)] ?? 'guided');

export function genWord(ref: MathExerciseRef, def: LevelDef): WordSpec {
  const p = wordParamsFor(def, ref);
  const recovery = ref.variant === 'recovery';
  const step: MathStep = recovery ? 'guided' : toMathStep(ref.step);
  const rng = createRng(hashSeed(`word|${ref.itemId}|${ref.seed}|${ref.variant ?? ''}`));
  const t = p.template;
  const trap = t === 'W4' ? rng.next() < (p.trapShare ?? 0.5) : undefined;
  let nums: number[] | null = null;
  for (let i = 0; i < TRIES && !nums; i++) {
    const n = drawNums(rng, p);
    if (wordNumsValid(p, n, trap)) nums = n;
  }
  if (!nums) {
    const key = p === WORD_RECOVERY_FIRST ? 'recovery' : (LEVEL_ORDER.find((id) => WORD_LEVEL_PARAMS[id] === p) ?? 'word.1');
    nums = [...(WORD_FALLBACK[key] ?? [])];
  }
  const variant = rng.int(0, WORD_VARIANTS - 1);
  const name0 = rng.int(0, WORD_NAMES - 1);
  const names = t === 'W4' ? [name0, (name0 + rng.int(1, WORD_NAMES - 1)) % WORD_NAMES] : [name0];
  const steps = stepsOf(t, nums);
  const answer = answerOf(t, steps, nums);
  const unit = WORD_UNITS[t][variant]!;
  const spec: WordSpec = {
    game: 'word', itemId: ref.itemId, step, seed: ref.seed, timerKey: 'word-problem',
    story: { template: t, variant, nums, names }, steps, answer, unit,
    parts: partsFor(step, t, nums, steps, answer, unit, rng),
  };
  if (recovery) spec.variant = 'recovery';
  return spec;
}

// ───────────────────────── Checking ─────────────────────────

/** The full solution, LTR: the steps joined by ", " (e.g. "2265 − 879 = 1386, 1386 + 687 = 2073"). */
export function wordExpected(spec: WordSpec): string {
  return spec.steps.map(stepText).join(', ');
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

/** The live check of part `index` (MathRegistry.checkPart). */
export function checkWordPart(spec: WordSpec, index: number, value: PartValue): MathCheck {
  const part = spec.parts[index];
  const full = wordExpected(spec);
  if (!part) return { verdict: 'wrong', expected: full, misconception: 'other' };
  if (part.kind === 'number') {
    const expected = String(part.answer);
    if (!isInt(value)) return { verdict: 'wrong', expected, misconception: 'other' };
    if (value === part.answer) return { verdict: 'correct' };
    const hit = numberAlternatives(spec, part.key).find((x) => x.value === value);
    return { verdict: 'wrong', expected, misconception: hit?.tag ?? 'other' };
  }
  if (part.kind !== 'tile') return { verdict: 'wrong', expected: full, misconception: 'other' };
  const right = part.options[part.answer];
  const expected = right && 'math' in right ? right.math : full;
  if (!isInt(value) || value < 0 || value >= part.options.length) return { verdict: 'wrong', expected, misconception: 'other' };
  if (value === part.answer) return { verdict: 'correct' };
  if (part.key === 'plan') {
    const picked = part.options[value];
    const opt = planOptions(spec.story.template, spec.story.nums).find((o) => picked && 'math' in picked && o.text === picked.math);
    return { verdict: 'wrong', expected, misconception: opt?.tag ?? 'other' };
  }
  if (part.key.startsWith('op-')) return { verdict: 'wrong', expected, misconception: 'wrong-operation' };
  if (part.key === 'who') {
    const unit = value === unitPickOf(spec.story.nums);
    return { verdict: 'wrong', expected, misconception: unit ? 'compared-unit-values' : 'other' };
  }
  return { verdict: 'wrong', expected, misconception: 'other' };
}

/** The whole problem: every part right. The first wrong part names the misconception. */
export function checkWord(spec: WordSpec, a: MathAnswer): MathCheck {
  const expected = wordExpected(spec);
  if (a.game !== 'word' || !Array.isArray(a.parts)) return { verdict: 'wrong', expected, misconception: 'other' };
  for (let i = 0; i < spec.parts.length; i++) {
    const c = checkWordPart(spec, i, a.parts[i] ?? null);
    if (c.verdict === 'wrong') return { verdict: 'wrong', expected, misconception: c.misconception ?? 'other' };
  }
  return { verdict: 'correct' };
}

/** The parts' expected values for the test hooks' tap sequences (one PartValue per part). */
export function wordSolution(spec: WordSpec): PartValue[] {
  return spec.parts.map((p: MathPart): PartValue => {
    switch (p.kind) {
      case 'number': case 'tile': case 'shape': return p.answer;
      case 'vertex-set': return [...p.answer];
      case 'vertex-pair': case 'side-pair': return p.valid[0] ?? null;
    }
  });
}
