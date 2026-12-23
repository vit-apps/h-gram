/**
 * Order of operations, סדר פעולות חשבון: the merge machine (math-expert, plan 2026-12-23 task M-OPS;
 * math-phase2-pedagogy §3.3). An exercise is a pure function of (itemId, step, seed, variant).
 *
 * The ladder, one change per level:
 *   ops.1  2 operations, + and − only                       48 − 20 + 5 = 33       trap: + before − (48 − 25)
 *   ops.2  2 operations, one × or :, which is not first     40 − 18 : 3 = 34       trap: left to right
 *   ops.3  2–3 operations, one pair of parentheses          30 : (5 × 2) + 9 = 12  trap: ignored parentheses
 *   ops.4  3–4 operations, a ×/: chain, no parentheses      24 : 3 × 2 + 21 : 7    trap: × before :
 *   ops.5  4 operations with parentheses, as in TP          48 − 3 × (54 : 6) + 5  all of the above
 *
 * The generator takes a shape (a token pattern: n = number, A = + or −, M = × or :), parses it into a tree
 * (equal precedence is left-associative), picks the operators, and then fills the numbers constructively
 * from the root down, using per-subtree feasible value sets so that:
 *   - every number shown and every intermediate value is a natural number 1..maxValue (TP never goes below 0);
 *   - every product has both factors in 1..10, every division is exact with divisor 1..10 and quotient 1..10;
 *   - ×1 and :1 are rare (TP has ": 1").
 * With probability trapShare the item is kept only if one of the level's wrong-order evaluations gives a
 * natural number different from the answer, so the trap really bites (bounded retries).
 *
 * Tokens are LTR, as in the notebook. A leaf ref `{ leaf: i }` is the index of its number token in
 * `tokens`; node ids are the operator tokens' order, left to right (node 0 is the leftmost operator).
 */
import type {
  MathAnswer, MathCheck, MathExerciseRef, Misconception, OpsNode, OpsRef, OpsSpec, OpsStepCheck, OpsToken, Rng,
} from '../core/types';
import type { LevelDef } from './ladders';
import { rngForRef } from './fractions';

type Sym = OpsNode['op'];
type AltTag = 'ignored-parentheses' | 'left-to-right' | 'mul-before-div';

export interface OpsLevelParams {
  /** Operations per item, inclusive (documentation; the shapes realise it). */
  ops: readonly [number, number];
  kinds: readonly Sym[];
  /** Pairs of parentheses per item. */
  parens: 0 | 1;
  /** Token patterns: n = number, A = + or −, M = × or :, and parentheses. */
  shapes: readonly string[];
  /** Largest number and intermediate value. */
  maxValue: number;
  /** Share of items kept only when one of `trapTags` really bites. */
  trapShare: number;
  /** The wrong orders this level targets (the evaluators of the final-mode check). */
  trapTags: readonly AltTag[];
}

const ALL: readonly Sym[] = ['+', '-', '×', ':'];

/** Generator parameters per level id. */
export const OPS_LEVEL_PARAMS: Record<string, OpsLevelParams> = {
  'ops.1': { ops: [2, 2], kinds: ['+', '-'], parens: 0, shapes: ['nAnAn'], maxValue: 100, trapShare: 0.7, trapTags: ['mul-before-div'] },
  'ops.2': { ops: [2, 2], kinds: ALL, parens: 0, shapes: ['nAnMn'], maxValue: 100, trapShare: 0.7, trapTags: ['left-to-right'] },
  'ops.3': {
    ops: [2, 3], kinds: ALL, parens: 1, maxValue: 100, trapShare: 0.7, trapTags: ['ignored-parentheses'],
    shapes: ['(nAn)Mn', 'nM(nAn)', '(nAn)MnAn', 'nAnM(nAn)', 'nM(nMn)An', 'nA(nAn)Mn', 'nM(nAn)An', 'nAnM(nMn)'],
  },
  'ops.4': {
    ops: [3, 4], kinds: ALL, parens: 0, maxValue: 100, trapShare: 0.7, trapTags: ['mul-before-div'],
    shapes: ['nMnMnAn', 'nAnMnMn', 'nMnMnAnMn', 'nAnMnMnMn', 'nMnAnMnMn', 'nMnMnMnAn'],
  },
  'ops.5': {
    ops: [4, 4], kinds: ALL, parens: 1, maxValue: 100, trapShare: 0.7, trapTags: ['ignored-parentheses', 'left-to-right', 'mul-before-div'],
    shapes: ['nAnMnA(nMn)', 'nA(nAn)MnMn', 'nAnM(nMn)An', '(nAn)MnAnMn', 'nM(nAn)AnMn', 'nAnMnM(nAn)', 'nA(nAnMn)Mn'],
  },
};

