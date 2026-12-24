/**
 * The multiplication-table screen (math-phase2-gameplay §1.7; task U-TABLESCR): the 11 × 11 grid (headers and the
 * 10 × 10 cells) of 28 px cells, LTR like the printed table, the tiers and cracks, the fly-in of new blocks, the
 * zoom card, "יוצרים שורה" (the row challenge), the row ride, the final window and the parents' read-only view
 * (params.readOnly = '1': no action, nothing written to the save).
 *
 * The screen only draws what core/fact-table.ts says (tableView) and plays what it asks for (rowChallengeReq,
 * windowChallengeReq, rowRidePlan) through ctx.math.generateTable + ctx.runMath. The three flows are exported
 * without any DOM (playRowChallenge, playWindowChallenge, playRowRide) so the test hooks open them the same way.
 */
import { applyDrops } from '../../core/economy';
import type { Drop } from '../../core/economy';
import {
  cappedRideDrops, cellFact, giveFoundation, markTableSeen, noteRide, rideDropsAllowed, ridesLeftToday, rowChallengeReq, rowRidePlan, settleRowChallenge,
  settleWindowChallenge, syncBestTiers, TABLE, tableView, windowChallengeReq,
} from '../../core/fact-table';
import type { TableCellView, TableView } from '../../core/fact-table';
import { mathDrop } from '../../core/math-economy';
import { recordMathExercise } from '../../core/math-outcome';
import type { FactItemId, MathOutcome, TableSpec, TableTier } from '../../core/types';
import type { AppCtx } from '../../app/contracts';
import { G } from '../../i18n/he-game';
import { MATH_TABLE_SCREEN as T } from '../../i18n/math/table-screen';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { dropRow } from '../components/drops';
import { floatWord } from '../components/feedback';
import { screenHeader } from '../components/panel';
import { h, prefersReducedMotion } from '../dom';
import { announceLevelUp, awardAchievements } from '../flow';
import { mergeDrops } from '../format';
import { beginMathRound, settleMathOutcome } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import './math-table.css';

// ───────────── sizes (mirrored in math-table.css; the unit test compares them) ─────────────

/** 11 × 11 cells of 28 px with 2 px gaps: 328 px, inside the 336 px of content a 360 px phone leaves. */
export const TABLE_GRID = { cell: 28, gap: 2, count: 11 } as const;
export const gridWidthPx = (): number => TABLE_GRID.count * TABLE_GRID.cell + (TABLE_GRID.count - 1) * TABLE_GRID.gap;

/** The fly-in: one block every FLY.stepMs, all of it within FLY.capMs; a twin lands FLY.twinMs after its block. */
const FLY = { stepMs: 80, capMs: 2000, twinMs: 120, foundationStepMs: 20, maxSounds: 10 } as const;

// ───────────── the flows (no DOM) ─────────────

const newSeed = (ctx: AppCtx): number => ctx.rng.int(1, 2 ** 31 - 2);

/** One boolean per blank. A host that reports no parts: the whole result counts for every blank. */
function partsOf(spec: TableSpec, outcome: MathOutcome): boolean[] {
  const parts = outcome.partResults;
  return spec.blanks.map((_, i) => (parts ? parts[i] === true : outcome.correct && !outcome.timedOut));
}

/**
 * Every blank is a normal practice of its own fact (gameplay §1.4: mastery recorded, on-time box rules). The
 * exercise's own spec is reused with the blank's fact as itemId, so the table's no-fast-track rule applies.
 */
function recordBlanks(ctx: AppCtx, spec: TableSpec, outcome: MathOutcome, parts: readonly boolean[]): void {
  const xpBefore = ctx.store.get().xp;
  const perBlank = Math.round(outcome.timeMs / Math.max(1, spec.blanks.length));
  ctx.store.update((s) => {
    spec.blanks.forEach(([r, c], i) => {
      const fact = cellFact(r, c);
      if (fact === null) return;
      const ok = parts[i] === true;
      recordMathExercise(s, {
        ...outcome, spec: { ...spec, itemId: fact }, correct: ok, timedOut: false, timeMs: perBlank,
        wrongEntries: ok ? 0 : 1, revealed: false,
      }, ctx.now(), { context: 'crafting' });
    });
  });
  announceLevelUp(ctx, xpBefore);
}

