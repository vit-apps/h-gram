/**
 * בניית המגדל (`tower` specs) as a math game plug-in (screens-dev U3; gameplay §0.1, §2.4, §7.3).
 *
 * Vertical multiplication as a tower. The two numbers sit on top as stone blocks; each digit of the bottom
 * number is a floor (a partial product), the sum of the floors is the roof. A 2-digit bottom number lays
 * a grey placeholder block (the shift zero) on the second floor before the child starts, so the shift is
 * visible and never typed. Carries are small gold blocks that drop onto the corner of the next brick.
 *
 * Input comes only from the host's shared digit keypad (onKey). Every digit is judged on the spot against
 * ctx.math.entries(spec) (ones first; floors, then the roof): a right digit slots in as a brick, a wrong
 * one stays red in its cell until ⌫ or the next key. The §0.1 rule is core/math-outcome.ts
 * (verticalAttempt / verticalResult); this file never counts wrong digits itself.
 *
 * Everything is left to right (dir="ltr" on the game root), the foot (hint, help) is RTL Hebrew.
 *
 * mul.6 (spec.estimate): before the floors the child taps one of three estimate tiles (stacked, 48 px tall).
 * The pick NEVER touches the verdict: it makes no env.entry, no nudge and no finish, it is not in the §0.1
 * attempt, and a wrong tile just shows the right estimate kindly. The tower then rises. After a correct tower a
 * dotted line marks the estimate's height on it and the foot reads "56,108 קרוב ל־56,000 ✔".
 *
 * testids: tower-game, tower-row-a, tower-row-b, tower-floor-<i>, tower-roof, tower-cell-<floor>-<col>,
 * roof-cell-<col>, tower-carry-…, roof-carry-<col>, placeholder-zero, tower-hint, tower-slip, tower-help,
 * tower-help-bubble; the estimate: tower-estimate (the tiles), estimate-tile-<i>, tower-estimate-line (the foot),
 * tower-estimate-mark (the dotted line); the summary: tower-mini, tower-skyline.
 */
import './tower.css';
import { newVerticalAttempt, verticalAttempt, verticalResult } from '../../../core/math-outcome';
import type { VerticalAttemptState } from '../../../core/math-outcome';
import type { CellRef, ColumnCell, EntryStep, TowerSpec } from '../../../core/types';
import { MATH_TOWER as T } from '../../../i18n/math/tower';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameUi, MathTap } from './game-api';

/** Plain step: the help button also appears after this long without any input (gameplay §2.4). */
export const TOWER_IDLE_HELP_MS = 15000;

/** How long a wrong brick shakes (the host pauses the fuse for the same 600 ms). */
const SHAKE_MS = 600;

/** Pixel sizes mirrored in tower.css (--tw-h, --tw-gap, --tw-tile); the unit test compares them with the css. */
export const TOWER_METRICS = { cellH: 42, gap: 6, bar: 4, foot: 48, tileH: 48, tileGap: 6 } as const;
/** What the tower plus its foot may take on a 360×640 phone next to the host's header and keypad. */
export const TOWER_LAYOUT_BUDGET_PX = 310;

/** Height of the tower block and its foot in px: the numbers, a floor per digit of b, the roof, the bars, the foot. */
export function towerBuildHeight(spec: Pick<TowerSpec, 'floors' | 'roof'>): number {
  const { cellH, gap, bar, foot } = TOWER_METRICS;
  const rows = 2 + spec.floors.length + (spec.roof ? 1 : 0);
  const bars = spec.roof ? 2 : 1;
  return rows * cellH + bars * bar + (rows + bars - 1) * gap + gap + foot;
}

/** Height of the estimate step: the two numbers, the three stacked tiles, the foot. The floors are not laid yet. */
export function towerPickHeight(): number {
  const { cellH, gap, foot, tileH, tileGap } = TOWER_METRICS;
  return 2 * cellH + gap + gap + (3 * tileH + 2 * tileGap) + gap + foot;
}

/**
 * What the game takes at its tallest on a 360×640 phone. An estimate exercise has two phases that never show at
 * the same time (the tiles, then the tower; the dotted line is drawn over the tower and the result line sits in
 * the foot), so it takes the taller of the two.
 */
export function towerLayoutHeight(spec: Pick<TowerSpec, 'floors' | 'roof'> & { estimate?: unknown }): number {
  const build = towerBuildHeight(spec);
  return spec.estimate ? Math.max(build, towerPickHeight()) : build;
}