/** Recovery of ops.1 (golden apple): the same shape with small numbers. */
const RECOVERY_MAX = 20;
/** Share of attempts that may use ×1 or :1 at all (then half of their × and : nodes, at most). */
const ONE_SHARE = 0.08;
const MAX_ATTEMPTS = 80;

// ---------------------------------------------------------------------------------------------
// Tokens and parsing (shapes, typed text and spec tokens share one parser)
// ---------------------------------------------------------------------------------------------

type Raw = { t: 'num'; v: number } | { t: 'op'; op: Sym | null; cls: 'A' | 'M' } | { t: '(' } | { t: ')' };
type Tree =
  | { k: 'leaf'; tok: number; v: number }
  | { k: 'op'; tok: number; op: Sym | null; cls: 'A' | 'M'; left: Tree; right: Tree; paren: boolean };
type OpTree = Extract<Tree, { k: 'op' }>;
type Prec = (t: Extract<Raw, { t: 'op' }>) => number;

const clsOf = (op: Sym): 'A' | 'M' => (op === '+' || op === '-' ? 'A' : 'M');
const SCHOOL: Prec = (t) => (t.cls === 'A' ? 1 : 2);
const FLAT: Prec = () => 1;
/** × > : > + > −: the "× before :" (and "+ before −") misconception. */
const STRICT: Prec = (t) => ({ '-': 1, '+': 2, ':': 3, '×': 4 })[t.op ?? '+'];

/** Precedence climbing over raw tokens; equal precedence is left-associative. Throws on malformed input. */
function parse(raw: readonly Raw[], prec: Prec): Tree {
  let i = 0;
  const primary = (): Tree => {
    const t = raw[i];
    if (!t) throw new Error('ops: unexpected end of expression');
    if (t.t === 'num') { i++; return { k: 'leaf', tok: i - 1, v: t.v }; }
    if (t.t === '(') {
      i++;
      const e = expr(0);
      if (raw[i]?.t !== ')') throw new Error('ops: missing )');
      i++;
      if (e.k === 'leaf') throw new Error('ops: parentheses around a single number');
      return { ...e, paren: true };
    }
    throw new Error(`ops: unexpected token ${t.t}`);
  };
  const expr = (minPrec: number): Tree => {
    let left = primary();
    for (;;) {
      const t = raw[i];
      if (!t || t.t !== 'op' || prec(t) < minPrec) return left;
      const tok = i++;
      const right = expr(prec(t) + 1);
      left = { k: 'op', tok, op: t.op, cls: t.cls, left, right, paren: false };
    }
  };
  const tree = expr(0);
  if (i !== raw.length) throw new Error('ops: trailing tokens');
  return tree;
}

function shapeRaw(shape: string): Raw[] {
  return [...shape].map((c): Raw => {
    if (c === 'n') return { t: 'num', v: 0 };
    if (c === 'A' || c === 'M') return { t: 'op', op: null, cls: c };
    if (c === '(' || c === ')') return { t: c };
    throw new Error(`ops: bad shape character ${c}`);
  });
}

function specRaw(spec: Pick<OpsSpec, 'tokens' | 'nodes'>): Raw[] {
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  return spec.tokens.map((t): Raw => {
    if (t.t === 'num') return { t: 'num', v: t.v };
    if (t.t === 'op') {
      const op = byId.get(t.node)?.op;
      if (!op) throw new Error(`ops: token points at a missing node ${t.node}`);
      return { t: 'op', op, cls: clsOf(op) };
    }
    return { t: t.t };
  });
}

