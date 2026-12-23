/**
 * לוח הכפל: the table math game (phase 2, plan 2026-12-23 §B; task U-TABLE).
 *
 * Two forms (spec.form), both with blanks that glow one at a time:
 *   row     the row of the table as skip counting: `7, 14, □, 28, 35, □, 49, 56, □, 70`, two lines of five cells.
 *   window  a 3 × 3 window of the table with its row and column headers and 4 blanks (the final crafting challenge).
 * Two ways to answer (the same board):
 *   typed   the host's digit keypad (mkey-0..9, mkey-back, mkey-ok) fills the glowing blank, ✔ commits it
 *   guided  spec.options: 3 big tiles for the glowing blank (testids table-opt-<k>, k = index in options[blank])
 * Testids: mx-table (root), table-grid, table-ask (the "7×3=?" line), table-cell-<r>-<c> (a given cell),
 * table-blank-<i> (the i-th blank of the spec, a button: tapping a waiting blank makes it the glowing one),
 * table-head-row-<r> / table-head-col-<c> (window headers), table-opt-<k> (tiles).
 *
 * One try per blank: a wrong entry shows the right number in that blank and moves on, so partResults has one
 * boolean per blank (the core decides the pass: 2 of 3 for a row, 3 of 4 for the window). The blanks are filled in
 * reading order (the order only changes which blank glows; results are indexed by the spec's blank order).
 * Untimed crafting, so there is no fuse in this game's rules and no numeric countdown anywhere.
 *
 * The right/wrong verdict always comes from ctx.math.check: a blank is judged by checking the whole answer with that
 * one value and the right answers elsewhere, and the final check of the whole answer gives the misconception line.
 * Never a focusable input; the boards are dir="ltr" inside the RTL UI.
 */
import type { TableSpec } from '../../../core/types';
import { MATH_TABLE as T } from '../../../i18n/math/table';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, prefersReducedMotion } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameEnv, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './table.css';

// ───────────────────────── host texts ─────────────────────────

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const tableMeta: MathGameMeta<'table'> = {
  prompt: (spec: TableSpec) => (spec.form === 'row' ? T.promptRow : T.promptWindow),
  expected: (spec: TableSpec) => spec.blanks.map(([r, c], i) => `${r} × ${c} = ${spec.answers[i]}`).join('   '),
  scene: null,
};

// ───────────────────────── layout ─────────────────────────

/** Pixel sizes mirrored in table.css (--mxt-*); the unit test compares them with the css. */
export const TABLE_METRICS = {
  /** The "7×3=?" line over the board. */
  focusH: 36,
  focusGap: 6,
  /** A row-board cell (two lines of five) and a window cell (4 × 4 with the headers). */
  rowCellH: 56,
  winCellH: 46,
  gap: 4,
  /** The guided tiles under the board. */
  tileH: 52,
  tileGap: 8,
  /** Digit size in px (the rule: exercise digits are at least 40 px). */
  digitPx: 40,
  /** Width of one digit in the clear font, in em (a digit is at most about 0.56 em wide). */
  glyphEm: 0.56,
  /** Inline padding of the game and the weight of the 5th column of the row board (it holds the 100). */
  padInline: 4,
  wideFr: 1.3,
  /** The border of a cell on each side. */
  border: 2,
} as const;
/** What the board may take on a 360×640 phone next to the host's header and keypad (tower: 310). */
export const TABLE_LAYOUT_BUDGET_PX = 310;

/** Height of the game in px: the focus line, the board, and the tiles when the step is guided. */
export function tableLayoutHeight(spec: Pick<TableSpec, 'form' | 'rows'>, guided: boolean): number {
  const m = TABLE_METRICS;
  const board = spec.form === 'row'
    ? 2 * m.rowCellH + m.gap
    : (spec.rows.length + 1) * m.winCellH + spec.rows.length * m.gap;
  return m.focusH + m.focusGap + board + (guided ? m.tileGap + m.tileH : 0);
}

/**
 * The inner width in px of an ordinary cell and of the wide one (5th column of the row board; in the window all
 * cells are the same) on a stage `stageW` px wide.
 */
export function tableInnerWidths(form: TableSpec['form'], stageW: number): { cell: number; wide: number } {
  const m = TABLE_METRICS;
  const avail = stageW - 2 * m.padInline;
  if (form === 'row') {
    const unit = (avail - 4 * m.gap) / (4 + m.wideFr);
    return { cell: unit - 2 * m.border, wide: unit * m.wideFr - 2 * m.border };
  }
  const w = (avail - 3 * m.gap) / 4 - 2 * m.border;
  return { cell: w, wide: w };
}

// ───────────────────────── the game ─────────────────────────