/** 56108 → "56,108" (always the same, whatever the phone's locale). */
export function towerNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Where the dotted estimate line sits on the finished tower, as a share of the tower's height from its foot:
 * estimate / answer, never lower than 0.2 and never more than a hair above the roof (an over-estimate is drawn just
 * over the top). Pure, so the screen and the tests agree.
 */
export function estimateMarkRatio(estimate: number, answer: number): number {
  if (!(estimate > 0) || !(answer > 0)) return 1;
  return Math.min(1.03, Math.max(0.2, estimate / answer));
}

type CellState = 'pending' | 'active' | 'done' | 'wrong' | 'revealed';

interface Slot {
  entry: EntryStep;
  /** Key for the §0.1 reducer: 'f0:2' (floor 0, col 2) or 'r:3'. */
  key: string;
  /** 'f0' | 'f1' | 'r': the row it lives in. */
  rowKey: string;
  col: number;
  info: ColumnCell;
  where: string;
  colName: string;
  cell: HTMLElement;
  digitEl: HTMLElement;
  /** The carry block above this brick (only where the exercise carries into it). */
  carry: HTMLElement | null;
  /** Digit shown now (a right digit, or a wrong one waiting for ⌫). */
  shown: number | null;
}

const rowKeyOf = (e: EntryStep): string => (e.cell.row === 'floor' ? `f${e.cell.floor}` : 'r');
const cellKeyOf = (e: EntryStep): string => (e.cell.row === 'floor' ? `f${e.cell.floor}:${e.cell.col}` : `r:${e.cell.col}`);

const cellTestid = (e: EntryStep): string => (e.cell.row === 'floor' ? `tower-cell-${e.cell.floor}-${e.cell.col}` : `roof-cell-${e.cell.col}`);
const carryTestid = (e: EntryStep): string => (e.cell.row === 'floor' ? `tower-carry-${e.cell.floor}-${e.cell.col}` : `roof-carry-${e.cell.col}`);

const colNameOf = (col: number): string => T.colNames[col] ?? T.colFallback(col + 1);
const floorNameOf = (floor: number): string => T.floorNames[floor] ?? T.floorFallback(floor + 1);

const digitsOf = (n: number): number[] => String(n).split('').reverse().map(Number); // ones first

function digit(text: string | number, cls = ''): HTMLElement {
  return h('span', { class: ['tw-digit', cls] }, String(text));
}

/** The slips a single wrong digit can show in the tower (math-ladders §7). */
export type TowerSlip = 'forgot-carry' | 'forgot-placeholder' | 'zero-times';

/**
 * Which known slip a wrong digit in `cell` looks like, or null (the checker's misconceptions in
 * math/tower.ts, for one digit):
 * - a floor whose edited value is a × m with a 0 digit of a read as 1 (509 × 6 → 519 × 6; "0 × n = n") is
 *   zero-times; checked before forgot-carry, as in the checker;
 * - roof: the digit of the two floors added WITHOUT the shift (floor 0 + the unshifted floor 1) is
 *   forgot-placeholder; this is checked first, as in the checker;
 * - a floor or the roof, a cell with a carry in: the digit without the carry (result − regroupIn) is
 *   forgot-carry (a carry-only cell left at 0 too).
 * The grey placeholder block is pre-laid, so the screen cannot produce the checker's 'misaligned'.
 */
export function towerSlip(spec: TowerSpec, cell: CellRef, d: number): TowerSlip | null {
  if (!Number.isInteger(d) || d < 0 || d > 9) return null;
  let c: ColumnCell | undefined;
  if (cell.row === 'floor') {
    const f = spec.floors[cell.floor];
    if (!f || cell.col < f.shift) return null;
    c = f.cols[cell.col];
  } else {
    c = spec.roof?.[cell.col];
  }
  if (!c || d === c.result) return null;
  if (cell.row === 'floor' && isZeroTimes(spec, cell.floor, cell.col, d)) return 'zero-times';
  if (cell.row === 'roof' && spec.floors.length === 2) {
    const unshifted = digitsOf(spec.floors[0]!.value + spec.floors[1]!.value)[cell.col];
    if (unshifted === d) return 'forgot-placeholder';
  }
  return c.regroupIn > 0 && d === (c.result - c.regroupIn + 10) % 10 ? 'forgot-carry' : null;
}