/** The value if every step is a natural number (≥ 0, exact), else null. */
function natEval(tree: Tree): number | null {
  if (tree.k === 'leaf') return tree.v;
  const a = natEval(tree.left), b = natEval(tree.right);
  if (a === null || b === null) return null;
  switch (tree.op) {
    case '+': return a + b;
    case '-': return a >= b ? a - b : null;
    case '×': return a * b;
    case ':': return b !== 0 && a % b === 0 ? a / b : null;
    default: return null;
  }
}

/** A wrong-order evaluation of the displayed tokens; null when a child could not have got it. */
function altValue(raw: readonly Raw[], tag: AltTag): number | null {
  try {
    if (tag === 'ignored-parentheses') return natEval(parse(raw.filter((t) => t.t !== '(' && t.t !== ')'), SCHOOL));
    return natEval(parse(raw, tag === 'left-to-right' ? FLAT : STRICT));
  } catch {
    return null;
  }
}

const ALT_ORDER: readonly AltTag[] = ['ignored-parentheses', 'left-to-right', 'mul-before-div'];

// ---------------------------------------------------------------------------------------------
// Building a spec from a filled tree
// ---------------------------------------------------------------------------------------------

type Built = Pick<OpsSpec, 'tokens' | 'nodes' | 'root' | 'answer'>;

/** Tokens and nodes from a filled tree: node ids follow the operator tokens left to right. */
function build(tree: Tree): Built {
  const tokens: OpsToken[] = [];
  const leafTok = new Map<Tree, number>();
  const opTokOf = new Map<OpTree, number>();
  const emit = (t: Tree): void => {
    if (t.k === 'leaf') { tokens.push({ t: 'num', v: t.v }); leafTok.set(t, tokens.length - 1); return; }
    if (t.paren) tokens.push({ t: '(' });
    emit(t.left);
    tokens.push({ t: 'op', node: -1 });
    opTokOf.set(t, tokens.length - 1);
    emit(t.right);
    if (t.paren) tokens.push({ t: ')' });
  };
  emit(tree);
  const opToks = [...opTokOf.entries()].sort((a, b) => a[1] - b[1]);
  const idOf = new Map<OpTree, number>(opToks.map(([t], i) => [t, i]));
  for (const [t, tok] of opToks) tokens[tok] = { t: 'op', node: idOf.get(t)! };
  const ref = (t: Tree): OpsRef => (t.k === 'leaf' ? { leaf: leafTok.get(t)! } : { node: idOf.get(t)! });
  const nodes: OpsNode[] = opToks.map(([t], id) => {
    const value = natEval(t);
    if (value === null || t.op === null) throw new Error('ops: internal error, unfilled tree');
    return { id, op: t.op, left: ref(t.left), right: ref(t.right), value };
  });
  if (tree.k === 'leaf') throw new Error('ops: an expression needs an operation');
  return { tokens, nodes, root: idOf.get(tree)!, answer: nodes[idOf.get(tree)!]!.value };
}

/**
 * A spec body from typed text (worksheet items, tests, the UI's own tests): `48 − 3 × (54 : 6) + 5`.
 * Accepts − or -, × or x or *, : or ÷. Throws when a step is not a natural number.
 */
export function parseOpsExpr(text: string): Built {
  const raw: Raw[] = [];
  for (const m of text.matchAll(/\d+|\S/g)) {
    const x = m[0];
    if (/^\d+$/.test(x)) raw.push({ t: 'num', v: Number(x) });
    else if (x === '(' || x === ')') raw.push({ t: x });
    else {
      const op: Sym | undefined = ({ '+': '+', '-': '-', '−': '-', '×': '×', x: '×', '*': '×', ':': ':', '÷': ':' } as Record<string, Sym>)[x];
      if (!op) throw new Error(`ops: unexpected character ${x}`);
      raw.push({ t: 'op', op, cls: clsOf(op) });
    }
  }
  const tree = parse(raw, SCHOOL);
  if (natEval(tree) === null) throw new Error(`ops: ${text} has a step that is not a natural number`);
  return build(tree);
}

// ---------------------------------------------------------------------------------------------
// The constructive fill
// ---------------------------------------------------------------------------------------------

