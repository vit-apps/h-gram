/**
 * מכונת הסדר: the ops math game (`ops` specs, ops.1-5; phase 2, plan 2026-12-23 §B and §A.3, gameplay §2.4).
 *
 * The expression is an LTR row of number blocks (stone) and operator gears; a pair of parentheses is a glass
 * cage around its blocks. Two modes (spec.mode):
 *   step   (guided, plain) tap the operator to do NOW; its two neighbours glow and slide into the machine, the
 *          child types the result on the host's keypad and the three blocks fuse into one (a "chunk"). Repeat
 *          until one block is left; it drops into the chute and pops out as a gem. Every order the rules allow is
 *          accepted (ctx.math.opsStep decides; `36 : 6 + 20 × 3` may start with either). A tap that is not ready
 *          is tagged on the spot (misconception) and is the one miss: the rule strip lights the rule behind it.
 *          A typed value that does not match the two blocks is also the miss (one try, like the facts).
 *          Guided shows the rule strip (סוגריים, כפל וחילוק, חיבור וחיסור) from the start.
 *   final  (solo) the expression is shown whole and only the final answer is typed.
 * The right/wrong verdict always comes from ctx.math (opsStep per tap, check at the end); this file only reads
 * `spec` for what to draw and to drive the test bridge. Never a focusable input; the host keypad stays on.
 *
 * Layout (360 x 640 with the keypad): the blocks are packed into rows by `opsLayout` (the same function the
 * tests use): an operator travels with the block after it, a cage never splits, and the block size steps down
 * (1, 0.85, 0.72) until two rows are enough. Operators are always 48 px wide and tall.
 *
 * Testids (stage is dir="ltr"; buttons only in step mode):
 *   mx-ops               the root (div): data-mode = step | final, data-result = correct | wrong once answered
 *   ops-board            the expression (div, role=group); rows are div.ops-row
 *   ops-num-<t>          the number block of token t (div; t = index in spec.tokens); data-value
 *   ops-fused-<n>        the block that node n turned into (div); data-value
 *   ops-op-<n>           the operator of node n: a button in step mode (tap = do it now), a div in final mode
 *   ops-cage-<n>         the glass cage around the parentheses whose root node is n (div)
 *   ops-work             the machine under the board (div): data-state = pick | type | final | done
 *   ops-slot             the result box (div, role=textbox); data-value = what is typed
 *   ops-rules            the rule strip (div); data-shown, children ops-rule-0..2 (data-hot)
 *   ops-gem              the gem after the last fusion (div)
 * The keypad keys are the host's (mkey-0..9, mkey-back, mkey-ok).
 */
import type { MathAnswer, Misconception, OpsNode, OpsRef, OpsSpec } from '../../../core/types';
import { MATH_OPS as T } from '../../../i18n/math/ops';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './ops.css';

type Sym = OpsNode['op'];

// ───────────────────────── the pure model ─────────────────────────

/** One thing on the board. A num is a leaf (`leaf` = token index) or a fused node (`node`). */
export type OpsAtom =
  | { k: 'num'; value: number; leaf?: number; node?: number }
  | { k: 'op'; node: number; op: Sym }
  | { k: 'cage'; node: number; items: OpsAtom[] };

const symOf = (op: Sym): string => (op === '-' ? '−' : op);

/** The nodes that sit in a pair of parentheses: the top node of the operators between each pair. */
export function opsCageNodes(spec: OpsSpec): Set<number> {
  const parent = new Map<number, number>();
  for (const n of spec.nodes) for (const r of [n.left, n.right]) if ('node' in r) parent.set(r.node, n.id);
  const tokOf = new Map<number, number>();
  spec.tokens.forEach((t, i) => { if (t.t === 'op') tokOf.set(t.node, i); });
  const cages = new Set<number>();
  const stack: number[] = [];
  spec.tokens.forEach((t, q) => {
    if (t.t === '(') stack.push(q);
    if (t.t !== ')') return;
    const p = stack.pop();
    if (p === undefined) return;
    const inside = (id: number): boolean => { const i = tokOf.get(id); return i !== undefined && i > p && i < q; };
    for (const n of spec.nodes) {
      const up = parent.get(n.id);
      if (inside(n.id) && (up === undefined || !inside(up))) cages.add(n.id);
    }
  });
  return cages;
}