/** The floor with digit `col` set to `d` equals a × m with every 0 digit of a read as 1 (a one-digit "0 × n = n"). */
function isZeroTimes(spec: TowerSpec, floor: number, col: number, d: number): boolean {
  const f = spec.floors[floor];
  const m = f?.cols[f.shift]?.bottom;
  if (!f || !m) return false;
  const aDigits = digitsOf(spec.a);
  if (!aDigits.includes(0)) return false;
  const edited = f.cols.slice(f.shift).map((c, i) => (i + f.shift === col ? d : c.result));
  const value = edited.reduce((sum, x, i) => sum + x * 10 ** i, 0);
  const zeros = aDigits.flatMap((x, j) => (x === 0 ? [j] : []));
  for (let mask = 1; mask < 1 << zeros.length; mask += 1) {
    const a2 = zeros.reduce((x, j, k) => (mask & (1 << k) ? x + 10 ** j : x), spec.a);
    if (a2 * m === value) return true;
  }
  return false;
}

/** The explanation of one brick: its sub-sum with parts that read left to right, or a sentence. Never the digit itself. */
function helpParts(row: 'floor' | 'roof', c: ColumnCell): (string | number)[] | string {
  if (c.bottom === null && c.top === 0) return T.carryOnly;
  const parts: (string | number)[] = [c.top];
  if (c.bottom !== null) parts.push(row === 'floor' ? '×' : '+', c.bottom);
  if (c.regroupIn > 0) parts.push('+', c.regroupIn);
  if (parts.length === 1) return T.bringDown;
  const total = row === 'floor' ? c.top * (c.bottom ?? 0) + c.regroupIn : c.top + (c.bottom ?? 0) + c.regroupIn;
  parts.push('=', total < 10 ? '?' : total);
  return parts;
}