type Feasible = boolean[];
const feasibleCache = new Map<string, Feasible>();

const sig = (t: Tree): string => (t.k === 'leaf' ? 'n' : `${t.paren ? '[' : '('}${sig(t.left)}${t.op}${sig(t.right)})`);

/** Can a ×/: node use 1 as a factor or divisor? */
const oneOk = (x: number, allowOne: boolean): boolean => allowOne || x !== 1;

/** Which values 1..max the subtree can take, under every rule of §3.3. */
function feasible(t: Tree, max: number, allowOne: boolean): Feasible {
  const key = `${sig(t)}|${max}|${allowOne}`;
  const hit = feasibleCache.get(key);
  if (hit) return hit;
  const f: Feasible = new Array<boolean>(max + 1).fill(false);
  if (t.k === 'leaf') for (let v = 1; v <= max; v++) f[v] = true;
  else {
    const L = feasible(t.left, max, allowOne), R = feasible(t.right, max, allowOne);
    for (let v = 1; v <= max; v++) f[v] = splits(t, v, L, R, max, allowOne).length > 0;
  }
  feasibleCache.set(key, f);
  return f;
}

/** Every (left, right) pair that gives v at this node. */
function splits(t: OpTree, v: number, L: Feasible, R: Feasible, max: number, allowOne: boolean): [number, number][] {
  const out: [number, number][] = [];
  switch (t.op) {
    case '+':
      for (let a = 1; a < v; a++) if (L[a] && R[v - a]) out.push([a, v - a]);
      break;
    case '-':
      for (let b = 1; v + b <= max; b++) if (R[b] && L[v + b]) out.push([v + b, b]);
      break;
    case '×':
      for (let a = 1; a <= 10; a++) {
        if (v % a !== 0) continue;
        const b = v / a;
        if (b <= 10 && L[a] && R[b] && oneOk(a, allowOne) && oneOk(b, allowOne)) out.push([a, b]);
      }
      break;
    case ':':
      if (v > 10) break;
      for (let b = 1; b <= 10 && v * b <= max; b++) if (L[v * b] && R[b] && oneOk(b, allowOne)) out.push([v * b, b]);
      break;
    default:
      throw new Error('ops: operator not chosen');
  }
  return out;
}

/** Fill the leaves so that the subtree's value is v (v is feasible). */
function fill(t: Tree, v: number, max: number, allowOne: boolean, rng: Rng): void {
  if (t.k === 'leaf') { t.v = v; return; }
  let cands = splits(t, v, feasible(t.left, max, allowOne), feasible(t.right, max, allowOne), max, allowOne);
  if (allowOne && (t.op === '×' || t.op === ':') && rng.next() < 0.5) {
    const noOne = cands.filter(([a, b]) => b !== 1 && (t.op === ':' || a !== 1));
    if (noOne.length > 0) cands = noOne;
  }
  const [a, b] = rng.pick(cands);
  fill(t.left, a, max, allowOne, rng);
  fill(t.right, b, max, allowOne, rng);
}

function chooseOps(t: Tree, kinds: readonly Sym[], rng: Rng): void {
  if (t.k === 'leaf') return;
  const pool = kinds.filter((k) => clsOf(k) === t.cls);
  if (pool.length === 0) throw new Error(`ops: no ${t.cls} operators in this level`);
  t.op = rng.pick(pool);
  chooseOps(t.left, kinds, rng);
  chooseOps(t.right, kinds, rng);
}

function paramsFor(ref: MathExerciseRef, def: LevelDef): OpsLevelParams {
  if (def.skill !== 'ops') throw new Error(`genOps: level ${def.id} is not an order-of-operations level`);
  const own = OPS_LEVEL_PARAMS[def.id];
  if (!own) throw new Error(`genOps: no parameters for level ${def.id}`);
  if (ref.variant !== 'recovery') return own;
  const n = Number(def.id.slice('ops.'.length));
  return OPS_LEVEL_PARAMS[`ops.${n - 1}`] ?? { ...own, maxValue: RECOVERY_MAX };
}