/** The board after the nodes in `resolved` (id → value) have fused: a flat list of atoms, left to right. */
export function opsAtoms(spec: OpsSpec, resolved: ReadonlyMap<number, number>): OpsAtom[] {
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const cages = opsCageNodes(spec);
  const show = (r: OpsRef): OpsAtom[] => {
    if ('leaf' in r) {
      const t = spec.tokens[r.leaf];
      return [{ k: 'num', value: t && t.t === 'num' ? t.v : 0, leaf: r.leaf }];
    }
    const n = byId.get(r.node)!;
    const v = resolved.get(n.id);
    if (v !== undefined) return [{ k: 'num', value: v, node: n.id }];
    const items = [...show(n.left), { k: 'op', node: n.id, op: n.op } as OpsAtom, ...show(n.right)];
    return cages.has(n.id) ? [{ k: 'cage', node: n.id, items }] : items;
  };
  return show({ node: spec.root });
}

/** Nodes whose two operands are both numbers now, in left-to-right order: exactly the legal taps (opsStep valid). */
export function opsReady(spec: OpsSpec, resolved: ReadonlyMap<number, number>): number[] {
  const isNum = (r: OpsRef): boolean => 'leaf' in r || resolved.has(r.node);
  return spec.nodes.filter((n) => !resolved.has(n.id) && isNum(n.left) && isNum(n.right)).map((n) => n.id);
}

const atomsText = (atoms: readonly OpsAtom[]): string => atoms.map((a) =>
  a.k === 'num' ? String(a.value) : a.k === 'op' ? symOf(a.op) : `(${atomsText(a.items)})`).join(' ');

/**
 * The worksheet chain after the first line (the same text ctx.math's checker gives as `expected`): the line after
 * each round of fusions, e.g. `6 + 20 = 26` for `6 + 4 × 5`.
 */
export function opsChain(spec: OpsSpec): string {
  const resolved = new Map<number, number>();
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const lines: string[] = [];
  while (resolved.size < spec.nodes.length) {
    const ready = opsReady(spec, resolved);
    if (ready.length === 0) break;
    for (const id of ready) resolved.set(id, byId.get(id)!.value);
    lines.push(atomsText(opsAtoms(spec, resolved)));
  }
  return lines.join(' = ');
}

// ── layout: mirrors ops.css (the numbers below are the CSS sizes at scale 1) ──

/** Block sizes the layout tries, biggest first (CSS var --ops-s). */
export const OPS_SCALES = [1, 0.85, 0.72] as const;
const FONT_PX = 40;
const DIGIT_W = 27;
const NUM_PAD = 14;
const NUM_BORDER = 6;
const OP_W = 48;
const GAP = 4;
const CAGE_PAD = 16;
/** Usable width at 360 px: the screen minus the overlay's side padding. */
export const OPS_ROW_MAX = 334;
const WORK_H = 52;
const RULES_H = 30;
const STAGE_GAPS = 12;

function atomWidth(a: OpsAtom, s: number): number {
  if (a.k === 'op') return OP_W;
  if (a.k === 'num') return Math.max(FONT_PX * s, String(a.value).length * DIGIT_W * s + NUM_PAD * s + NUM_BORDER);
  return a.items.reduce((w, x) => w + atomWidth(x, s) + GAP, -GAP) + CAGE_PAD;
}

/** Units of a row: the first atom alone, then each operator with the atom after it. */
function unitsOf(atoms: readonly OpsAtom[]): OpsAtom[][] {
  const units: OpsAtom[][] = [];
  for (let i = 0; i < atoms.length; i += 1) {
    const a = atoms[i]!;
    const next = atoms[i + 1];
    if (a.k === 'op' && next) { units.push([a, next]); i += 1; } else units.push([a]);
  }
  return units;
}

export interface OpsLayout { scale: number; rows: OpsAtom[][]; widths: number[]; height: number }