async function runTable(ctx: AppCtx, spec: TableSpec): Promise<MathOutcome> {
  beginMathRound();
  return ctx.runMath(spec, { context: 'crafting', heartsAtStake: false, timer: null });
}

export interface RowResult {
  outcome: MathOutcome;
  passed: boolean;
  retry: 'now' | 'next-round' | null;
  reward: Partial<Record<'number-lamp' | 'emerald', number>>;
}

/** The row challenge of a ready row: play it, record its blanks, settle. null if the row is not ready. */
export async function playRowChallenge(ctx: AppCtx, row: number): Promise<RowResult | null> {
  const req = rowChallengeReq(ctx.store.get(), row, newSeed(ctx), 'plain');
  if (!req) return null;
  const spec = ctx.math.generateTable(req);
  const outcome = await runTable(ctx, spec);
  const parts = partsOf(spec, outcome);
  recordBlanks(ctx, spec, outcome, parts);
  let res: ReturnType<typeof settleRowChallenge> | null = null;
  ctx.store.update((s) => {
    res = settleRowChallenge(s, row, parts);
    syncBestTiers(s, ctx.math.catalog());
  });
  awardAchievements(ctx);
  const r = res as unknown as ReturnType<typeof settleRowChallenge>;
  return { outcome, passed: r.passed, retry: r.retry, reward: r.reward };
}

export interface WindowResult { outcome: MathOutcome; passed: boolean; skin: 'table-master' | null }

/** The final window (once every row is crafted). null if it is not ready. */
export async function playWindowChallenge(ctx: AppCtx): Promise<WindowResult | null> {
  const req = windowChallengeReq(ctx.store.get(), newSeed(ctx), 'plain');
  if (!req) return null;
  const spec = ctx.math.generateTable(req);
  const outcome = await runTable(ctx, spec);
  const parts = partsOf(spec, outcome);
  recordBlanks(ctx, spec, outcome, parts);
  let res: ReturnType<typeof settleWindowChallenge> | null = null;
  ctx.store.update((s) => {
    res = settleWindowChallenge(s, parts);
    syncBestTiers(s, ctx.math.catalog());
  });
  awardAchievements(ctx);
  const r = res as unknown as ReturnType<typeof settleWindowChallenge>;
  return { outcome, passed: r.passed, skin: r.skin };
}

export interface RideResult {
  correct: number;
  total: number;
  drops: Drop[];
  /** False from the 4th ride of the local day on: the soft payoff only (cappedRideDrops). */
  dropsAllowed: boolean;
  /** Distinct facts answered right in the ride (the "cells reviewed" celebration). */
  reviewed: number;
  /** Cells that lit up during the ride. */
  newStones: number;
}

/**
 * A row ride (gameplay §1.6): the plan's facts one after the other, untimed, hearts not at stake, mastery recorded
 * normally. Material drops (a fact's common stack per right answer) only on the first rides of the day.
 */
export async function playRowRide(ctx: AppCtx, row: number, alive: () => boolean = () => true): Promise<RideResult | null> {
  const cat = ctx.math.catalog();
  const refs = rowRidePlan(ctx.store.get(), cat, row, ctx.now(), newSeed(ctx));
  if (refs.length === 0) return null;
  beginMathRound();
  const dropsAllowed = rideDropsAllowed(ctx.store.get(), ctx.now());
  const litBefore = tableView(ctx.store.get(), cat).lit;
  const drops: Drop[] = [];
  const reviewed = new Set<string>();
  let correct = 0;
  for (let i = 0; i < refs.length; i += 1) {
    if (!alive()) return null;
    const ref = refs[i]!;
    const spec = ctx.math.generate(ref);
    const before = ctx.store.get().progress[ref.itemId];
    const outcome = await ctx.runMath(spec, {
      context: 'crafting', progress: { index: i, total: refs.length }, heartsAtStake: false, timer: null,
    });
    settleMathOutcome(ctx, outcome, 'crafting', false);
    if (!outcome.correct) continue;
    correct += 1;
    reviewed.add(ref.itemId);
    const item = ctx.math.get(ref.itemId);
    if (dropsAllowed && item) {
      const got = mathDrop(item, before, spec, ctx.store.get(), ctx.rng);
      ctx.store.update((s) => { applyDrops(s, got); });
      drops.push(...got);
    }
  }
  const soft = dropsAllowed ? [] : cappedRideDrops(correct);
  drops.push(...soft);
  ctx.store.update((s) => {
    applyDrops(s, soft);
    noteRide(s, ctx.now());
    syncBestTiers(s, cat);
  });
  awardAchievements(ctx);
  const newStones = Math.max(0, tableView(ctx.store.get(), cat).lit - litBefore);
  return { correct, total: refs.length, drops, dropsAllowed, reviewed: reviewed.size, newStones };
}

