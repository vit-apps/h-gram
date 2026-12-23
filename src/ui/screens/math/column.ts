/**
 * מכרה העמודות: vertical addition and subtraction as a math game plug-in (screens-dev U1; gameplay §7.1).
 *
 * The exercise is a stack of number-stone blocks; the result row is a row of ore slots. The child
 * types the result from the ones column on the host's digit keypad. Every digit is judged on entry:
 * a right one cracks its slot open at once (and a carry block drops onto the next column, or a ten
 * is borrowed from the neighbour), a wrong one shakes the slot. §0.1 is the shared reducer in
 * core/math-outcome.ts: the 2nd wrong digit in one slot reveals it and is a miss, so is the 3rd
 * wrong digit overall, and finishing with 2 wrong digits is not correct either (verticalResult,
 * the same verdict as the tower game). A heart is never taken here; the game only reports through `env`.
 *
 * Phase 2 (U-COL):
 * - Missing digits (add.8, sub.8, ColumnSpec.blanks): the result row is already filled in; the blanks are stones in the
 *   operand rows and the child enters exactly those, in the order ctx.math.entries gives (ones first). The same judging,
 *   shake, reveal and §0.1 rule apply to a blank as to a result slot. Carry blocks: guided shows the regrouping of the whole
 *   stack from the start; plain and solo show none (the child works the carry out; the help shows the column equation).
 * - The plain sign (ColumnSpec.plainSign, solo from add.5/sub.5): the sign has no colour code, because rounds mix + and −.
 * - On a miss (or a finish with 2 wrong digits) the child's wrong digits go through ctx.math.check and its misconception is
 *   passed to env.finish; the host shows the one-line feedback. This file never judges a whole answer itself.
 *
 * Testids: column-game; col-top-i / col-bottom-i (operand digit or blank stone, data-blank, data-state); col-cell-i (result
 * slot, data-state 'given' when pre-filled); carry-i; col-help-i; col-help-text; col-slip; col-sign; col-pickaxe.
 * Keypad keys are the host's (mkey-0..9, mkey-back, mkey-ok).
 *
 * Math rows are laid out left to right (dir="ltr") inside the RTL UI, digits use the clear font at 40 px.
 */
import { MATH_COLUMN as T } from '../../../i18n/math/column';
import { newVerticalAttempt, verticalAttempt, verticalResult, type VerticalAttemptState } from '../../../core/math-outcome';
import type { ColumnSpec, EntryStep, Misconception } from '../../../core/types';
import { h } from '../../dom';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { keypadTestid, type KeypadKey, type MathGameFactory, type MathGameUi, type MathTap } from './game-api';
import './column.css';

/** Plain only: the help appears on the active column after this long without input (gameplay §2.4). */
export const IDLE_HELP_MS = 15000;
/** How long the shake class stays on a slot. */
const SHAKE_MS = 500;
/** Clean exercises in a row that light the golden pickaxe (gameplay §7.1). */
export const COMBO_AT = 3;
/** 4 or more digits end with a screen shake. */
const BOOM_FROM_COLS = 4;

/** Clean (no wrong digit) exercises in a row in this session. Cosmetic only; never saved. */
let cleanStreak = 0;
export function resetColumnCombo(): void {
  cleanStreak = 0;
}

const MINUS = '−';

/** The slips a single wrong digit can show in this stack (math-ladders §7). */
export type ColumnSlip = 'forgot-carry' | 'smaller-from-larger';

/**
 * Which known slip a wrong digit in column `col` looks like, or null (the same rules as the checker's
 * misconceptions in math/column.ts, for one digit):
 * - addition, a column with a carry in: the digit without the carry (result − regroupIn) is forgot-carry;
 * - subtraction, a borrowing column: |top − bottom| is smaller-from-larger;
 * - subtraction, a column that lent a ten: one too big (not reduced) is forgot-carry.
 */
export function columnSlip(spec: ColumnSpec, col: number, digit: number): ColumnSlip | null {
  const c = spec.cols[col];
  if (!c || !Number.isInteger(digit) || digit < 0 || digit > 9 || digit === c.result) return null;
  if (spec.op === '+') return c.regroupIn > 0 && digit === (c.result - c.regroupIn + 10) % 10 ? 'forgot-carry' : null;
  if (c.regroupIn === 1 && digit === Math.abs(c.top - (c.bottom ?? 0))) return 'smaller-from-larger';
  const lent = col > 0 && spec.cols[col - 1]!.regroupIn === 1;
  return lent && digit === (c.result + 1) % 10 ? 'forgot-carry' : null;
}