type BlankState = 'pending' | 'right' | 'miss';

export const createTableGame: MathGameFactory<'table'> = (env: MathGameEnv, spec: TableSpec): MathGameUi => {
  const { ctx } = env;
  const n = spec.blanks.length;
  const form = spec.form;
  const tiles = !!spec.options && spec.options.length > 0;
  const optionsOf = (i: number): number[] => spec.options?.[i] ?? [spec.answers[i]!];
  /** A number is at most as long as the right answer (at least 2 digits): a 3-digit entry never overflows a cell. */
  const maxDigits = (i: number): number => Math.max(2, String(spec.answers[i]).length);

  // blank index → its cell; the reading order decides which blank glows next
  const at = new Map<string, number>();
  spec.blanks.forEach(([r, c], i) => at.set(`${r}-${c}`, i));
  const order = spec.blanks
    .map((_, i) => i)
    .sort((a, b) => {
      const [ra, ca] = spec.blanks[a]!;
      const [rb, cb] = spec.blanks[b]!;
      return (spec.rows.indexOf(ra) - spec.rows.indexOf(rb)) || (spec.cols.indexOf(ca) - spec.cols.indexOf(cb));
    });

  const status: BlankState[] = spec.blanks.map(() => 'pending');
  const values: (number | null)[] = spec.blanks.map(() => null);
  let active = order[0] ?? 0;
  let typed = '';
  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  /** A timer the game owns: dispose() cancels all of them, so nothing touches a removed DOM later. */
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };
  const flash = (el: Element, cls: string, ms: number): void => {
    el.classList.remove(cls);
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    later(() => el.classList.remove(cls), ms);
  };

  // ── DOM ──

  const askEl = h('div', { class: 'mxt-ask', testid: 'table-ask', dir: 'ltr', role: 'status', 'aria-live': 'polite' });
  const gridEl = h('div', {
    class: 'mxt-grid',
    testid: 'table-grid',
    dir: 'ltr',
    role: 'group',
    'aria-label': form === 'row' ? T.rowAria(spec.rows[0]!) : T.windowAria,
  });

  const blankEls: HTMLButtonElement[] = [];
  const headRows = new Map<number, HTMLElement>();
  const headCols = new Map<number, HTMLElement>();

  const wide = (c: number): boolean => form === 'row' && c % 5 === 0;
  const blankEl = (i: number, r: number, c: number): HTMLButtonElement => {
    const el = h('button', {
      type: 'button',
      class: 'mxt-cell mxt-blank',
      tabindex: '-1',
      testid: `table-blank-${i}`,
      'data-col': c,
      'data-r': r,
      'data-c': c,
      'data-wide': wide(c) ? '1' : undefined,
      onclick: () => selectBlank(i),
    });
    blankEls[i] = el;
    return el;
  };
  const givenEl = (r: number, c: number): HTMLElement => h('div', {
    class: 'mxt-cell mxt-given',
    testid: `table-cell-${r}-${c}`,
    'data-col': c,
    'data-wide': wide(c) ? '1' : undefined,
    role: 'img',
    'aria-label': T.cellLabel(r, c, r * c),
  }, String(r * c));

  if (form === 'row') {
    const r = spec.rows[0]!;
    for (const c of spec.cols) {
      const i = at.get(`${r}-${c}`);
      gridEl.appendChild(i === undefined ? givenEl(r, c) : blankEl(i, r, c));
    }
  } else {
    gridEl.appendChild(h('div', { class: 'mxt-head mxt-corner', 'aria-label': T.corner, role: 'img' }, '×'));
    for (const c of spec.cols) {
      const el = h('div', { class: 'mxt-head', testid: `table-head-col-${c}`, 'aria-label': T.colHeader(c), role: 'img' }, String(c));
      headCols.set(c, el);
      gridEl.appendChild(el);
    }
    for (const r of spec.rows) {
      const head = h('div', { class: 'mxt-head', testid: `table-head-row-${r}`, 'aria-label': T.rowHeader(r), role: 'img' }, String(r));
      headRows.set(r, head);
      gridEl.appendChild(head);
      for (const c of spec.cols) {
        const i = at.get(`${r}-${c}`);
        gridEl.appendChild(i === undefined ? givenEl(r, c) : blankEl(i, r, c));
      }
    }
  }

  const tileEls: HTMLButtonElement[] = [];
  const tilesEl = tiles ? h('div', { class: 'mxt-tiles', dir: 'ltr' }) : null;
  if (tilesEl) {
    for (let k = 0; k < 3; k += 1) {
      const el = h('button', {
        type: 'button',
        class: 'mxt-tile',
        tabindex: '-1',
        testid: `table-opt-${k}`,
        onclick: () => pickTile(k),
      });
      tileEls.push(el);
      tilesEl.appendChild(el);
    }
  }

  const root = h('div', {
    class: 'mxt-game',
    testid: 'mx-table',
    dir: 'ltr',
    'data-form': form,
    'data-mode': tiles ? 'tiles' : 'keypad',
    'data-item': spec.itemId,
  }, askEl, gridEl, tilesEl);
  env.stage.appendChild(root);
  env.keypad(!tiles);

  // ── view updates (synchronous: a right input reacts within the same frame) ──

  function renderBlank(i: number): void {
    const el = blankEls[i];
    if (!el) return;
    const [r, c] = spec.blanks[i]!;
    const st = status[i]!;
    const isActive = !done && i === active && st === 'pending';
    el.dataset.state = st === 'pending' ? (isActive ? 'active' : 'pending') : st;
    el.classList.toggle('is-reveal', st === 'miss');
    el.classList.toggle('is-lit', st === 'right');
    el.textContent = st === 'pending' ? (isActive ? typed : '') : String(spec.answers[i]);
    el.setAttribute('aria-label', st === 'right'
      ? T.rightLabel(r, c, spec.answers[i]!)
      : st === 'miss' ? T.missLabel(r, c, spec.answers[i]!) : isActive ? T.activeLabel(r, c) : T.blankLabel(r, c));
  }

  function renderAsk(): void {
    if (done) { askEl.textContent = ''; askEl.removeAttribute('aria-label'); return; }
    const [r, c] = spec.blanks[active]!;
    askEl.textContent = `${r}×${c}=?`;
    askEl.setAttribute('aria-label', T.ask(r, c));
  }

  function renderHeaders(): void {
    const [r, c] = done ? [-1, -1] : spec.blanks[active]!;
    for (const [k, el] of headRows) el.classList.toggle('is-hot', k === r);
    for (const [k, el] of headCols) el.classList.toggle('is-hot', k === c);
  }

  function renderTiles(): void {
    if (!tilesEl) return;
    const opts = optionsOf(active);
    tileEls.forEach((el, k) => {
      el.textContent = String(opts[k] ?? '');
      el.setAttribute('aria-label', T.option(opts[k] ?? ''));
      el.classList.remove('is-correct', 'is-wrong', 'is-answer');
      el.disabled = false;
    });
  }

  function renderAll(): void {
    for (let i = 0; i < n; i += 1) renderBlank(i);
    renderAsk();
    renderHeaders();
    renderTiles();
  }
  renderAll();

  function burst(from: Element, count: number): void {
    if (prefersReducedMotion()) return;
    void burstFrom(root, from, { count, palette: PARTICLE_PALETTES.gold, spread: 110 });
  }

  /** A word that floats up over the board (own timer, so dispose() can cancel it). */
  function say(text: string): void {
    const el = h('div', { class: 'mxt-say', 'aria-hidden': 'true' }, text);
    root.appendChild(el);
    later(() => el.remove(), 1500);
  }

  // ── entries ──

  /** The next waiting blank after `from` in reading order (wraps); null when none waits. */
  function nextPending(from: number): number | null {
    const pos = order.indexOf(from);
    for (let s = 1; s <= n; s += 1) {
      const i = order[(pos + s) % n]!;
      if (status[i] === 'pending') return i;
    }
    return null;
  }

  /** The waiting blanks in the order the game will ask for them, starting with the active one. */
  function pendingFromActive(): number[] {
    const pos = order.indexOf(active);
    const out: number[] = [];
    for (let s = 0; s < n; s += 1) {
      const i = order[(pos + s) % n]!;
      if (status[i] === 'pending') out.push(i);
    }
    return out;
  }

  function selectBlank(i: number): void {
    if (done || disposed || status[i] !== 'pending' || i === active) return;
    const old = active;
    active = i;
    typed = '';
    renderBlank(old);
    renderBlank(i);
    renderAsk();
    renderHeaders();
    renderTiles();
    ctx.audio.sfx('tap');
  }

  /** One blank is judged by ctx.math.check: this value here, the right answers everywhere else. */
  function judgeBlank(i: number, value: number): boolean {
    const probe = ctx.math.check(spec, { game: 'table', values: spec.answers.map((a, j) => (j === i ? value : a)) });
    return probe.verdict === 'correct';
  }

  function commit(i: number, value: number, src: Element | null): void {
    if (done || disposed || status[i] !== 'pending') return;
    const ok = judgeBlank(i, value);
    values[i] = value;
    status[i] = ok ? 'right' : 'miss';
    typed = '';
    const el = blankEls[i];
    if (ok) {
      ctx.audio.sfx('block-land');
      if (el) { flash(el, 'is-pop', 500); burst(el, 12); }
    } else if (el) {
      flash(el, 'is-shake', 600);
    }
    env.entry(ok);

    const nxt = nextPending(i);
    if (nxt === null) { finishBoard(i, src); return; }
    active = nxt;
    renderBlank(i);
    renderBlank(nxt);
    renderAsk();
    renderHeaders();
    renderTiles();
  }

  function finishBoard(last: number, src: Element | null): void {
    done = true;
    const verdict = ctx.math.check(spec, { game: 'table', values: values.slice() });
    const correct = verdict.verdict === 'correct';
    const results = status.map((s) => s === 'right');
    renderAll();
    root.dataset.done = '1';
    if (tilesEl) {
      const picked = src ? tileEls.indexOf(src as HTMLButtonElement) : -1;
      const opts = optionsOf(last);
      tileEls.forEach((el, k) => {
        el.disabled = true;
        const isAnswer = opts[k] === spec.answers[last];
        el.classList.toggle('is-answer', isAnswer);
        el.classList.toggle('is-correct', isAnswer && k === picked);
        el.classList.toggle('is-wrong', k === picked && !isAnswer);
      });
    }
    gridEl.classList.toggle('is-fused', correct);
    if (correct) {
      // the whole board lights up, cell by cell (the skip counting finishes with a wave)
      gridEl.querySelectorAll<HTMLElement>('.mxt-cell').forEach((el, k) => el.style.setProperty('--i', String(k)));
      ctx.audio.sfx('row-fuse');
      say(form === 'row' ? T.rowDone : T.windowDone);
      burst(src ?? gridEl, 26);
    }
    const out: Parameters<MathGameEnv['finish']>[0] = { correct, revealed: false, partResults: results };
    if (verdict.verdict === 'wrong') {
      out.expected = verdict.expected;
      if (verdict.misconception) out.misconception = verdict.misconception;
    }
    env.finish(out);
  }

  function pickTile(k: number): void {
    if (done || disposed || !tiles) return;
    const v = optionsOf(active)[k];
    if (v === undefined) return;
    commit(active, v, tileEls[k] ?? null);
  }

  // ── keypad ──

  function onKey(k: KeypadKey): void {
    if (done || disposed || tiles) return;
    if (k === 'back') {
      typed = typed.slice(0, -1);
      renderBlank(active);
    } else if (k === 'ok') {
      if (typed === '') return; // nothing typed: no try is used
      commit(active, Number.parseInt(typed, 10), blankEls[active] ?? null);
    } else if (typed.length < maxDigits(active)) {
      typed += k;
      renderBlank(active);
    }
  }

  // ── test bridge ──

  function solution(): MathTap[] {
    if (done || disposed) return [];
    const taps: MathTap[] = [];
    for (const i of pendingFromActive()) {
      if (tiles) {
        taps.push({ testid: `table-opt-${Math.max(0, optionsOf(i).indexOf(spec.answers[i]!))}` });
        continue;
      }
      if (i === active) for (let d = 0; d < typed.length; d += 1) taps.push({ testid: keypadTestid('back') });
      for (const ch of String(spec.answers[i])) taps.push({ testid: keypadTestid(ch as KeypadKey) });
      taps.push({ testid: keypadTestid('ok') });
    }
    return taps;
  }

  /**
   * One tap that is wrong for the next expected entry. Tiles: a tile that is not the answer (the miss is at once).
   * Typed: first a wrong digit, then ✔ (the second call returns that ✔).
   */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const ans = String(spec.answers[active]);
    if (tiles) {
      const k = optionsOf(active).findIndex((o) => o !== spec.answers[active]);
      return k < 0 ? null : { testid: `table-opt-${k}` };
    }
    if (typed === '') return { testid: keypadTestid(ans[0] === '1' ? '2' : '1') };
    if (Number.parseInt(typed, 10) !== spec.answers[active]) return { testid: keypadTestid('ok') };
    // what is typed is right: one more digit makes it wrong (or step back when the box is full)
    return { testid: keypadTestid(typed.length < maxDigits(active) ? '0' : 'back') };
  }

  function autoAnswer(correct: boolean): void {
    for (let guard = 0; guard <= n && !done && !disposed; guard += 1) {
      const i = active;
      const ans = spec.answers[i]!;
      if (tiles) {
        const opts = optionsOf(i);
        const k = correct ? opts.indexOf(ans) : opts.findIndex((o) => o !== ans);
        pickTile(Math.max(0, k));
        continue;
      }
      while (typed.length > 0) onKey('back');
      const value = correct ? ans : ans === 100 ? 99 : ans + 1;
      for (const ch of String(value)) onKey(ch as KeypadKey);
      onKey('ok');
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