/**
 * recovery (golden apple): one level easier at `guided`, keyed by the original item (ops.N → an ops.(N−1)
 * exercise; ops.1 → ops.1 with numbers ≤ 20). guided and plain play step by step; solo types only the answer.
 */
export function genOps(ref: MathExerciseRef, def: LevelDef): OpsSpec {
  const p = paramsFor(ref, def);
  const recovery = ref.variant === 'recovery';
  const step = recovery ? 'guided' : ref.step;
  const rng = rngForRef(ref);
  const wantTrap = rng.next() < p.trapShare;
  let body: Built | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const tree = parse(shapeRaw(rng.pick(p.shapes)), SCHOOL);
    chooseOps(tree, p.kinds, rng);
    const allowOne = rng.next() < ONE_SHARE;
    const f = feasible(tree, p.maxValue, allowOne);
    const roots: number[] = [];
    for (let v = 1; v <= p.maxValue; v++) if (f[v]) roots.push(v);
    if (roots.length === 0) continue;
    fill(tree, rng.pick(roots), p.maxValue, allowOne, rng);
    const b = build(tree);
    body = b;
    if (!wantTrap || bites(b, p.trapTags)) break;
  }
  if (!body) throw new Error(`genOps: no item for ${def.id}`);
  return {
    game: 'ops',
    itemId: ref.itemId,
    step,
    seed: ref.seed,
    ...(ref.variant ? { variant: ref.variant } : {}),
    timerKey: 'order-ops',
    ...body,
    mode: step === 'solo' ? 'final' : 'step',
  };
}

function bites(b: Built, tags: readonly AltTag[]): boolean {
  const raw = specRaw(b);
  return tags.some((tag) => {
    const v = altValue(raw, tag);
    return v !== null && v !== b.answer;
  });
}

// ---------------------------------------------------------------------------------------------
// The step check, the solution and the final check
// ---------------------------------------------------------------------------------------------

interface Info { byId: Map<number, OpsNode>; paren: Set<number> }
const infoCache = new WeakMap<OpsSpec, Info>();

/** The nodes and which of them are wrapped in parentheses (the root of the tokens between a pair). */
function info(spec: OpsSpec): Info {
  const hit = infoCache.get(spec);
  if (hit) return hit;
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of spec.nodes) for (const r of [n.left, n.right]) if ('node' in r) parent.set(r.node, n.id);
  const tokOf = new Map<number, number>();
  spec.tokens.forEach((t, i) => { if (t.t === 'op') tokOf.set(t.node, i); });
  const paren = new Set<number>();
  const stack: number[] = [];
  spec.tokens.forEach((t, q) => {
    if (t.t === '(') stack.push(q);
    if (t.t !== ')') return;
    const p = stack.pop();
    if (p === undefined) return;
    const inside = (id: number): boolean => { const i = tokOf.get(id); return i !== undefined && i > p && i < q; };
    for (const n of spec.nodes) {
      const up = parent.get(n.id);
      if (inside(n.id) && (up === undefined || !inside(up))) paren.add(n.id);
    }
  });
  const out = { byId, paren };
  infoCache.set(spec, out);
  return out;
}

const isAdd = (op: Sym): boolean => op === '+' || op === '-';

/** The live step check: `tapped` is valid iff both its operands are numbers now (every legal order). */
export function opsStep(spec: OpsSpec, done: readonly number[], tapped: number): OpsStepCheck {
  const { byId, paren } = info(spec);
  const node = byId.get(tapped);
  const resolved = new Set(done);
  if (!node || resolved.has(tapped)) return { valid: false, misconception: 'other' };
  const pending = (r: OpsRef): OpsNode | null => ('node' in r && !resolved.has(r.node) ? byId.get(r.node) ?? null : null);
  if (!pending(node.left) && !pending(node.right)) return { valid: true, value: node.value };

  // The number shown next to the operator on each side belongs to the deepest pending node on that spine.
  const spine = (start: OpsRef, side: 'left' | 'right'): { last: OpsNode | null; crossesParen: boolean } => {
    let last: OpsNode | null = null, crossesParen = false;
    for (let c = pending(start); c; c = pending(c[side])) {
      last = c;
      if (paren.has(c.id)) crossesParen = true;
    }
    return { last, crossesParen };
  };
  const l = spine(node.left, 'right'), r = spine(node.right, 'left');
  if (l.crossesParen || r.crossesParen) return { valid: false, misconception: 'ignored-parentheses' };
  const blockers = [l.last, r.last].filter((x): x is OpsNode => x !== null);
  if (isAdd(node.op) && blockers.some((b) => !isAdd(b.op))) return { valid: false, misconception: 'left-to-right' };
  return { valid: false, misconception: 'mul-before-div' };
}