// ───────────── the board's model ─────────────

type RowState = 'gift' | 'crafted' | 'waits' | 'ready' | 'needs';

/** A row's state and, for a row that is not ready, how many of its blocks are missing. */
function rowStateOf(view: TableView, row: number, fails: number): { state: RowState; missing: number } {
  if (row === 1) return { state: 'gift', missing: 0 };
  if (view.rowsCrafted.includes(row)) return { state: 'crafted', missing: 0 };
  if (fails >= TABLE.maxRowFails) return { state: 'waits', missing: 0 };
  if (view.readyRows.includes(row)) return { state: 'ready', missing: 0 };
  const missing = view.cells.filter((x) => x.r === row && x.c >= 2 && (x.tier < 2 || x.cracked)).length;
  return { state: 'needs', missing };
}

const cellAt = (view: TableView, r: number, c: number): TableCellView => view.cells[(r - 1) * 10 + (c - 1)]!;

/** The fly-in delays (ms) per cell: facts in row-major order, a twin a beat after its block, all within the cap. */
export function flyDelays(view: TableView): Map<string, number> {
  const out = new Map<string, number>();
  const facts: string[] = [];
  for (const x of view.cells) if (x.fresh && x.factId !== null && !facts.includes(x.factId)) facts.push(x.factId);
  if (facts.length === 0) return out;
  const step = Math.min(FLY.stepMs, Math.floor((FLY.capMs - FLY.twinMs) / facts.length));
  const first = new Set<string>();
  for (const x of view.cells) {
    if (!x.fresh || x.factId === null) continue;
    const base = facts.indexOf(x.factId) * step;
    const twin = first.has(x.factId);
    first.add(x.factId);
    out.set(`${x.r}-${x.c}`, twin ? base + FLY.twinMs : base);
  }
  return out;
}

// ───────────── the screen ─────────────