/**
 * Missing digit: the slip a wrong digit in this blank looks like, or null. A blank in a column that takes a carry (in
 * subtraction: whose right neighbour borrowed from it) is wrong by one when the carry is left out: addition and a bottom
 * blank in subtraction write one too many, a top blank in subtraction one too few (the same rule as the checker's
 * forgot-carry for blanks).
 */
export function blankSlip(spec: ColumnSpec, row: 'top' | 'bottom', col: number, digit: number): 'forgot-carry' | null {
  const c = spec.cols[col];
  const b = spec.blanks?.find((x) => x.row === row && x.col === col);
  if (!c || !b || !Number.isInteger(digit) || digit < 0 || digit > 9 || digit === b.digit) return null;
  const carryIn = spec.op === '+' ? c.regroupIn : (col > 0 ? spec.cols[col - 1]!.regroupIn : 0);
  if (carryIn !== 1) return null;
  const step = spec.op === '-' && row === 'top' ? -1 : 1;
  return digit === (b.digit + step + 10) % 10 ? 'forgot-carry' : null;
}

const colName = (i: number): string => T.colNames[i] ?? T.colFallback(i + 1);
type Row = 'top' | 'bottom' | 'result';
/** The cell a reducer key stands for: the result slot of a column keeps the phase-1 key 'r<col>'. */
const keyOf = (row: Row, col: number): string => (row === 'result' ? `r${col}` : `${row}${col}`);
const rowOfEntry = (e: EntryStep): Row => (e.cell.row === 'top' || e.cell.row === 'bottom' ? e.cell.row : 'result');

/** 'given': a pre-filled result digit (missing-digit exercises). */
type CellState = 'pending' | 'active' | 'done' | 'wrong' | 'revealed' | 'given';