/** The worksheet rounds: each round does every operation that is ready. */
function rounds(spec: OpsSpec): number[][] {
  const done: number[] = [];
  const out: number[][] = [];
  while (done.length < spec.nodes.length) {
    const ready = spec.nodes.filter((n) => !done.includes(n.id) && opsStep(spec, done, n.id).valid).map((n) => n.id);
    if (ready.length === 0) throw new Error('ops: malformed tree');
    out.push(ready);
    done.push(...ready);
  }
  return out;
}

/** One legal order with its values (the test hooks' tap source). */
export function opsSolution(spec: OpsSpec): { node: number; value: number }[] {
  const { byId } = info(spec);
  return rounds(spec).flat().map((id) => ({ node: id, value: byId.get(id)!.value }));
}

/** The row as shown after the given nodes are done. */
function render(spec: OpsSpec, resolved: ReadonlySet<number>): string {
  const { byId, paren } = info(spec);
  const num = (i: number): string => { const t = spec.tokens[i]; return t && t.t === 'num' ? String(t.v) : '?'; };
  const show = (r: OpsRef): string => {
    if ('leaf' in r) return num(r.leaf);
    const n = byId.get(r.node)!;
    if (resolved.has(n.id)) return String(n.value);
    const s = `${show(n.left)} ${n.op === '-' ? '−' : n.op} ${show(n.right)}`;
    return paren.has(n.id) ? `(${s})` : s;
  };
  return show({ node: spec.root });
}

/** Expected display: the worksheet chain after the first line, e.g. `6 + 60 − 2 = 66 − 2 = 64`. */
function expectedOf(spec: OpsSpec): string {
  const done = new Set<number>();
  return rounds(spec).map((r) => { for (const id of r) done.add(id); return render(spec, done); }).join(' = ');
}

function finalCheck(spec: OpsSpec, value: number | null, expected: string): MathCheck {
  if (value === spec.answer) return { verdict: 'correct' };
  if (value === null || !Number.isInteger(value)) return { verdict: 'wrong', expected };
  const raw = specRaw(spec);
  const tag: Misconception = ALT_ORDER.find((t) => altValue(raw, t) === value) ?? 'other';
  return { verdict: 'wrong', expected, misconception: tag };
}

/**
 * Final mode (solo), or a step answer with no steps: the value, tagged by the first matching wrong-order
 * evaluation (ignored-parentheses, left-to-right, mul-before-div; non-natural ones skipped), else `other`.
 * Step mode: every step must be legal when taken and its typed value right, and every node done.
 */
export function checkOps(spec: OpsSpec, a: MathAnswer): MathCheck {
  const expected = expectedOf(spec);
  if (a.game !== 'ops') return { verdict: 'wrong', expected, misconception: 'other' };
  if (spec.mode === 'final' || a.steps.length === 0) return finalCheck(spec, a.final, expected);
  const done: number[] = [];
  for (let i = 0; i < a.steps.length; i++) {
    const s = a.steps[i]!;
    const r = opsStep(spec, done, s.node);
    const cells = [{ row: 'part' as const, col: i }];
    if (!r.valid) return { verdict: 'wrong', expected, cells, misconception: r.misconception };
    if (s.value !== r.value) return { verdict: 'wrong', expected, cells, misconception: 'other' };
    done.push(s.node);
  }
  if (done.length !== spec.nodes.length) return { verdict: 'wrong', expected, cells: [{ row: 'part', col: done.length }] };
  if (a.final !== null && a.final !== spec.answer) return { verdict: 'wrong', expected };
  return { verdict: 'correct' };
}