function pack(atoms: readonly OpsAtom[], s: number): { rows: OpsAtom[][]; widths: number[] } {
  const units: OpsAtom[][] = [];
  for (const u of unitsOf(atoms)) {
    const w = u.reduce((x, a) => x + atomWidth(a, s) + GAP, -GAP);
    if (w > OPS_ROW_MAX && u.length > 1) for (const a of u) units.push([a]); else units.push(u);
  }
  const rows: OpsAtom[][] = [];
  const widths: number[] = [];
  for (const u of units) {
    const w = u.reduce((x, a) => x + atomWidth(a, s) + GAP, -GAP);
    const last = widths.length - 1;
    if (last >= 0 && widths[last]! + GAP + w <= OPS_ROW_MAX) {
      rows[last]!.push(...u);
      widths[last] = widths[last]! + GAP + w;
    } else {
      rows.push([...u]);
      widths.push(w);
    }
  }
  return { rows, widths };
}

/**
 * How the board is laid out at 360 px: the biggest block size that needs at most two rows (else the smallest),
 * the rows, each row's width, and the stage height (rows + the machine + the rule strip). Used by the DOM and by
 * the layout test; `atoms` defaults to the whole starting expression.
 */
export function opsLayout(spec: OpsSpec, atoms: readonly OpsAtom[] = opsAtoms(spec, new Map()), scale?: number): OpsLayout {
  const pick = scale ?? OPS_SCALES.find((s) => pack(atoms, s).rows.length <= 2) ?? OPS_SCALES[OPS_SCALES.length - 1]!;
  const { rows, widths } = pack(atoms, pick);
  const rowH = Math.max(48, Math.round(56 * pick));
  return { scale: pick, rows, widths, height: rows.length * rowH + (rows.length - 1) * GAP + WORK_H + RULES_H + STAGE_GAPS };
}

// ───────────────────────── host texts ─────────────────────────

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const opsMeta: MathGameMeta<'ops'> = {
  prompt: (spec: OpsSpec) => (spec.mode === 'final' ? T.promptFinal : T.prompt),
  expected: (spec: OpsSpec) => opsChain(spec),
  scene: 'village',
};

// ───────────────────────── the game ─────────────────────────

/** A typed result holds at most this many digits (every value is 1..100). */
const MAX_DIGITS = 3;
const FUSE_MS = 420;
const GEM_MS = 900;

const opTestid = (node: number): string => `ops-op-${node}`;
const digitTaps = (s: string): MathTap[] => [...s].map((ch) => ({ testid: keypadTestid(ch as KeypadKey) }));

