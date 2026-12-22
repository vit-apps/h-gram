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
 * Math rows are laid out left to right (dir="ltr") inside the RTL UI, digits use the clear font at 40 px.
 */
import { MATH_COLUMN as T } from '../../../i18n/math/column';
import { newVerticalAttempt, verticalAttempt, verticalResult, type VerticalAttemptState } from '../../../core/math-outcome';
import type { ColumnSpec, EntryStep } from '../../../core/types';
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

const colName = (i: number): string => T.colNames[i] ?? T.colFallback(i + 1);
const cellKey = (col: number): string => `r${col}`;

type CellState = 'pending' | 'active' | 'done' | 'wrong' | 'revealed';

export const createColumnGame: MathGameFactory<'column'> = (env, spec) => {
  const n = spec.cols.length;
  const isAdd = spec.op === '+';
  const guided = env.step === 'guided';
  const plain = env.step === 'plain';
  const clock = env.ctx.clock;

  // ── the entries, in the order the child gives them (the optional high zeros are never asked) ──
  const entries: EntryStep[] = env.ctx.math.entries(spec).filter((e) => e.cell.row === 'result');
  const optionalCols = new Set(entries.filter((e) => e.optional).map((e) => (e.cell as { col: number }).col));
  const required = entries.filter((e) => !e.optional);
  const colOf = (e: EntryStep): number => (e.cell as { col: number }).col;

  // ── state ──
  let idx = 0;
  let attempt: VerticalAttemptState = newVerticalAttempt();
  let done = false;
  let disposed = false;
  let lastInputAt = clock.now();
  let idleHelpCol = -1;
  let helpCol = -1;
  let wrongCol = -1;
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

  for (let i = 0; i < n; i += 1) {
    const cell = spec.cols[i]!;
    const slot = place(h('div', {
      class: ['col-slot', guided && cell.regroupIn > 0 && 'col-slot-hint'],
      testid: `carry-${i}`,
      'aria-label': isAdd ? T.carryAria : T.borrowAria,
    }), 1, i);
    slots.push(slot);
    const top = place(h('div', { class: 'col-digit col-top', testid: `col-top-${i}` }, topShown[i] === null ? '' : String(topShown[i])), 2, i);
    tops.push(top);
    const bottom = place(h('div', { class: 'col-digit col-bottom', testid: `col-bottom-${i}` }, cell.bottom === null ? '' : String(cell.bottom)), 3, i);
    bottoms.push(bottom);
    const res = place(h('div', {
      class: 'col-digit col-res col-cell',
      testid: `col-cell-${i}`,
      role: 'img',
      'aria-label': T.cellAria(colName(i), null),
      'data-state': 'pending' satisfies CellState,
      'data-optional': optionalCols.has(i) ? 'true' : undefined,
    }), 5, i);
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
    rootChildren.push(slot, top, bottom, res, help);
  }

  const sign = place(h('div', { class: 'col-sign', 'aria-hidden': 'true' }, isAdd ? '+' : MINUS), 3);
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
    class: ['col-game', `col-${env.step}`, isAdd ? 'col-add' : 'col-sub'],
    testid: 'column-game',
    dir: 'ltr',
    role: 'group',
    'aria-label': isAdd ? T.stackAria.add : T.stackAria.sub,
    style: { '--cols': n },
  }, ...rootChildren, sign, rule, bubble, slipEl, pickaxe);
  env.stage.appendChild(root);
  env.keypad(true);

  // ── view helpers ──
  const setState = (col: number, s: CellState): void => { results[col]!.dataset.state = s; };
  const setDigit = (col: number, digit: number | null): void => {
    results[col]!.textContent = digit === null ? '' : String(digit);
    results[col]!.setAttribute('aria-label', T.cellAria(colName(col), digit));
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
  const activeCol = (): number => (done || idx >= required.length ? -1 : colOf(required[idx]!));
  const burst = (el: Element, count: number): void => {
    void burstFrom(root, el, { count, palette: [...PARTICLE_PALETTES.stone, ...PARTICLE_PALETTES.gold], spread: 90 });
  };

  /** Shows the §7 line for a wrong digit (or clears it when the digit matches no known slip). */
  function showSlip(col: number, d: number | null): void {
    const slip = d === null ? null : columnSlip(spec, col, d);
    const text = slip === 'smaller-from-larger' ? T.slip.smallerFromLarger
      : slip === 'forgot-carry' ? (isAdd ? T.slip.forgotCarryAdd : T.slip.forgotCarrySub) : '';
    slipEl.textContent = text;
    slipEl.hidden = text === '';
  }

  /** Help (🔦): guided always, plain after 1 wrong digit or 15 s idle, solo after 1 wrong digit (§2.4). */
  function refreshHelp(): void {
    const act = activeCol();
    for (let i = 0; i < n; i += 1) {
      const wrongs = attempt.wrongByCell[cellKey(i)] ?? 0;
      const show = i === act && (guided || wrongs >= 1 || idleHelpCol === i);
      helps[i]!.hidden = !show;
    }
  }

  function closeHelp(): void {
    helpCol = -1;
    bubble.textContent = '';
    for (const b of helps) b.setAttribute('aria-pressed', 'false');
  }

  /** Shows the column's block and its sub-sum; never the digit to write. */
  function openHelp(col: number): void {
    if (done || disposed || col !== activeCol()) return;
    const c = spec.cols[col]!;
    const bottom = c.bottom ?? 0;
    let text: string;
    if (isAdd) {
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
    const act = activeCol();
    for (let i = 0; i < n; i += 1) {
      if (results[i]!.dataset.state === 'active') setState(i, 'pending');
    }
    if (act >= 0) setState(act, 'active');
    idleHelpCol = -1;
    lastInputAt = clock.now();
    refreshHelp();
  }

  function clearWrong(): void {
    if (wrongCol < 0) return;
    const col = wrongCol;
    wrongCol = -1;
    setDigit(col, null);
    results[col]!.classList.remove('col-shake');
    if (col === activeCol()) setState(col, 'active');
  }

  /** The block that follows a solved column: a carry dropping on the next one, or a ten borrowed. */
  function regroupAfter(col: number): void {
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

  function complete(correct: boolean, revealed: boolean): void {
    done = true;
    idleHelpCol = -1;
    closeHelp();
    refreshHelp();
    for (let i = 0; i < n; i += 1) if (results[i]!.dataset.state === 'active') setState(i, 'pending');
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
      env.finish({ correct: false, revealed, expected: String(spec.answer) });
    }
  }

  // ── input ──
  function enterDigit(d: number): void {
    if (done || disposed || idx >= required.length) return;
    const target = required[idx]!;
    const col = colOf(target);
    lastInputAt = clock.now();
    clearWrong();
    const ok = d === target.digit;
    attempt = verticalAttempt(attempt, cellKey(col), ok);
    env.entry(ok);
    const res = results[col]!;
    if (ok) {
      setDigit(col, d);
      setState(col, 'done');
      restart(res, 'col-cracked');
      env.ctx.audio.sfx('crack-step');
      burst(res, 6);
      closeHelp();
      showSlip(col, null);
      idx += 1;
      regroupAfter(col);
      if (idx >= required.length) {
        // §0.1 is decided by the shared reducer (as in tower.ts): finished with ≤ 1 wrong digit is correct
        const r = verticalResult(attempt);
        complete(r.correct, r.revealed);
      }
      else activate();
      return;
    }
    // a wrong digit: the slot shakes and keeps the digit until the next key
    setDigit(col, d);
    setState(col, 'wrong');
    showSlip(col, d);
    restart(res, 'col-shake', SHAKE_MS);
    wrongCol = col;
    if (attempt.verdict === 'miss' || attempt.revealedCell !== undefined) {
      setDigit(col, target.digit);
      setState(col, 'revealed');
      wrongCol = -1;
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
        const act = activeCol();
        if (act >= 0) restart(results[act]!, 'col-pulse', 400);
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