function build(env: ScreenEnv): void {
  const { ctx, el } = env;
  const readOnly = env.params.readOnly === '1';
  const cat = ctx.math.catalog();
  const reduced = prefersReducedMotion();

  // the first visit gives the free foundation; every visit lifts the best tiers from progress (never in the
  // parents' view: it writes nothing)
  let foundationNew = false;
  if (!readOnly) {
    ctx.store.update((s) => {
      foundationNew = giveFoundation(s);
      syncBestTiers(s, cat);
    });
    if (foundationNew) ctx.toast(T.foundation);
  }

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    if (ms <= 0) { fn(); return; }
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };
  env.onCleanup(() => { for (const id of timers) clearTimeout(id); timers.clear(); });

  let view = tableView(ctx.store.get(), cat);
  let sel: { row: number; cell: [number, number] | null } | null = null;
  let busy = false;
  let firstPaint = true;

  const stats = h('div', { class: 'mtb-stats', testid: 'table-stats' });
  const windowBox = h('div', { class: 'mtb-window', testid: 'table-window-box' });
  const card = h('div', { class: 'mtb-card', testid: 'table-card', 'aria-live': 'polite' });
  const grid = h('div', { class: 'mtb-grid', dir: 'ltr', testid: 'table-grid' });
  const board = h('div', { class: 'mtb-board' }, grid);
  const root = h('div', { class: 'mtb', 'data-readonly': readOnly ? '1' : '0' },
    readOnly ? h('p', { class: 'mtb-banner', testid: 'table-readonly' }, T.readOnlyBanner) : null,
    stats, windowBox, board, card);
  env.el.append(
    screenHeader(T.title, () => { void (readOnly ? ctx.router.back() : ctx.router.go('world')); }),
    root,
  );

  const rowFails = (row: number): number => ctx.store.get().table.rowFails[row] ?? 0;

  // ── the grid: built once, updated in place ──
  const cellEls = new Map<string, HTMLButtonElement>();
  const rowEls = new Map<number, HTMLButtonElement>();
  grid.append(h('div', { class: 'mtb-corner', testid: 'table-corner', 'aria-label': T.corner }, '×'));
  for (let c = 1; c <= 10; c += 1) {
    grid.append(h('div', { class: 'mtb-colhead', testid: `table-col-${c}`, 'aria-label': T.colHeader(c) }, String(c)));
  }
  for (let r = 1; r <= 10; r += 1) {
    const head = h('button', {
      type: 'button', class: 'mtb-rowhead', testid: `table-row-${r}`, onClick: () => selectRow(r),
    }, String(r));
    rowEls.set(r, head);
    grid.append(head);
    for (let c = 1; c <= 10; c += 1) {
      const cell = h('button', {
        type: 'button', class: 'mtb-cell', testid: `table-cell-${r}-${c}`, 'data-r': r, 'data-c': c,
        'data-diag': r === c ? '1' : '0', onClick: () => selectCell(r, c),
      });
      cellEls.set(`${r}-${c}`, cell);
      grid.append(cell);
    }
  }

  function paintCell(x: TableCellView, delay: number | undefined): void {
    const cell = cellEls.get(`${x.r}-${x.c}`)!;
    const value = x.r * x.c;
    const foundation = x.factId === null;
    cell.setAttribute('data-tier', String(x.tier));
    cell.setAttribute('data-cracked', x.cracked ? '1' : '0');
    cell.setAttribute('data-foundation', foundation ? '1' : '0');
    cell.setAttribute('data-fresh', delay !== undefined ? '1' : '0');
    if (delay !== undefined) cell.style.setProperty('--mtb-delay', `${delay}ms`);
    else cell.style.removeProperty('--mtb-delay');
    cell.textContent = x.tier >= 2 ? String(value) : '';
    cell.setAttribute('aria-label',
      x.cracked ? T.cellCracked(x.r, x.c, value)
        : x.tier >= 2 ? (foundation ? T.cellGift(x.r, x.c, value) : T.cellLabel(x.r, x.c, value))
          : x.tier === 1 ? T.cellShard(x.r, x.c) : T.cellUnknown(x.r, x.c));
  }

  function paintRowHead(r: number): void {
    const head = rowEls.get(r)!;
    const { state } = rowStateOf(view, r, rowFails(r));
    head.setAttribute('data-state', state);
    head.setAttribute('aria-label', `${T.rowHeader(r)}: ${T.rowHeaderState[state]}`);
  }

  function paintSelection(): void {
    for (const [r, head] of rowEls) head.setAttribute('aria-pressed', sel?.row === r ? 'true' : 'false');
    const picked = sel?.cell ?? null;
    const factId = picked ? cellFact(picked[0], picked[1]) : null;
    for (const [key, cell] of cellEls) {
      const [r, c] = key.split('-').map(Number) as [number, number];
      const isPicked = picked !== null && picked[0] === r && picked[1] === c;
      cell.setAttribute('aria-pressed', isPicked ? 'true' : 'false');
      // the mirror twin lights with its block (same fact, other side of the diagonal)
      cell.classList.toggle('mtb-twin', !isPicked && factId !== null && cellFact(r, c) === factId);
    }
  }

  // ── the top: progress, tier counts, row ticks, cracks ──
  function paintStats(): void {
    const crafted = view.rowsCrafted.length;
    const count = (id: 'stone' | 'iron' | 'gold', tier: TableTier, n: number): HTMLElement =>
      h('span', { class: 'mtb-count', testid: `table-count-${id}`, role: 'img', 'aria-label': T.tierCountAria(T.tier[tier], n) },
        h('i', { class: 'mtb-ico', 'data-tier': tier, 'aria-hidden': 'true' }),
        h('span', { class: 'mtb-count-n' }, String(n)));
    const parts: (HTMLElement | null)[] = [
      h('div', { class: 'mtb-progress', testid: 'table-progress', 'data-lit': String(view.lit), role: 'img', 'aria-label': T.progressAria(view.lit) },
        h('div', { class: 'mtb-bar', 'aria-hidden': 'true' }, h('i', { class: 'mtb-bar-fill', style: { inlineSize: `${view.lit}%` } })),
        h('span', { class: 'mtb-progress-text' }, h('bdi', { dir: 'ltr' }, `${view.lit} / 100`), ' ', T.progressUnit)),
      h('div', { class: 'mtb-tiers' },
        count('stone', 2, view.counts.stone), count('iron', 3, view.counts.iron), count('gold', 4, view.counts.gold)),
      h('div', { class: 'mtb-ticks', testid: 'table-ticks', role: 'img', 'aria-label': T.rowsAria(crafted) },
        Array.from({ length: 10 }, (_, i) =>
          h('i', { class: 'mtb-tick', testid: `table-tick-${i + 1}`, 'data-done': view.rowsCrafted.includes(i + 1) ? '1' : '0' }))),
      view.cracked.length > 0
        ? h('span', { class: 'chip chip-bad mtb-crack-chip', testid: 'table-cracked' },
          h('span', { 'aria-hidden': 'true' }, '🔨'), ` ${T.crackedChip(view.cracked.length)}`)
        : null,
    ];
    stats.replaceChildren(...parts.filter((x): x is HTMLElement => x !== null));
  }

  function paintWindowBox(): void {
    windowBox.replaceChildren();
    if (view.complete) {
      windowBox.append(h('span', { class: ['chip', view.gold ? 'chip-gold' : 'chip-good', 'mtb-done-chip'], testid: 'table-complete-chip' },
        view.gold ? T.goldChip : T.completeChip));
    } else if (view.windowReady && !readOnly) {
      windowBox.append(h('div', { class: 'mtb-window-box' },
        h('p', { class: 'mtb-line', testid: 'table-window-line' }, T.windowReady),
        stoneButton({ label: T.window, variant: 'gold', big: true, testid: 'table-window', onClick: () => { void guarded(doWindow); } })));
    }
  }

  // ── painting the whole board; `fly` plays the fly-in of the blocks that are above their shown tier ──
  function refresh(opts: { fly: boolean; liftRow?: number } = { fly: false }): void {
    view = tableView(ctx.store.get(), cat);
    const delays = opts.fly && !readOnly ? flyDelays(view) : new Map<string, number>();
    const free = opts.fly && foundationNew && firstPaint;
    let k = 0;
    for (const x of view.cells) {
      let delay = delays.get(`${x.r}-${x.c}`);
      if (delay === undefined && free && x.factId === null && x.tier > 0) { delay = k * FLY.foundationStepMs; k += 1; }
      paintCell(x, delay);
      if (opts.liftRow === x.r) {
        const cell = cellEls.get(`${x.r}-${x.c}`)!;
        cell.setAttribute('data-lift', '1');
        cell.style.setProperty('--mtb-delay', `${x.c * 40}ms`);
        later(() => { cell.setAttribute('data-lift', '0'); }, 1400);
      }
    }
    for (let r = 1; r <= 10; r += 1) paintRowHead(r);
    paintStats();
    paintWindowBox();
    paintSelection();
    renderCard();
    if (opts.fly && !readOnly) {
      const landing = [...new Set(view.cells.filter((x) => x.fresh && x.factId !== null).map((x) => x.factId as FactItemId))];
      const stepMs = delays.size > 0 ? Math.min(FLY.stepMs, Math.floor((FLY.capMs - FLY.twinMs) / landing.length)) : 0;
      if (!reduced) landing.slice(0, FLY.maxSounds).forEach((_, i) => later(() => { ctx.audio.sfx('block-land'); }, i * stepMs + 160));
      else if (landing.length > 0) ctx.audio.sfx('block-land');
      // seen from now on: a reload (or the next visit) does not repeat the fly-in
      ctx.store.update((s) => { markTableSeen(s); });
    }
    firstPaint = false;
  }

  // ── the card: the zoom of a cell and the row's actions ──
  function selectCell(r: number, c: number): void {
    ctx.audio.sfx('tap');
    sel = { row: r >= 2 ? r : c, cell: [r, c] };
    paintSelection();
    renderCard();
  }
  function selectRow(r: number): void {
    ctx.audio.sfx('tap');
    sel = { row: r, cell: null };
    paintSelection();
    renderCard();
  }

  function zoomSection(r: number, c: number): HTMLElement {
    const x = cellAt(view, r, c);
    const known = x.tier >= 2;
    const foundation = x.factId === null;
    const lines: (HTMLElement | null)[] = [
      h('p', { class: 'mtb-line mtb-line-dim', testid: 'table-zoom-line' }, foundation ? T.giftLine : T.tierLine[x.tier]),
      x.cracked ? h('p', { class: 'mtb-line mtb-line-bad', testid: 'table-zoom-cracked' }, T.crackedLine) : null,
      !foundation && r !== c ? h('p', { class: 'mtb-line mtb-line-dim', testid: 'table-zoom-twin' }, T.twinLine) : null,
    ];
    return h('div', { class: 'mtb-zoom-box' },
      h('div', { class: 'mtb-zoom' },
        h('span', { class: 'mtb-zoom-fact', dir: 'ltr', testid: 'table-zoom-fact' }, `${r} × ${c} = ${known ? r * c : '?'}`),
        h('span', { class: 'mtb-zoom-tier', testid: 'table-zoom-tier', 'data-tier': String(x.tier) },
          h('i', { class: 'mtb-ico', 'data-tier': String(x.tier), 'aria-hidden': 'true' }), T.tier[x.tier])),
      ...lines);
  }

  function rowSection(row: number): HTMLElement {
    const { state, missing } = rowStateOf(view, row, rowFails(row));
    const line = state === 'needs' ? T.rowState.needs(missing) : T.rowState[state];
    const actions: HTMLElement[] = [];
    if (!readOnly && row >= 2) {
      actions.push(stoneButton({ label: T.ride, variant: 'stone', testid: 'table-ride', onClick: () => { void guarded(() => doRide(row)); } }));
      if (state !== 'crafted') {
        actions.push(stoneButton({
          label: T.craft, variant: 'green', testid: 'table-craft', disabled: state !== 'ready',
          onClick: () => { void guarded(() => doCraft(row)); },
        }));
      }
    }
    const left = ridesLeftToday(ctx.store.get(), ctx.now());
    const ridesPill = !readOnly && row >= 2
      ? h('span', { class: ['chip', left > 0 && 'chip-good', 'mtb-rides-left'], testid: 'table-rides-left' }, T.ridesLeft(left)) : null;
    return h('div', { class: 'mtb-row-box', testid: 'table-row-box', 'data-state': state },
      h('h2', { class: 'mtb-row-title pixel' }, T.rowTitle(row)),
      h('p', { class: ['mtb-line', state === 'waits' && 'mtb-line-bad'], testid: 'table-row-state' }, line),
      ridesPill,
      actions.length > 0 ? h('div', { class: 'mtb-actions' }, ...actions) : null);
  }

  function renderCard(): void {
    card.setAttribute('data-row', sel ? String(sel.row) : '');
    if (!sel) {
      card.replaceChildren(h('p', { class: 'mtb-hint', testid: 'table-hint' }, T.hint));
      return;
    }
    card.replaceChildren(...(sel.cell ? [zoomSection(sel.cell[0], sel.cell[1])] : []), rowSection(sel.row));
  }

  // ── the flows with their payoffs ──
  async function guarded(fn: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      console.error(e);
      ctx.toast(G.error);
    } finally {
      busy = false;
    }
  }

  async function doCraft(row: number): Promise<void> {
    for (;;) {
      const res = await playRowChallenge(ctx, row);
      if (!env.alive()) return;
      if (!res) { refresh(); return; }
      refresh({ fly: true, ...(res.passed ? { liftRow: row } : {}) });
      if (res.passed) {
        ctx.audio.sfx('row-fuse');
        floatWord(el, T.rowDone, 'float-gold');
        await showDialog(el, {
          title: T.rowPassTitle,
          body: h('div', { class: 'mtb-pay' },
            h('p', { class: 'mtb-line' }, T.rowPassBody(row)),
            h('div', { class: 'feedback-label' }, T.rowReward),
            dropRow(mergeDrops(Object.entries(res.reward).map(([id, count]) => ({ id, count: count as number }))))),
          cls: 'dialog-gold',
          testid: 'table-pass',
          buttons: [{ id: 'ok', label: G.common.continue, variant: 'green', testid: 'table-pass-ok' }],
        });
        return;
      }
      ctx.audio.sfx('wrong');
      if (res.retry === 'now') {
        const choice = await showDialog(el, {
          title: T.rowRetryTitle,
          body: h('p', { class: 'mtb-line' }, T.rowRetryBody),
          testid: 'table-retry',
          buttons: [
            { id: 'go', label: T.retry, variant: 'green', testid: 'table-retry-go' },
            { id: 'later', label: T.later, variant: 'stone', testid: 'table-retry-later' },
          ],
        });
        if (!env.alive()) return;
        if (choice === 'go') continue;
        return;
      }
      await showDialog(el, {
        title: T.rowWaitsTitle,
        body: h('p', { class: 'mtb-line' }, T.rowWaitsBody),
        testid: 'table-waits',
        buttons: [{ id: 'ok', label: G.common.ok, variant: 'stone', testid: 'table-waits-ok' }],
      });
      return;
    }
  }

  async function doWindow(): Promise<void> {
    const res = await playWindowChallenge(ctx);
    if (!env.alive()) return;
    if (!res) { refresh(); return; }
    refresh({ fly: true });
    if (res.passed) {
      ctx.audio.sfx('victory');
      await showDialog(el, {
        title: T.windowPassTitle,
        body: h('div', { class: 'mtb-pay' },
          h('p', { class: 'mtb-line' }, T.windowPassBody),
          res.skin ? h('p', { class: 'mtb-line', testid: 'table-complete-skin' }, T.windowSkin(T.skinName)) : null),
        cls: 'dialog-gold',
        testid: 'table-complete',
        buttons: [{ id: 'ok', label: G.common.continue, variant: 'green', testid: 'table-complete-ok' }],
      });
      return;
    }
    ctx.audio.sfx('wrong');
    await showDialog(el, {
      title: T.windowFailTitle,
      body: h('p', { class: 'mtb-line' }, T.windowFailBody),
      testid: 'table-window-fail',
      buttons: [{ id: 'ok', label: G.common.ok, variant: 'stone', testid: 'table-window-fail-ok' }],
    });
  }

  async function doRide(row: number): Promise<void> {
    for (;;) {
      const res = await playRowRide(ctx, row, env.alive);
      if (!env.alive()) return;
      if (!res) { ctx.toast(T.rideEmpty); return; }
      if (res.correct === res.total) ctx.audio.sfx('victory');
      const merged = mergeDrops(res.drops);
      const choice = await showDialog(el, {
        title: T.rideDoneTitle,
        body: h('div', { class: 'mtb-pay' },
          h('div', { class: 'mtb-pay-score', testid: 'table-ride-score' }, T.rideScore(res.correct, res.total)),
          res.newStones > 0 ? h('div', { class: 'chip chip-good', testid: 'table-ride-stones' }, T.rideStones(res.newStones)) : null,
          res.newStones === 0 && res.reviewed > 0
            ? h('div', { class: 'chip chip-good mtb-reviewed', testid: 'table-ride-reviewed' }, T.rideReviewed(res.reviewed)) : null,
          merged.length > 0 ? h('div', null, h('div', { class: 'feedback-label' }, T.rideDrops), dropRow(merged)) : null,
          !res.dropsAllowed ? h('p', { class: 'mtb-line mtb-line-dim', testid: 'table-ride-nodrops' }, T.rideNoDrops) : null),
        cls: res.correct === res.total ? 'dialog-gold' : undefined,
        testid: 'table-ride-summary',
        buttons: [
          { id: 'again', label: T.rideAgain, variant: 'green', testid: 'table-ride-again' },
          { id: 'done', label: T.rideDone, variant: 'stone', testid: 'table-ride-done' },
        ],
      });
      if (!env.alive()) return;
      refresh({ fly: true });
      if (choice !== 'again') return;
    }
  }

  // ── first paint: the fly-in of what is new, the first ready row picked ──
  refresh({ fly: true });
  const first = readOnly ? undefined : view.readyRows[0];
  if (first !== undefined) {
    sel = { row: first, cell: null };
    paintSelection();
    renderCard();
  }
}

export const mathTableScreen = defineScreen({
  name: 'math-table',
  fullscreen: true,
  build(env) {
    build(env);
  },
});