export const createOpsGame: MathGameFactory<'ops'> = (env, spec: OpsSpec): MathGameUi => {
  const { ctx } = env;
  const final = spec.mode === 'final';
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const layoutAtStart = opsLayout(spec);

  /** Fused nodes: id → value (insertion order = the order the child fused them). */
  const resolved = new Map<number, number>();
  const steps: { node: number; value: number | null }[] = [];
  /** The operator the child chose and the value its two blocks give (step mode). */
  let pending: { node: number; value: number } | null = null;
  let typed = '';
  let freshNode: number | null = null;
  let wrongNode: number | null = null;
  let hot: boolean[] = [false, false, false];
  let rulesShown = !final && spec.step === 'guided';
  let note = '';
  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  // ── DOM ──

  const board = h('div', { class: 'ops-board', testid: 'ops-board', dir: 'ltr', role: 'group', 'aria-label': T.boardAria });
  const slotEl = h('div', {
    class: 'ops-slot', testid: 'ops-slot', role: 'textbox', 'aria-readonly': 'true',
    'aria-label': final ? T.answerSlotAria : T.slotAria,
  });
  const eqEl = h('div', { class: 'ops-eq', dir: 'ltr' });
  const hintEl = h('div', { class: 'ops-hint', dir: 'rtl', role: 'status', 'aria-live': 'polite' });
  const work = h('div', { class: 'ops-work', testid: 'ops-work', role: 'group', 'aria-label': T.workAria }, eqEl, hintEl);
  const ruleEls = T.rule.steps.map((label, i) => h('span', { class: 'ops-rule', testid: `ops-rule-${i}`, 'data-hot': 'false' },
    h('b', { class: 'ops-rule-sign', dir: 'ltr', 'aria-hidden': 'true' }, ...T.rule.signs[i]!.map((x) => h('i', null, x))), label));
  const rules = h('div', { class: 'ops-rules', testid: 'ops-rules', dir: 'rtl', role: 'img', 'aria-label': T.rule.aria, 'data-shown': 'false' },
    ...ruleEls, h('span', { class: 'ops-rule-note', testid: 'ops-rule-note', hidden: true }, T.rule.sameRank));
  const noteEl = rules.querySelector<HTMLElement>('.ops-rule-note')!;

  const root = h('div', {
    class: 'mx-ops', testid: 'mx-ops', dir: 'ltr', 'data-item': spec.itemId, 'data-mode': spec.mode, 'data-step': spec.step,
    'data-scale': String(layoutAtStart.scale), style: { '--ops-s': layoutAtStart.scale },
  }, board, work, rules);
  env.stage.appendChild(root);
  env.keypad(true);

  const refKey = (r: OpsRef): string => ('leaf' in r ? `l${r.leaf}` : `n${r.node}`);

  function atomEl(a: OpsAtom, glow: ReadonlySet<string>): HTMLElement {
    if (a.k === 'num') {
      const key = a.leaf !== undefined ? `l${a.leaf}` : `n${a.node}`;
      const fused = a.node !== undefined;
      return h('div', {
        class: ['ops-num', fused && 'is-fused', glow.has(key) && 'is-operand', fused && a.node === freshNode && 'is-fresh'],
        testid: fused ? `ops-fused-${a.node}` : `ops-num-${a.leaf}`,
        'data-value': String(a.value),
        'aria-label': fused ? T.fusedAria(a.value) : T.numAria(a.value),
      }, String(a.value));
    }
    if (a.k === 'op') {
      const active = pending?.node === a.node;
      const cls = ['ops-op', active && 'is-active', a.node === wrongNode && 'is-wrong'];
      if (final) {
        return h('div', { class: [...cls, 'is-static'], testid: opTestid(a.node), 'data-op': a.op, role: 'img', 'aria-label': T.opStaticAria[a.op] },
          h('span', { class: 'ops-sign', 'aria-hidden': 'true' }, symOf(a.op)));
      }
      return h('button', {
        type: 'button', class: cls, tabindex: '-1', testid: opTestid(a.node), 'data-op': a.op, 'aria-label': T.opAria[a.op],
        'aria-pressed': String(active), disabled: done, onclick: () => tapOp(a.node),
      }, h('span', { class: 'ops-sign', 'aria-hidden': 'true' }, symOf(a.op)));
    }
    return h('div', { class: 'ops-cage', testid: `ops-cage-${a.node}`, role: 'group', 'aria-label': T.cageAria },
      ...a.items.map((x) => atomEl(x, glow)));
  }

  function renderBoard(): void {
    const atoms = opsAtoms(spec, resolved);
    const glow = new Set<string>();
    if (pending) {
      const n = byId.get(pending.node)!;
      glow.add(refKey(n.left)); glow.add(refKey(n.right));
    }
    const { rows } = opsLayout(spec, atoms, layoutAtStart.scale);
    board.replaceChildren(...rows.map((row) => h('div', { class: 'ops-row', dir: 'ltr' }, ...row.map((a) => atomEl(a, glow)))));
  }

  function renderWork(): void {
    const total = spec.nodes.length;
    let state = final ? 'final' : 'pick';
    if (done && resolved.size === total && !final) state = 'done';
    else if (!final && pending) state = 'type';
    work.dataset.state = state;
    slotEl.textContent = typed;
    slotEl.dataset.value = typed;
    if (final) {
      eqEl.replaceChildren(h('span', { class: 'ops-eqsign' }, '='), slotEl);
      hintEl.textContent = done ? note : T.hint.final;
    } else if (pending) {
      const n = byId.get(pending.node)!;
      const side = (r: OpsRef): string => {
        if ('leaf' in r) { const t = spec.tokens[r.leaf]; return t && t.t === 'num' ? String(t.v) : '0'; }
        return String(resolved.get(r.node) ?? 0);
      };
      eqEl.replaceChildren(
        h('span', { class: 'ops-mini' }, side(n.left)), h('span', { class: 'ops-mini ops-mini-op' }, symOf(n.op)),
        h('span', { class: 'ops-mini' }, side(n.right)), h('span', { class: 'ops-eqsign' }, '='), slotEl);
      hintEl.textContent = '';
    } else {
      eqEl.replaceChildren();
      hintEl.textContent = state === 'done' ? T.hint.done : (note || T.hint.pick);
    }
    eqEl.hidden = eqEl.childNodes.length === 0;
    hintEl.hidden = hintEl.textContent === '';
  }

  function renderRules(): void {
    rules.dataset.shown = String(rulesShown);
    ruleEls.forEach((el, i) => { el.dataset.hot = String(hot[i]); });
  }

  function render(): void {
    renderBoard();
    renderWork();
    renderRules();
  }
  render();

  // ── the verdicts (always from ctx.math) ──

  function checkSteps(extra: { node: number; value: number | null } | null, finalValue: number | null): ReturnType<typeof ctx.math.check> {
    const answer: MathAnswer = { game: 'ops', steps: extra ? [...steps, extra] : [...steps], final: finalValue };
    return ctx.math.check(spec, answer);
  }

  function hotFor(m: Misconception | undefined): boolean[] {
    if (m === 'ignored-parentheses') return [true, false, false];
    if (m === 'left-to-right') return [false, true, false];
    if (m === 'mul-before-div') return [false, true, true];
    return [false, false, false];
  }

  /** The one miss: everything visual first, then the host. */
  function miss(verdict: ReturnType<typeof ctx.math.check>, text: string, keepPending = false): void {
    done = true;
    if (!keepPending) pending = null;
    const misconception = verdict.verdict === 'wrong' ? verdict.misconception : undefined;
    hot = hotFor(misconception);
    rulesShown = true;
    noteEl.hidden = misconception !== 'mul-before-div';
    note = text;
    root.dataset.result = 'wrong';
    render();
    board.classList.add('is-shaking');
    later(() => board.classList.remove('is-shaking'), 600);
    env.entry(false);
    const expected = verdict.verdict === 'wrong' && verdict.expected ? verdict.expected : opsChain(spec);
    env.finish({
      correct: false, revealed: false, expected,
      ...(misconception && misconception !== 'other' ? { misconception } : {}),
    });
  }

  function missTap(node: number): void {
    wrongNode = node;
    miss(checkSteps({ node, value: null }, null), T.note.wrongTap);
  }

  function win(value: number): void {
    const verdict = checkSteps(null, value);
    if (verdict.verdict !== 'correct') { miss(verdict, T.note.wrongFinal); return; }
    done = true;
    pending = null;
    note = T.hint.done;
    root.dataset.result = 'correct';
    ctx.audio.sfx('high-five');
    // the last block drops into the chute and pops out as a gem
    const block = h('div', { class: 'ops-num is-fused is-final', testid: `ops-fused-${spec.root}`, 'data-value': String(value), 'aria-label': T.fusedAria(value) }, String(value));
    const gem = h('div', { class: 'ops-gem', testid: 'ops-gem', role: 'img', 'aria-label': T.gemAria }, h('i'));
    board.replaceChildren(h('div', { class: 'ops-row ops-payoff', dir: 'ltr' }, block, h('div', { class: 'ops-chute', 'aria-hidden': 'true' }), gem));
    eqEl.replaceChildren();
    eqEl.hidden = true;
    work.dataset.state = 'done';
    hintEl.textContent = T.hint.done;
    hintEl.hidden = false;
    renderRules();
    if (!prefersReducedMotion()) later(() => { void burstFrom(root, gem, { count: 22, palette: PARTICLE_PALETTES.gold, spread: 130 }); }, GEM_MS - 300);
    env.entry(true);
    env.finish({ correct: true, revealed: false });
  }

  // ── input ──

  function tapOp(node: number): void {
    if (done || disposed || final) return;
    if (pending?.node === node) { // tapping the chosen operator again takes it back (free)
      pending = null; typed = ''; ctx.audio.sfx('tap'); render(); return;
    }
    if (resolved.has(node) || !byId.has(node)) return;
    const res = ctx.math.opsStep(spec, [...resolved.keys()], node);
    if (!res.valid) { missTap(node); return; }
    pending = { node, value: res.value };
    typed = '';
    note = '';
    ctx.audio.sfx('tap');
    render();
  }

  function fuse(p: { node: number; value: number }): void {
    steps.push({ node: p.node, value: p.value });
    resolved.set(p.node, p.value);
    pending = null;
    typed = '';
    if (resolved.size === spec.nodes.length) { win(p.value); return; }
    freshNode = p.node;
    ctx.audio.sfx('merge-chunk');
    render();
    later(() => { freshNode = null; }, FUSE_MS);
  }

  function submit(): void {
    if (typed === '') return; // nothing typed: no try is used
    const v = Number.parseInt(typed, 10);
    if (final) {
      const verdict = ctx.math.check(spec, { game: 'ops', steps: [], final: v });
      if (verdict.verdict === 'correct') { win(v); return; }
      if (verdict.verdict === 'nudge') { env.nudge(verdict.reason); return; }
      miss(verdict, T.note.wrongFinal);
      return;
    }
    if (!pending) return;
    if (v === pending.value) { fuse(pending); return; }
    slotEl.classList.add('is-wrong');
    miss(checkSteps({ node: pending.node, value: v }, null), T.note.wrongValue, true);
  }

  function onKey(k: KeypadKey): void {
    if (done || disposed) return;
    if (!final && !pending) return; // pick an operator first
    if (k === 'back') typed = typed.slice(0, -1);
    else if (k === 'ok') { submit(); return; }
    else if (typed.length < MAX_DIGITS) typed += k;
    slotEl.textContent = typed;
    slotEl.dataset.value = typed;
  }

  // ── test bridge ──

  const backTaps = (): MathTap[] => Array.from({ length: typed.length }, () => ({ testid: keypadTestid('back') }));
  const okTap: MathTap = { testid: keypadTestid('ok') };
  /** Keeps what is typed when it is the start of the value, else erases it first. */
  const typeTaps = (want: string): MathTap[] => (want.startsWith(typed)
    ? digitTaps(want.slice(typed.length))
    : [...backTaps(), ...digitTaps(want)]);

  /** The taps that solve the exercise from the current state, always the leftmost ready operator first. */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    if (final) return [...typeTaps(String(spec.answer)), okTap];
    const taps: MathTap[] = [];
    const sim = new Map(resolved);
    if (pending) {
      taps.push(...typeTaps(String(pending.value)), okTap);
      sim.set(pending.node, pending.value);
    }
    for (let guard = 0; sim.size < spec.nodes.length && guard < 20; guard += 1) {
      const next = opsReady(spec, sim)[0];
      if (next === undefined) break;
      const value = byId.get(next)!.value;
      taps.push({ testid: opTestid(next) }, ...digitTaps(String(value)), okTap);
      sim.set(next, value);
    }
    return taps;
  }

  /**
   * One tap that is wrong for the next expected entry. Waiting for an operator: one that is not ready (tagged at
   * once). Waiting for a result: a wrong digit, then ✔ (the next call returns that ✔).
   */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    if (final || pending) {
      const want = String(final ? spec.answer : pending!.value);
      if (typed === '') return { testid: keypadTestid(want === '1' ? '2' : '1') };
      if (Number.parseInt(typed, 10) !== Number.parseInt(want, 10)) return okTap;
      return { testid: keypadTestid(typed.length < MAX_DIGITS ? '0' : 'back') };
    }
    const ready = new Set(opsReady(spec, resolved));
    const bad = spec.nodes.find((n) => !resolved.has(n.id) && !ready.has(n.id));
    return bad ? { testid: opTestid(bad.id) } : null;
  }

  /** Performs a tap through the same handlers a finger reaches. */
  function perform(t: MathTap): void {
    const op = /^ops-op-(\d+)$/.exec(t.testid);
    if (op) { tapOp(Number(op[1])); return; }
    const key = /^mkey-(.+)$/.exec(t.testid);
    if (key) onKey(key[1] as KeypadKey);
  }

  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    if (correct) {
      for (const t of solution()) {
        if (done) break;
        perform(t);
      }
      return;
    }
    for (let guard = 0; !done && guard < 10; guard += 1) {
      const t = wrongTap();
      if (t) { perform(t); continue; }
      // every open operator is ready: choose one, then type a wrong result
      const first = solution()[0];
      if (!first) break;
      perform(first);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    root.remove();
  }

  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