export const createTowerGame: MathGameFactory<'tower'> = (env, spec): MathGameUi => {
  const { ctx, stage, step } = env;
  const guided = step === 'guided';
  const entries = ctx.math.entries(spec);

  // ───────── bookkeeping ─────────
  let disposed = false;
  let done = false;
  let idx = 0;
  let attempt: VerticalAttemptState = newVerticalAttempt();
  let lastInput = ctx.clock.now();
  let idleReady = false;
  let bubbleFor: Slot | null = null;
  /** mul.6: the estimate tiles are up and the floors are not laid yet. */
  const est = spec.estimate ?? null;
  let picking = est !== null;
  const rightTile = est ? Math.max(0, est.options.indexOf(est.value)) : 0;
  const wrongTile = est ? est.options.findIndex((_, i) => i !== rightTile) : 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };

  // ───────── DOM ─────────
  const slots: Slot[] = [];
  const slotAt = new Map<string, Slot>(); // `${rowKey}:${col}`
  const rowEls = new Map<string, HTMLElement>();

  const floorOf = (rowKey: string): TowerSpec['floors'][number] | undefined => (rowKey === 'r' ? undefined : spec.floors[Number(rowKey.slice(1))]);
  const cellInfo = (e: EntryStep): ColumnCell | undefined => (e.cell.row === 'floor' ? spec.floors[e.cell.floor]?.cols[e.cell.col] : spec.roof?.[e.cell.col]);

  const aLen = digitsOf(spec.a).length;
  const nCols = Math.max(1, aLen, digitsOf(spec.b).length, spec.roof?.length ?? 0, ...spec.floors.map((f) => f.cols.length));

  for (const entry of entries) {
    const info = cellInfo(entry);
    if (!info) continue;
    const col = entry.cell.col;
    const where = entry.cell.row === 'floor' ? floorNameOf(entry.cell.floor) : T.roofName;
    const digitEl = h('span', { class: 'tw-digit' });
    const cell = h('div', {
      class: 'tw-cell', testid: cellTestid(entry), role: 'img', 'data-state': 'pending',
      'aria-label': T.cellAria(where, colNameOf(col), null),
    }, digitEl);
    let carry: HTMLElement | null = null;
    if (info.regroupIn > 0) {
      carry = h('div', { class: 'tw-carry', testid: carryTestid(entry), role: 'img' });
    }
    const slot: Slot = { entry, key: cellKeyOf(entry), rowKey: rowKeyOf(entry), col, info, where, colName: colNameOf(col), cell, digitEl, carry, shown: null };
    setCarry(slot, guided ? 'slot' : 'none');
    slots.push(slot);
    slotAt.set(`${slot.rowKey}:${col}`, slot);
  }

  function setCarry(s: Slot, state: 'none' | 'slot' | 'drop'): void {
    const c = s.carry;
    if (!c) return;
    c.dataset.state = state;
    c.textContent = state === 'drop' ? String(s.info.regroupIn) : '';
    if (state === 'none') { c.removeAttribute('aria-label'); c.setAttribute('aria-hidden', 'true'); } else {
      c.removeAttribute('aria-hidden');
      c.setAttribute('aria-label', state === 'drop' ? T.carryAria(s.info.regroupIn) : T.carrySlotAria);
    }
  }

  function slotWrap(s: Slot): HTMLElement {
    return h('div', { class: 'tw-slot' }, s.cell, s.carry);
  }

  /** The roof and the flag are the overlay's scene (they drop onto the top of the tower); here only signs. */
  function signCell(sign: string | null): HTMLElement {
    return h('div', { class: 'tw-sign' }, sign === null ? null : digit(sign));
  }

  function row(testid: string, cls: string, sign: HTMLElement, cellAt: (col: number) => Node | null, rowKey?: string): HTMLElement {
    const kids: Node[] = [sign];
    for (let col = nCols - 1; col >= 0; col -= 1) kids.push(cellAt(col) ?? h('div', { class: 'tw-blank' }));
    const el = h('div', { class: ['tw-row', cls], testid }, ...kids);
    if (rowKey) { rowEls.set(rowKey, el); if (guided) el.dataset.current = 'false'; }
    return el;
  }

  const operand = (value: number) => (col: number): Node | null => {
    const d = digitsOf(value)[col];
    return d === undefined ? null : h('div', { class: 'tw-op' }, digit(d));
  };

  const rowsEl = h('div', { class: 'tw-rows' });
  /** The floors and the roof; hidden while the estimate tiles are up. */
  const buildEl = h('div', { class: 'tw-build', testid: 'tower-build', hidden: picking });
  rowsEl.append(
    row('tower-row-a', '', signCell(null), operand(spec.a)),
    row('tower-row-b', '', signCell('×'), operand(spec.b)),
  );
  if (spec.floors.length > 0) buildEl.append(h('div', { class: 'tw-bar', 'aria-hidden': 'true' }));
  spec.floors.forEach((f, i) => {
    const sign = i === 0 ? signCell(null) : signCell('+');
    buildEl.append(row(`tower-floor-${i}`, '', sign, (col) => {
      if (col < f.shift) {
        return h('div', { class: 'tw-placeholder', testid: 'placeholder-zero', role: 'img', 'data-state': 'laid', 'aria-label': T.placeholderAria }, digit(0));
      }
      const s = slotAt.get(`f${i}:${col}`);
      return s ? slotWrap(s) : null;
    }, `f${i}`));
  });
  if (spec.roof) {
    buildEl.append(h('div', { class: 'tw-bar', 'aria-hidden': 'true' }));
    buildEl.append(row('tower-roof', 'tw-roofrow', signCell(null), (col) => {
      const s = slotAt.get(`r:${col}`);
      return s ? slotWrap(s) : null;
    }, 'r'));
  }

  // the estimate step (mul.6): three stacked tiles, then the dotted line on the finished tower
  const tileEls: HTMLElement[] = est
    ? est.options.map((v, i) => h('button', {
      type: 'button', class: 'tw-est-tile', testid: `estimate-tile-${i}`, 'data-state': 'idle', 'aria-label': T.estimate.tileAria(towerNumber(v)),
      onClick: () => pick(i),
    }, h('span', { class: 'tw-digit', dir: 'ltr' }, towerNumber(v))))
    : [];
  const estEl = est ? h('div', { class: 'tw-est', testid: 'tower-estimate', role: 'group', 'aria-label': T.estimate.groupAria }, ...tileEls) : null;
  const markEl = est
    ? h('div', {
      class: 'tw-est-mark', testid: 'tower-estimate-mark', 'aria-hidden': 'true', hidden: true,
      style: { '--tw-est-ratio': String(estimateMarkRatio(est.value, spec.answer)) },
    })
    : null;
  if (markEl) buildEl.append(markEl);
  if (estEl) rowsEl.append(estEl);
  rowsEl.append(buildEl);

  // foot: hint (guided) and the help button
  const hintEl = guided ? h('div', { class: 'tw-hint', testid: 'tower-hint', 'aria-live': 'polite' }) : null;
  const helpBtn = h('button', {
    type: 'button', class: 'btn btn-gold tw-help', testid: 'tower-help', 'aria-label': T.helpAria, hidden: true,
    onClick: () => toggleHelp(),
  }, h('span', { class: 'btn-ico', 'aria-hidden': 'true' }, '🔦'), T.help);
  /** The §7 line after a wrong digit that looks like a known slip; in guided it takes the hint's place. */
  const slipEl = h('div', { class: 'tw-slip', testid: 'tower-slip', 'aria-live': 'polite', hidden: true });
  /** mul.6: what the pick showed, then (after a correct tower) "56,108 קרוב ל־56,000 ✔". */
  const estLine = h('div', { class: 'tw-est-line', testid: 'tower-estimate-line', 'aria-live': 'polite', hidden: true });
  const foot = h('div', { class: 'tw-foot', dir: 'rtl' }, hintEl, slipEl, estLine, helpBtn);
  const bubble = h('div', { class: 'tw-bubble', testid: 'tower-help-bubble', role: 'note', 'aria-label': T.bubbleAria, 'aria-live': 'polite', hidden: true });

  const root = h('div', {
    class: 'tw-game', testid: 'tower-game', dir: 'ltr', role: 'group', 'aria-label': T.towerAria,
    'data-step': step, style: { '--tw-cols': String(nCols + 1) },
  }, rowsEl, foot, bubble);
  stage.appendChild(root);

  // ───────── state of the cells ─────────

  /** Shows the line for a wrong digit in `s` (null: clears it). */
  function showSlip(s: Slot, d: number | null): void {
    const slip = d === null ? null : towerSlip(spec, s.entry.cell, d);
    const line = slip === 'forgot-placeholder' ? T.slip.forgotPlaceholder : slip === 'forgot-carry' ? T.slip.forgotCarry : slip === 'zero-times' ? T.slip.zeroTimes : '';
    slipEl.textContent = line;
    slipEl.hidden = line === '';
    syncHint();
  }

  /** The guided hint gives its place to the slip line and to the estimate line. */
  function syncHint(): void {
    if (hintEl) hintEl.hidden = !slipEl.hidden || !estLine.hidden;
  }

  function setEstLine(line: string | null, kind = ''): void {
    estLine.textContent = line ?? '';
    estLine.hidden = line === null;
    estLine.dataset.kind = kind;
    syncHint();
    if (line !== null) replay(estLine, 'tw-est-line-in');
  }

  function setCell(s: Slot, state: CellState, shown?: number | null): void {
    s.cell.dataset.state = state;
    if (shown !== undefined) {
      s.shown = shown;
      s.digitEl.textContent = shown === null ? '' : String(shown);
    }
    s.cell.setAttribute('aria-label', T.cellAria(s.where, s.colName, s.shown));
  }

  function replay(el: HTMLElement, cls: string): void {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function shake(s: Slot): void {
    replay(s.cell, 'tw-shake');
    later(() => s.cell.classList.remove('tw-shake'), SHAKE_MS);
  }

  function dust(el: Element, count: number, spread: number): void {
    void burstFrom(root, el, { count, spread, palette: PARTICLE_PALETTES.stone });
  }

  const wrongsIn = (s: Slot): number => attempt.wrongByCell[s.key] ?? 0;

  function hintFor(s: Slot): string {
    if (s.rowKey === 'r') return T.hint.roof;
    if (spec.floors.length === 1) return T.hint.single;
    return s.rowKey === 'f0' ? T.hint.floorOnes : T.hint.floorTens;
  }

  function helpAllowed(): boolean {
    if (done || disposed || picking) return false;
    const s = slots[idx];
    if (!s) return false;
    if (guided) return true;
    if (wrongsIn(s) >= 1) return true;
    return step === 'plain' && idleReady;
  }

  function closeBubble(): void {
    bubble.hidden = true;
    bubbleFor = null;
  }

  function refreshHelp(): void {
    const ok = helpAllowed();
    helpBtn.hidden = !ok;
    if (!ok || (bubbleFor && bubbleFor !== slots[idx])) closeBubble();
  }

  function toggleHelp(): void {
    const s = slots[idx];
    if (!s || done || disposed) return;
    if (!bubble.hidden) { closeBubble(); return; }
    const parts = helpParts(s.rowKey === 'r' ? 'roof' : 'floor', s.info);
    bubble.replaceChildren();
    if (typeof parts === 'string') {
      bubble.append(h('div', { class: 'tw-bubble-text' }, parts));
    } else {
      bubble.append(h('div', { class: 'tw-eq' }, ...parts.map((p) => h('span', { class: /^[×+=]$/.test(String(p)) ? 'tw-eq-s' : 'tw-eq-n' }, String(p)))));
    }
    bubble.hidden = false;
    bubbleFor = s;
    env.helpOpened();
  }

  function activate(i: number): void {
    idx = i;
    const s = slots[i];
    if (!s) return;
    setCell(s, wrongsIn(s) > 0 && s.shown !== null ? 'wrong' : 'active');
    lastInput = ctx.clock.now();
    idleReady = false;
    if (guided) {
      for (const [k, el] of rowEls) el.dataset.current = String(k === s.rowKey);
      if (hintEl) hintEl.textContent = hintFor(s);
    }
    refreshHelp();
  }

  function touch(): void {
    lastInput = ctx.clock.now();
    idleReady = false;
  }

  // ───────── the estimate (mul.6): never part of the verdict ─────────

  function pick(i: number): void {
    if (!est || !picking || done || disposed) return;
    const chosen = est.options[i];
    if (chosen === undefined) return;
    picking = false;
    const right = chosen === est.value;
    // no env.entry, no env.nudge, no verticalAttempt: a wrong estimate costs nothing
    tileEls.forEach((el, k) => { el.dataset.state = k === rightTile ? 'right' : k === i ? 'near' : 'idle'; });
    const tile = tileEls[right ? i : rightTile];
    if (tile) { replay(tile, 'tw-pulse'); void burstFrom(root, tile, { count: right ? 14 : 6, spread: 60, palette: PARTICLE_PALETTES.gold }); }
    ctx.audio.sfx(right ? 'place' : 'carry-tok');
    if (estEl) estEl.hidden = true;
    buildEl.hidden = false;
    replay(buildEl, 'tw-build-in');
    setEstLine(right ? T.estimate.right : T.estimate.near(towerNumber(est.value)), right ? 'right' : 'near');
    activate(0);
    refreshHelp();
  }

  /** A digit key while the tiles are up: the tiles bounce, nothing else happens. */
  function pokeTiles(): void {
    if (estEl) { replay(estEl, 'tw-pulse'); later(() => estEl.classList.remove('tw-pulse'), 500); }
  }

  // ───────── the end ─────────

  let unsubTick: (() => void) | null = null;
  function stopClock(): void {
    unsubTick?.();
    unsubTick = null;
  }

  function end(): void {
    done = true;
    stopClock();
    closeBubble();
    helpBtn.hidden = true;
    if (guided) for (const el of rowEls.values()) el.dataset.current = 'false';
    const r = verticalResult(attempt);
    if (est && r.correct) {
      // the dotted line at the estimate's height, and how close the tower came
      if (markEl) { markEl.hidden = false; replay(markEl, 'tw-est-mark-in'); }
      setEstLine(T.estimate.close(towerNumber(spec.answer), towerNumber(est.value)), 'close');
    } else {
      setEstLine(null);
    }
    env.finish(r.correct ? { correct: true, revealed: r.revealed } : { correct: false, revealed: r.revealed, expected: String(spec.answer) });
  }

  // ───────── input ─────────

  function accept(s: Slot, d: number): void {
    attempt = verticalAttempt(attempt, s.key, true);
    env.entry(true);
    showSlip(s, null);
    setCell(s, 'done', d);
    replay(s.cell, 'tw-brick-in');
    ctx.audio.sfx('place');
    dust(s.cell, 5, 44);

    // a carry drops onto the corner of the next brick of the same row
    const next = slotAt.get(`${s.rowKey}:${s.col + 1}`);
    if (next?.carry) {
      setCarry(next, 'drop');
      replay(next.carry, 'tw-carry-drop');
      ctx.audio.sfx('carry-tok');
    }

    const following = slots[idx + 1];
    if (!following || following.rowKey !== s.rowKey) {
      // the floor (or the roof) is complete
      const rowEl = rowEls.get(s.rowKey);
      if (rowEl) { replay(rowEl, 'tw-floor-done'); dust(rowEl, 8, 70); }
      ctx.audio.sfx('tower-clunk');
    }

    if (!following) {
      idx = slots.length;
      end();
      return;
    }
    activate(idx + 1);
  }

  function reject(s: Slot, d: number): void {
    attempt = verticalAttempt(attempt, s.key, false);
    env.entry(false);
    setCell(s, 'wrong', d);
    showSlip(s, d);
    shake(s);
    if (attempt.verdict === 'miss') {
      if (attempt.revealedCell === s.key) setCell(s, 'revealed', s.entry.digit);
      end();
      return;
    }
    refreshHelp();
  }

  function press(d: number): void {
    const s = slots[idx];
    if (!s || done || disposed) return;
    touch();
    if (estLine.dataset.kind === 'right' || estLine.dataset.kind === 'near') setEstLine(null);
    if (d === s.entry.digit) accept(s, d);
    else reject(s, d);
  }

  function onKey(k: KeypadKey): void {
    if (done || disposed || slots.length === 0) return;
    const s = slots[idx];
    if (!s) return;
    if (picking) { pokeTiles(); return; }
    touch();
    if (k === 'ok') {
      replay(s.cell, 'tw-pulse');
      later(() => s.cell.classList.remove('tw-pulse'), 500);
      return;
    }
    if (k === 'back') {
      if (s.shown !== null && s.cell.dataset.state === 'wrong') setCell(s, 'active', null);
      return;
    }
    press(Number(k));
  }

  // ───────── start ─────────

  env.keypad(true);
  if (slots.length > 0) activate(0);
  if (picking && hintEl) hintEl.textContent = T.estimate.hint;
  if (step === 'plain') {
    unsubTick = ctx.clock.onTick((now) => {
      if (done || disposed || idleReady) return;
      if (now - lastInput >= TOWER_IDLE_HELP_MS) { idleReady = true; refreshHelp(); }
    });
  }

  return {
    onKey,
    autoAnswer(correct) {
      if (done || disposed) return;
      if (picking) pick(correct ? rightTile : wrongTile);
      if (correct) {
        while (!done && !disposed && idx < slots.length) press(slots[idx]!.entry.digit);
      } else {
        for (let guard = 0; !done && !disposed && idx < slots.length && guard < 6; guard += 1) press((slots[idx]!.entry.digit + 1) % 10);
      }
    },
    solution(): MathTap[] {
      if (done || disposed) return [];
      const taps: MathTap[] = picking ? [{ testid: `estimate-tile-${rightTile}` }] : [];
      return taps.concat(slots.slice(idx).map((s) => ({ testid: keypadTestid(String(s.entry.digit) as KeypadKey) })));
    },
    wrongTap(): MathTap | null {
      const s = slots[idx];
      if (done || disposed || !s) return null;
      if (picking) return { testid: `estimate-tile-${wrongTile}` };
      return { testid: keypadTestid(String((s.entry.digit + 1) % 10) as KeypadKey) };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopClock();
      for (const id of timers) clearTimeout(id);
      timers.clear();
      root.remove();
    },
  };
};

// ───────── round summary: finished towers side by side (gameplay §7.3) ─────────

/** A small tower: a block per floor, plus the roof for a 2-digit bottom number, and a flag. */
export function towerMiniature(spec: Pick<TowerSpec, 'floors' | 'roof'>): HTMLElement {
  const n = spec.floors.length + (spec.roof ? 1 : 0);
  const blocks = Array.from({ length: n }, (_, i) => h('div', { class: ['tw-mini-floor', i === n - 1 && 'tw-mini-top'] }));
  return h('div', { class: 'tw-mini', testid: 'tower-mini', role: 'img', 'aria-label': T.miniAria(n) },
    ...blocks, h('div', { class: 'tw-mini-flag', 'aria-hidden': 'true' }));
}

/** The towers of a round, side by side (left to right, in the order built). */
export function towerSkyline(specs: readonly Pick<TowerSpec, 'floors' | 'roof'>[]): HTMLElement {
  return h('div', { class: 'tw-skyline', testid: 'tower-skyline', dir: 'ltr', role: 'group', 'aria-label': T.skylineAria(specs.length) },
    ...specs.map((s) => towerMiniature(s)));
}