export const createColumnGame: MathGameFactory<'column'> = (env, spec) => {
  const n = spec.cols.length;
  const isAdd = spec.op === '+';
  const guided = env.step === 'guided';
  const plain = env.step === 'plain';
  const clock = env.ctx.clock;

  // ── the entries, in the order the child gives them (the optional high zeros are never asked) ──
  // Missing digits: the entries are the blank operand cells (top / bottom), the result row is given.
  const blankMode = (spec.blanks?.length ?? 0) > 0;
  const plainSign = spec.plainSign === true;
  const entries: EntryStep[] = env.ctx.math.entries(spec);
  const optionalCols = new Set(entries.filter((e) => e.optional).map((e) => (e.cell as { col: number }).col));
  const required = entries.filter((e) => !e.optional);
  const colOf = (e: EntryStep): number => (e.cell as { col: number }).col;
  const keyOfEntry = (e: EntryStep): string => keyOf(rowOfEntry(e), colOf(e));
  /** The reducer key of the cell the child enters in each column (one per column, blanks included). */
  const keyOfCol = new Map<number, string>(required.map((e) => [colOf(e), keyOfEntry(e)]));
  const blankKeys = new Set<string>(blankMode ? required.map(keyOfEntry) : []);
  const firstOptional = spec.cols.length - spec.leadingOptional;

  // ── state ──
  let idx = 0;
  let attempt: VerticalAttemptState = newVerticalAttempt();
  let done = false;
  let disposed = false;
  let lastInputAt = clock.now();
  let idleHelpCol = -1;
  let helpCol = -1;
  let wrongCell: EntryStep | null = null;
  /** The cells entered right, and the last wrong digit the child gave in a cell: what ctx.math.check sees on a miss. */
  const doneKeys = new Set<string>();
  const mistakes = new Map<string, number>();
  /** The digit each top cell shows now (a lent ten crumbles it), null where the operand has no digit. */
  const topShown: (number | null)[] = spec.cols.map((c, i) => (i < String(spec.operands[0]).length ? c.top : null));
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, fn: () => void): void => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
  };

  // ── DOM ──
  const place = (el: HTMLElement, row: number, col?: number): HTMLElement => {
    el.style.setProperty('grid-row', String(row));
    if (col !== undefined) el.style.setProperty('grid-column', String(n - col + 1)); // high columns on the left
    el.style.setProperty('--i', String(col ?? 0));
    return el;
  };
  const slots: HTMLElement[] = [];
  const tops: HTMLElement[] = [];
  const bottoms: HTMLElement[] = [];
  const results: HTMLElement[] = [];
  const helps: HTMLButtonElement[] = [];
  const rootChildren: HTMLElement[] = [];

  const operandCell = (row: 'top' | 'bottom', i: number): HTMLElement => {
    const cell = spec.cols[i]!;
    const key = keyOf(row, i);
    const digit = row === 'top' ? topShown[i] : cell.bottom;
    if (blankKeys.has(key)) {
      return place(h('div', {
        class: ['col-digit', `col-${row}`, 'col-blank'],
        testid: `col-${row}-${i}`,
        role: 'img',
        'aria-label': T.blankAria(row, colName(i), null),
        'data-blank': 'true',
        'data-state': 'pending' satisfies CellState,
      }), row === 'top' ? 2 : 3, i);
    }
    return place(h('div', { class: ['col-digit', `col-${row}`], testid: `col-${row}-${i}` }, digit === null ? '' : String(digit)), row === 'top' ? 2 : 3, i);
  };

  for (let i = 0; i < n; i += 1) {
    const cell = spec.cols[i]!;
    const slot = place(h('div', {
      class: ['col-slot', guided && cell.regroupIn > 0 && 'col-slot-hint'],
      testid: `carry-${i}`,
      'aria-label': isAdd ? T.carryAria : T.borrowAria,
    }), 1, i);
    slots.push(slot);
    // missing-digit mode: the blank stones sit in the operand rows
    if (blankMode) topShown[i] = blankKeys.has(keyOf('top', i)) ? null : topShown[i] ?? null;
    tops.push(operandCell('top', i));
    bottoms.push(operandCell('bottom', i));
    const given = blankMode && i < firstOptional ? cell.result : null;
    const res = place(h('div', {
      class: 'col-digit col-res col-cell',
      testid: `col-cell-${i}`,
      role: 'img',
      'aria-label': T.cellAria(colName(i), given),
      'data-state': (blankMode ? 'given' : 'pending') satisfies CellState,
      'data-optional': !blankMode && optionalCols.has(i) ? 'true' : undefined,
    }, given === null ? '' : String(given)), 5, i);
    results.push(res);
    const help = place(h('button', {
      type: 'button',
      class: 'col-help',
      testid: `col-help-${i}`,
      'aria-label': T.helpAria(colName(i)),
      'aria-pressed': 'false',
      hidden: true,
    }, '🔦'), 6, i) as HTMLButtonElement;
    help.addEventListener('click', () => openHelp(i));
    helps.push(help);
    rootChildren.push(slot, tops[i]!, bottoms[i]!, res, help);
  }

  // the colour code of the sign (guided, plain) is the operation class on the root; the plain sign has none
  const sign = place(h('div', {
    class: 'col-sign',
    testid: 'col-sign',
    'aria-hidden': 'true',
    'data-op': plainSign ? undefined : isAdd ? 'add' : 'sub',
    'data-plain': plainSign ? 'true' : undefined,
  }, isAdd ? '+' : MINUS), 3);
  sign.style.setProperty('grid-column', '1');
  const rule = place(h('div', { class: 'col-rule', 'aria-hidden': 'true' }), 4);
  const bubble = place(h('div', { class: 'col-help-text', testid: 'col-help-text', 'aria-live': 'polite' }), 7);
  /** The §7 line after a wrong digit that looks like a known slip (RTL Hebrew, under the stack). */
  const slipEl = place(h('div', { class: 'col-slip', testid: 'col-slip', dir: 'rtl', 'aria-live': 'polite', hidden: true }), 8);
  const pickaxe = h('div', {
    class: 'col-pick', testid: 'col-pickaxe', role: 'img', 'aria-label': T.comboAria,
    'data-combo': cleanStreak >= COMBO_AT ? 'gold' : 'off',
  }, '⛏');

  const root = h('div', {
    class: ['col-game', `col-${env.step}`, blankMode && 'col-blanks', plainSign ? 'col-plainsign' : isAdd ? 'col-add' : 'col-sub'],
    testid: 'column-game',
    dir: 'ltr',
    role: 'group',
    'aria-label': isAdd ? T.stackAria.add : T.stackAria.sub,
    style: { '--cols': n },
  }, ...rootChildren, sign, rule, bubble, slipEl, pickaxe);
  env.stage.appendChild(root);
  env.keypad(true);

  // ── view helpers ──
  const cellEl = (row: Row, col: number): HTMLElement => (row === 'top' ? tops : row === 'bottom' ? bottoms : results)[col]!;
  const entryEl = (e: EntryStep): HTMLElement => cellEl(rowOfEntry(e), colOf(e));
  const setState = (e: EntryStep, s: CellState): void => { entryEl(e).dataset.state = s; };
  const setDigit = (e: EntryStep, digit: number | null): void => {
    const row = rowOfEntry(e);
    const el = entryEl(e);
    el.textContent = digit === null ? '' : String(digit);
    el.setAttribute('aria-label', row === 'result' ? T.cellAria(colName(colOf(e)), digit) : T.blankAria(row, colName(colOf(e)), digit));
  };
  const restart = (el: HTMLElement, cls: string, ms?: number): void => {
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
    if (ms) later(ms, () => el.classList.remove(cls));
  };
  const chip = (slot: HTMLElement, text: string): void => {
    slot.textContent = '';
    slot.appendChild(h('div', { class: 'col-chip', 'aria-hidden': 'true' }, text));
  };
  const activeEntry = (): EntryStep | null => (done || idx >= required.length ? null : required[idx]!);
  const activeCol = (): number => { const e = activeEntry(); return e ? colOf(e) : -1; };
  const burst = (el: Element, count: number): void => {
    void burstFrom(root, el, { count, palette: [...PARTICLE_PALETTES.stone, ...PARTICLE_PALETTES.gold], spread: 90 });
  };

  // missing digits, guided: the regrouping of the whole stack is on the board from the start (the step's help)
  if (blankMode && guided) {
    spec.cols.forEach((c, i) => { if (c.regroupIn > 0) chip(slots[i]!, isAdd ? '1' : '10'); });
  }

  /** Shows the §7 line for a wrong digit (or clears it when the digit matches no known slip). */
  function showSlip(e: EntryStep, d: number | null): void {
    const col = colOf(e);
    const row = rowOfEntry(e);
    let text = '';
    if (d !== null && row !== 'result') {
      if (blankSlip(spec, row, col, d) === 'forgot-carry') text = isAdd ? T.slip.forgotCarryAdd : T.slip.forgotCarrySubBlank;
    } else if (d !== null) {
      const slip = columnSlip(spec, col, d);
      text = slip === 'smaller-from-larger' ? T.slip.smallerFromLarger
        : slip === 'forgot-carry' ? (isAdd ? T.slip.forgotCarryAdd : T.slip.forgotCarrySub) : '';
    }
    slipEl.textContent = text;
    slipEl.hidden = text === '';
  }

  /** Help (🔦): guided always, plain after 1 wrong digit or 15 s idle, solo after 1 wrong digit (§2.4). */
  function refreshHelp(): void {
    const act = activeCol();
    for (let i = 0; i < n; i += 1) {
      const wrongs = attempt.wrongByCell[keyOfCol.get(i) ?? ''] ?? 0;
      const show = i === act && (guided || wrongs >= 1 || idleHelpCol === i);
      helps[i]!.hidden = !show;
    }
  }

  function closeHelp(): void {
    helpCol = -1;
    bubble.textContent = '';
    for (const b of helps) b.setAttribute('aria-pressed', 'false');
  }

  /**
   * The column equation of a blank with a ? for the missing digit (digits and signs only; never the digit).
   * Addition: the column sum, carry in included, equals the result digit plus ten when the column carries out.
   * Subtraction: a top blank is the digit that, less a ten lent and plus a ten borrowed, minus the bottom, gives the
   * result; a bottom blank sits in `top after regrouping − ? = result`.
   */
  function blankHelpText(col: number): string {
    const c = spec.cols[col]!;
    const blank = spec.blanks!.find((b) => b.col === col)!;
    if (isAdd) {
      const sum = c.result + 10 * (spec.cols[col + 1]?.regroupIn ?? 0);
      const terms = blank.row === 'top' ? ['?', String(c.bottom ?? 0)] : [String(c.top), '?'];
      if (c.regroupIn > 0) terms.push('1');
      return `${terms.join(' + ')} = ${sum}`;
    }
    if (blank.row === 'bottom') return `${c.topAfter ?? c.top} ${MINUS} ? = ${c.result}`;
    const lent = col > 0 ? spec.cols[col - 1]!.regroupIn : 0;
    return `? ${lent ? `${MINUS} 1 ` : ''}${c.regroupIn > 0 ? '+ 10 ' : ''}${MINUS} ${c.bottom ?? 0} = ${c.result}`;
  }

  /** Shows the column's block and its sub-sum; never the digit to write. */
  function openHelp(col: number): void {
    if (done || disposed || col !== activeCol()) return;
    const c = spec.cols[col]!;
    const bottom = c.bottom ?? 0;
    let text: string;
    if (blankMode) {
      text = blankHelpText(col);
    } else if (isAdd) {
      const sum = c.top + bottom + c.regroupIn;
      const lhs = c.regroupIn > 0 ? `${c.top} + ${bottom} + ${c.regroupIn}` : `${c.top} + ${bottom}`;
      // a two-digit sum is shown whole (the child still has to split it); a one-digit sum is the digit itself
      text = sum >= 10 ? `${lhs} = ${sum}` : `${lhs} = ?`;
    } else {
      const shown = topShown[col] ?? 0;
      const from = c.topAfter ?? shown + (c.regroupIn > 0 ? 10 : 0);
      text = `${from} ${MINUS} ${bottom} = ?`;
      if (c.regroupIn > 0) chip(slots[col]!, '10');
    }
    helpCol = col;
    bubble.textContent = text;
    bubble.setAttribute('aria-label', T.bubbleAria(colName(col)));
    helps[col]!.setAttribute('aria-pressed', 'true');
    restart(bubble, 'col-pop');
    env.ctx.audio.sfx('tap');
    env.helpOpened();
  }

  function activate(): void {
    const act = activeEntry();
    for (const el of [...results, ...tops, ...bottoms]) {
      if (el.dataset.state === 'active') el.dataset.state = 'pending';
    }
    if (act) setState(act, 'active');
    idleHelpCol = -1;
    lastInputAt = clock.now();
    refreshHelp();
  }

  function clearWrong(): void {
    if (!wrongCell) return;
    const e = wrongCell;
    wrongCell = null;
    setDigit(e, null);
    entryEl(e).classList.remove('col-shake');
    if (e === activeEntry()) setState(e, 'active');
  }

  /** The block that follows a solved column: a carry dropping on the next one, or a ten borrowed. */
  function regroupAfter(col: number): void {
    if (blankMode) return; // the stack's regrouping is shown at the start (guided) or worked out by the child
    if (isAdd) {
      const next = spec.cols[col + 1];
      if (next && next.regroupIn > 0) {
        chip(slots[col + 1]!, '1');
        env.ctx.audio.sfx('carry-tok');
      }
      return;
    }
    if (spec.cols[col]!.regroupIn > 0) {
      chip(slots[col]!, '10');
      const nb = col + 1;
      if (nb < n) {
        const was = topShown[nb];
        if (was !== null && was !== undefined) {
          const now = was > 0 ? was - 1 : 9; // a 0 that lends has itself borrowed a ten: 10 − 1
          topShown[nb] = now;
          tops[nb]!.textContent = String(now);
          restart(tops[nb]!, 'lent');
        }
      }
      env.ctx.audio.sfx('carry-tok');
    }
  }

  /** The whole equation, left to right, with the minus sign the board shows (the answer of a missing-digit exercise). */
  const equationText = (): string => `${spec.operands[0]} ${isAdd ? '+' : MINUS} ${spec.operands[1]} = ${spec.answer}`;

  /**
   * What the child wrote, as ctx.math.check reads it: the result row ones first, or (missing digits) the blank digits in
   * the blanks' order. A cell holds its last wrong digit when the child ever gave one there, else its right digit once
   * entered, else nothing. Returns the misconception the checker reports, or undefined (no check in the host, a throw,
   * or nothing to name).
   */
  function misconceptionOfAttempt(): Misconception | undefined {
    try {
      const mine = (e: EntryStep): number | null => mistakes.get(keyOfEntry(e)) ?? (doneKeys.has(keyOfEntry(e)) ? e.digit : null);
      const digits: (number | null)[] = blankMode ? required.map(mine) : spec.cols.map(() => null);
      if (!blankMode) for (const e of entries) digits[colOf(e)] = mine(e);
      const check = env.ctx.math.check;
      if (typeof check !== 'function') return undefined;
      const v = check.call(env.ctx.math, spec, { game: 'column', digits });
      return v.verdict === 'wrong' ? v.misconception : undefined;
    } catch {
      return undefined;
    }
  }

  function complete(correct: boolean, revealed: boolean): void {
    done = true;
    idleHelpCol = -1;
    closeHelp();
    refreshHelp();
    for (const el of [...results, ...tops, ...bottoms]) if (el.dataset.state === 'active') el.dataset.state = 'pending';
    if (correct) {
      if (attempt.wrongTotal === 0) cleanStreak += 1; else cleanStreak = 0;
      if (cleanStreak >= COMBO_AT) pickaxe.dataset.combo = 'gold';
      root.classList.add('col-collapse');
      if (n >= BOOM_FROM_COLS) root.classList.add('col-boom');
      env.ctx.audio.sfx('break');
      burst(root, 16);
      env.finish({ correct: true, revealed: false });
    } else {
      cleanStreak = 0;
      const misconception = misconceptionOfAttempt();
      env.finish({
        correct: false, revealed, expected: blankMode ? equationText() : String(spec.answer),
        ...(misconception ? { misconception } : {}),
      });
    }
  }

  // ── input ──
  function enterDigit(d: number): void {
    if (done || disposed || idx >= required.length) return;
    const target = required[idx]!;
    const key = keyOfEntry(target);
    lastInputAt = clock.now();
    clearWrong();
    const ok = d === target.digit;
    attempt = verticalAttempt(attempt, key, ok);
    env.entry(ok);
    const res = entryEl(target);
    if (ok) {
      setDigit(target, d);
      setState(target, 'done');
      doneKeys.add(key);
      restart(res, 'col-cracked');
      env.ctx.audio.sfx('crack-step');
      burst(res, 6);
      closeHelp();
      showSlip(target, null);
      idx += 1;
      regroupAfter(colOf(target));
      if (idx >= required.length) {
        // §0.1 is decided by the shared reducer (as in tower.ts): finished with ≤ 1 wrong digit is correct
        const r = verticalResult(attempt);
        complete(r.correct, r.revealed);
      }
      else activate();
      return;
    }
    // a wrong digit: the slot shakes and keeps the digit until the next key
    mistakes.set(key, d);
    setDigit(target, d);
    setState(target, 'wrong');
    showSlip(target, d);
    restart(res, 'col-shake', SHAKE_MS);
    wrongCell = target;
    if (attempt.verdict === 'miss' || attempt.revealedCell !== undefined) {
      setDigit(target, target.digit);
      setState(target, 'revealed');
      wrongCell = null;
      complete(false, attempt.revealedCell !== undefined);
      return;
    }
    refreshHelp();
  }

  const unsubscribe = clock.onTick((now) => {
    if (done || disposed || !plain) return;
    const act = activeCol();
    if (act >= 0 && idleHelpCol !== act && now - lastInputAt >= IDLE_HELP_MS) {
      idleHelpCol = act;
      refreshHelp();
    }
  });

  activate();

  const ui: MathGameUi = {
    onKey(k: KeypadKey): void {
      if (done || disposed) return;
      if (k === 'back') {
        lastInputAt = clock.now();
        clearWrong();
        return;
      }
      if (k === 'ok') {
        // nothing to confirm (every digit is judged when typed): a small nudge towards the active slot
        const act = activeEntry();
        if (act) restart(entryEl(act), 'col-pulse', 400);
        return;
      }
      enterDigit(Number(k));
    },
    autoAnswer(correct: boolean): void {
      if (done || disposed) return;
      if (correct) {
        while (!done && idx < required.length) enterDigit(required[idx]!.digit);
        return;
      }
      for (let guard = 0; guard < 4 && !done && idx < required.length; guard += 1) enterDigit((required[idx]!.digit + 1) % 10);
    },
    solution(): MathTap[] {
      if (done || disposed) return [];
      return required.slice(idx).map((e) => ({ testid: keypadTestid(String(e.digit) as KeypadKey) }));
    },
    wrongTap(): MathTap | null {
      if (done || disposed || idx >= required.length) return null;
      return { testid: keypadTestid(String((required[idx]!.digit + 1) % 10) as KeypadKey) };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      root.remove();
    },
  };
  return ui;
};
