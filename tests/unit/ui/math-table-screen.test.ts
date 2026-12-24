// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../src/app/contracts';
import { cellFact, TABLE, tableView } from '../../../src/core/fact-table';
import { todayKey } from '../../../src/core/state';
import type { FactItemId, MathExerciseSpec, MathOutcome, TableSpec } from '../../../src/core/types';
import { MATH_TABLE_SCREEN as T } from '../../../src/i18n/math/table-screen';
import { TABLE_GRID, gridWidthPx, mathTableScreen } from '../../../src/ui/screens/math-table';
import type { Screen } from '../../../src/app/contracts';
import { makeHarness, NOW, setProgress } from './math-harness';
import type { Harness } from './math-harness';

const cat = () => makeHarness().ctx.math.catalog();
const rowFacts = (row: number): FactItemId[] =>
  Array.from({ length: 9 }, (_, i) => cellFact(row, i + 2) as FactItemId);

function learnRow(h: Harness, row: number, level = 2): void {
  for (const f of rowFacts(row)) setProgress(h.state(), f, level);
}

interface Mounted { root: HTMLElement; screen: Screen; h: Harness }
let mounted: Mounted | null = null;

async function open(h: Harness, params: Record<string, string> = {}): Promise<Mounted> {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const screen = mathTableScreen();
  await screen.mount(root, h.ctx, params);
  mounted = { root, screen, h };
  return mounted;
}
const q = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
const btn = (root: HTMLElement, id: string): HTMLButtonElement => {
  const el = q(root, id);
  if (!el) throw new Error(`missing ${id}`);
  return el as HTMLButtonElement;
};

/** A math host that reports the given per-blank results. */
function scriptParts(h: Harness, results: boolean[][]): { specs: TableSpec[]; opts: unknown[] } {
  const specs: TableSpec[] = [];
  const opts: unknown[] = [];
  let n = 0;
  (h.ctx as { runMath: AppCtx['runMath'] }).runMath = async (spec: MathExerciseSpec, o): Promise<MathOutcome> => {
    opts.push(o);
    if (spec.game !== 'table') {
      return { spec, correct: true, timeMs: 4000, timedOut: false, wrongEntries: 0, revealed: false, helpUsed: false, replayed: false };
    }
    specs.push(spec);
    const parts = results[Math.min(n, results.length - 1)]!.slice(0, spec.blanks.length);
    n += 1;
    return {
      spec, correct: parts.every(Boolean), timeMs: 12_000, timedOut: false, wrongEntries: 0, revealed: false,
      helpUsed: false, replayed: false, partResults: parts,
    };
  };
  return { specs, opts };
}

async function waitFor(fn: () => unknown): Promise<void> {
  await vi.waitFor(() => { if (!fn()) throw new Error('not yet'); }, { timeout: 2000, interval: 5 });
}

beforeEach(() => { document.body.replaceChildren(); });
afterEach(() => { mounted?.screen.unmount(); mounted = null; });

// ───────────────────────── the board ─────────────────────────

describe('math-table screen: the board', () => {
  it('draws an 11 x 11 grid: corner, headers 1..10 left to right, 100 cells in row-major order', async () => {
    const h = makeHarness({ island: 'math' });
    const { root } = await open(h);
    const grid = q(root, 'table-grid') as HTMLElement;
    expect(grid.getAttribute('dir')).toBe('ltr');
    expect(grid.children.length).toBe(121);
    const colHeads = Array.from(grid.querySelectorAll('[data-testid^="table-col-"]')).map((e) => e.textContent);
    expect(colHeads).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    const rowHeads = Array.from(grid.querySelectorAll('[data-testid^="table-row-"]')).map((e) => e.textContent);
    expect(rowHeads).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    const cells = Array.from(grid.querySelectorAll('[data-testid^="table-cell-"]'));
    expect(cells).toHaveLength(100);
    expect(cells[0]!.getAttribute('data-testid')).toBe('table-cell-1-1');
    expect(cells[1]!.getAttribute('data-testid')).toBe('table-cell-1-2');
    expect(cells[10]!.getAttribute('data-testid')).toBe('table-cell-2-1');
    expect(cells[99]!.getAttribute('data-testid')).toBe('table-cell-10-10');
  });

  it('fits 360 px: 11 cells of 28 px and 2 px gaps are narrower than the screen content (360 - 2 x 12)', () => {
    expect(TABLE_GRID).toMatchObject({ cell: 28, gap: 2, count: 11 });
    expect(gridWidthPx()).toBe(11 * 28 + 10 * 2);
    expect(gridWidthPx()).toBeLessThanOrEqual(360 - 24);
    const css = readFileSync('src/ui/screens/math-table.css', 'utf8');
    expect(css).toMatch(/--mtb-cell:\s*28px/);
    expect(css).toMatch(/--mtb-gap:\s*2px/);
    expect(css).toMatch(/repeat\(11,\s*var\(--mtb-cell\)\)/);
    expect(css).toMatch(/max-inline-size:\s*100%/);
  });

  it('uses logical CSS properties only', () => {
    const css = readFileSync('src/ui/screens/math-table.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/(^|[\s;{])(left|right|margin-left|margin-right|padding-left|padding-right|border-left|border-right|text-align:\s*(left|right))\s*[:]/m);
    expect(css).not.toMatch(/(^|[\s;{])(min-|max-)?(width|height)\s*:/);
  });

  it('shows the tiers of the facts as data-tier and the numbers of stone cells', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    setProgress(h.state(), 'f-6x7', 2);
    setProgress(h.state(), 'f-3x4', 1, { box: 1 });
    const { root } = await open(h);
    const c67 = q(root, 'table-cell-6-7') as HTMLElement;
    expect(c67.getAttribute('data-tier')).toBe('2');
    expect(c67.textContent).toBe('42');
    // the mirror twin lights together
    const c76 = q(root, 'table-cell-7-6') as HTMLElement;
    expect(c76.getAttribute('data-tier')).toBe('2');
    expect(c76.textContent).toBe('42');
    // a shard shows no product, an unseen cell is dark
    expect((q(root, 'table-cell-3-4') as HTMLElement).getAttribute('data-tier')).toBe('1');
    expect((q(root, 'table-cell-3-4') as HTMLElement).textContent).toBe('');
    expect((q(root, 'table-cell-9-9') as HTMLElement).getAttribute('data-tier')).toBe('0');
    // the foundation is given for free
    expect((q(root, 'table-cell-1-7') as HTMLElement).getAttribute('data-tier')).toBe('2');
    expect((q(root, 'table-cell-1-7') as HTMLElement).getAttribute('data-foundation')).toBe('1');
  });

  it('shows the tier counts, the progress and the crafted-row ticks', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1, 2];
    setProgress(h.state(), 'f-6x7', 2);
    setProgress(h.state(), 'f-3x3', 3, { box: 2 });
    setProgress(h.state(), 'f-4x4', 4, { box: 4 });
    const { root } = await open(h);
    const v = tableView(h.state(), cat());
    expect(q(root, 'table-progress')!.getAttribute('data-lit')).toBe(String(v.lit));
    expect(q(root, 'table-count-stone')!.textContent).toContain(String(v.counts.stone));
    expect(q(root, 'table-count-iron')!.textContent).toContain(String(v.counts.iron));
    expect(q(root, 'table-count-gold')!.textContent).toContain(String(v.counts.gold));
    expect(v.counts.iron).toBeGreaterThan(0);
    expect(v.counts.gold).toBeGreaterThan(0);
    expect(q(root, 'table-tick-1')!.getAttribute('data-done')).toBe('1');
    expect(q(root, 'table-tick-2')!.getAttribute('data-done')).toBe('1');
    expect(q(root, 'table-tick-3')!.getAttribute('data-done')).toBe('0');
  });

  it('marks a cracked block and shows the repair chip', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.bestTier['f-6x7'] = 2;
    setProgress(h.state(), 'f-6x7', 1);
    const { root } = await open(h);
    expect((q(root, 'table-cell-6-7') as HTMLElement).getAttribute('data-cracked')).toBe('1');
    expect((q(root, 'table-cell-7-6') as HTMLElement).getAttribute('data-cracked')).toBe('1');
    expect(q(root, 'table-cracked')!.textContent).toContain(T.crackedChip(1));
  });

  it('has no focusable text input, every interactive element has a data-testid, and no Latin letters in the text', async () => {
    const h = makeHarness({ island: 'math' });
    learnRow(h, 5);
    h.state().table.foundationGiven = true;
    const { root } = await open(h);
    expect(root.querySelectorAll('input, textarea, select, [contenteditable]').length).toBe(0);
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML).toBeTruthy();
    const texts = [root.textContent ?? '', ...Array.from(root.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label') ?? '')];
    expect(texts.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
  });
});

// ───────────────────────── rows: ready / waiting ─────────────────────────

describe('math-table screen: rows', () => {
  it('a ready row has an enabled craft button; a row that is not ready has a disabled one', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    learnRow(h, 5);
    const { root } = await open(h);
    expect(q(root, 'table-row-5')!.getAttribute('data-state')).toBe('ready');
    btn(root, 'table-row-5').click();
    expect(btn(root, 'table-craft').disabled).toBe(false);
    expect(q(root, 'table-row-state')!.textContent).toBe(T.rowState.ready);
    btn(root, 'table-row-7').click();
    expect(q(root, 'table-row-7')!.getAttribute('data-state')).toBe('needs');
    expect(btn(root, 'table-craft').disabled).toBe(true);
    // 7 × 5 is the twin of 5 × 7, which row 5 just made a stone: 8 of the 9 blocks are missing
    expect(q(root, 'table-row-state')!.textContent).toBe(T.rowState.needs(8));
  });

  it('opens with the first ready row selected', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    learnRow(h, 3);
    learnRow(h, 5);
    const { root } = await open(h);
    expect(q(root, 'table-card')!.getAttribute('data-row')).toBe('3');
    expect(btn(root, 'table-craft').disabled).toBe(false);
  });

  it('a row that failed twice waits: disabled craft button and the waiting line, also after a reload', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    learnRow(h, 5);
    h.state().table.rowFails[5] = TABLE.maxRowFails;
    const first = await open(h);
    expect(q(first.root, 'table-row-5')!.getAttribute('data-state')).toBe('waits');
    btn(first.root, 'table-row-5').click();
    expect(btn(first.root, 'table-craft').disabled).toBe(true);
    expect(q(first.root, 'table-row-state')!.textContent).toBe(T.rowState.waits);
    first.screen.unmount();
    // a second mount (a reload) reads the same save
    const again = await open(h);
    btn(again.root, 'table-row-5').click();
    expect(btn(again.root, 'table-craft').disabled).toBe(true);
  });

  it('a crafted row shows no craft button; row 1 is a gift without actions to craft or ride', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1, 4];
    learnRow(h, 4);
    const { root } = await open(h);
    btn(root, 'table-row-4').click();
    expect(q(root, 'table-craft')).toBeNull();
    expect(q(root, 'table-ride')).not.toBeNull();
    expect(q(root, 'table-row-state')!.textContent).toBe(T.rowState.crafted);
    btn(root, 'table-row-1').click();
    expect(q(root, 'table-craft')).toBeNull();
    expect(q(root, 'table-ride')).toBeNull();
    expect(q(root, 'table-row-state')!.textContent).toBe(T.rowState.gift);
  });

  it('a tapped cell shows the zoom card: the fact with ? for an unknown one, the product for a learned one', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    setProgress(h.state(), 'f-6x7', 2);
    const { root } = await open(h);
    btn(root, 'table-cell-6-7').click();
    const fact = q(root, 'table-zoom-fact')!;
    expect(fact.getAttribute('dir')).toBe('ltr');
    expect(fact.textContent).toBe('6 × 7 = 42');
    expect(q(root, 'table-cell-7-6')!.classList.contains('mtb-twin')).toBe(true);
    btn(root, 'table-cell-8-9').click();
    expect(q(root, 'table-zoom-fact')!.textContent).toBe('8 × 9 = ?');
    expect(q(root, 'table-zoom-tier')!.getAttribute('data-tier')).toBe('0');
  });
});

// ───────────────────────── read-only ─────────────────────────

describe('math-table screen: the parents read-only view', () => {
  it('hides every action and writes nothing to the save', async () => {
    const h = makeHarness({ island: 'math' });
    learnRow(h, 5);
    h.state().table.rowsCrafted = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted.push(1);
    h.state().table.bestTier['f-6x7'] = 2;
    const before = JSON.stringify(h.state().table);
    const { root } = await open(h, { readOnly: '1' });
    btn(root, 'table-row-5').click();
    btn(root, 'table-cell-6-7').click();
    for (const id of ['table-craft', 'table-ride', 'table-window']) expect(q(root, id), id).toBeNull();
    expect(q(root, 'table-readonly')).not.toBeNull();
    expect(root.querySelector('[data-readonly="1"]')).not.toBeNull();
    expect(JSON.stringify(h.state().table)).toBe(before);
  });

  it('does not give the foundation, does not mark the fly-in as seen, and has no fly-in', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.bestTier['f-6x7'] = 2;
    const { root } = await open(h, { readOnly: '1' });
    expect(h.state().table.foundationGiven).toBe(false);
    expect(h.state().table.shownTier['f-6x7']).toBeUndefined();
    expect(root.querySelectorAll('[data-fresh="1"]').length).toBe(0);
    expect(h.sfx).not.toContain('block-land');
  });

  it('back goes through the router history', async () => {
    const h = makeHarness({ island: 'math' });
    const back = vi.fn(async () => undefined);
    (h.ctx.router as { back: () => Promise<void> }).back = back;
    const { root } = await open(h, { readOnly: '1' });
    btn(root, 'back').click();
    expect(back).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── the fly-in ─────────────────────────

describe('math-table screen: the fly-in', () => {
  it('flies in the blocks whose best tier is above shownTier, and only those', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    h.state().table.bestTier['f-6x7'] = 2; // never shown
    h.state().table.bestTier['f-3x4'] = 2;
    h.state().table.shownTier['f-3x4'] = 2; // already seen
    h.state().table.bestTier['f-5x5'] = 3;
    h.state().table.shownTier['f-5x5'] = 2; // upgraded since
    const { root } = await open(h);
    const fresh = (id: string) => q(root, id)!.getAttribute('data-fresh');
    expect(fresh('table-cell-6-7')).toBe('1');
    expect(fresh('table-cell-7-6')).toBe('1');
    expect(fresh('table-cell-3-4')).toBe('0');
    expect(fresh('table-cell-4-3')).toBe('0');
    expect(fresh('table-cell-5-5')).toBe('1');
    expect(fresh('table-cell-9-9')).toBe('0');
  });

  it('marks the blocks as seen when it starts, so a reload does not repeat it', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.bestTier['f-6x7'] = 2;
    h.state().table.bestTier['f-5x5'] = 3;
    h.state().table.shownTier['f-5x5'] = 2;
    const first = await open(h);
    expect(h.state().table.shownTier['f-6x7']).toBe(2);
    expect(h.state().table.shownTier['f-5x5']).toBe(3);
    first.screen.unmount();
    const again = await open(h);
    expect(again.root.querySelectorAll('[data-fresh="1"]').length).toBe(0);
  });

  it('plays 80 ms apart, never longer than 2 s in all (a twin lands a beat later)', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.bestTier['f-6x7'] = 2;
    h.state().table.bestTier['f-2x2'] = 2;
    const { root } = await open(h);
    const delay = (id: string) => Number(q(root, id)!.style.getPropertyValue('--mtb-delay').replace('ms', ''));
    const a = delay('table-cell-2-2');
    const b = delay('table-cell-6-7');
    expect(b - a).toBe(80);
    expect(delay('table-cell-7-6')).toBeGreaterThan(b);

    // many new blocks: squeezed under the 2 s cap
    const h2 = makeHarness({ island: 'math' });
    h2.state().table.foundationGiven = true;
    for (let r = 2; r <= 9; r++) for (let c = r; c <= 9; c++) h2.state().table.bestTier[cellFact(r, c) as FactItemId] = 2;
    const many = await open(h2);
    const delays = Array.from(many.root.querySelectorAll('[data-fresh="1"]'))
      .map((e) => Number((e as HTMLElement).style.getPropertyValue('--mtb-delay').replace('ms', '')));
    expect(delays.length).toBeGreaterThan(60);
    expect(Math.max(...delays)).toBeLessThanOrEqual(2000);
  });

  it('first visit: gives the foundation (row 1 crafted) and flies it in; the foundation is idempotent', async () => {
    const h = makeHarness({ island: 'math' });
    const first = await open(h);
    expect(h.state().table.foundationGiven).toBe(true);
    expect(h.state().table.rowsCrafted).toContain(1);
    expect(first.root.querySelectorAll('[data-foundation="1"][data-fresh="1"]').length).toBe(19);
    expect(h.toasts).toContain(T.foundation);
    first.screen.unmount();
    const again = await open(h);
    expect(again.root.querySelectorAll('[data-fresh="1"]').length).toBe(0);
    expect(h.toasts.filter((t) => t === T.foundation)).toHaveLength(1);
  });

  it('lifts best tiers from progress on open (the welcome-back fly-in of an existing child)', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    setProgress(h.state(), 'f-6x7', 2);
    const { root } = await open(h);
    expect(h.state().table.bestTier['f-6x7']).toBe(2);
    expect(q(root, 'table-cell-6-7')!.getAttribute('data-fresh')).toBe('1');
  });
});

// ───────────────────────── crafting a row ─────────────────────────

describe('math-table screen: the row challenge', () => {
  it('crafts a row at 2 of 3: lamps and an emerald, the blanks are practices of their facts', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    const run = scriptParts(h, [[true, true, false]]);
    const { root } = await open(h);
    const emeralds = h.state().inventory.emerald ?? 0;
    const seenBefore = Object.fromEntries(rowFacts(5).map((f) => [f, h.state().progress[f]!.seen]));
    btn(root, 'table-craft').click();
    await waitFor(() => q(root, 'table-pass'));
    expect(run.specs).toHaveLength(1);
    const spec = run.specs[0]!;
    expect(spec.form).toBe('row');
    expect(spec.rows).toEqual([5]);
    expect(spec.blanks).toHaveLength(TABLE.rowBlanks);
    expect(run.opts[0]).toMatchObject({ context: 'crafting', heartsAtStake: false, timer: null });
    expect(h.state().table.rowsCrafted).toContain(5);
    expect(h.state().inventory['number-lamp']).toBe(10);
    expect(h.state().inventory.emerald).toBe(emeralds + 1);
    // each blank was practised once
    for (const [r, c] of spec.blanks) {
      const f = cellFact(r, c) as FactItemId;
      expect(h.state().progress[f]!.seen, f).toBe(seenBefore[f]! + 1);
    }
    expect(h.sfx).toContain('row-fuse');
    btn(root, 'table-pass-ok').click();
    await waitFor(() => !q(root, 'table-pass'));
    expect(q(root, 'table-row-5')!.getAttribute('data-state')).toBe('crafted');
    expect(q(root, 'table-craft')).toBeNull();
    expect(q(root, 'table-tick-5')!.getAttribute('data-done')).toBe('1');
  });

  it('a first fail offers an immediate retry, a second fail makes the row wait', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    const run = scriptParts(h, [[true, false, false]]);
    const { root } = await open(h);
    btn(root, 'table-craft').click();
    await waitFor(() => q(root, 'table-retry'));
    expect(h.state().table.rowFails[5]).toBe(1);
    expect(h.state().table.rowsCrafted).not.toContain(5);
    btn(root, 'table-retry-go').click();
    await waitFor(() => q(root, 'table-waits'));
    expect(run.specs).toHaveLength(2);
    expect(h.state().table.rowFails[5]).toBe(TABLE.maxRowFails);
    btn(root, 'table-waits-ok').click();
    await waitFor(() => !q(root, 'table-waits'));
    expect(q(root, 'table-row-5')!.getAttribute('data-state')).toBe('waits');
    btn(root, 'table-row-5').click();
    expect(btn(root, 'table-craft').disabled).toBe(true);
    expect(h.state().inventory['number-lamp'] ?? 0).toBe(0);
  });

  it('"later" after a first fail leaves the row ready to try again', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    scriptParts(h, [[false, false, false]]);
    const { root } = await open(h);
    btn(root, 'table-craft').click();
    await waitFor(() => q(root, 'table-retry'));
    btn(root, 'table-retry-later').click();
    await waitFor(() => !q(root, 'table-retry'));
    expect(h.state().table.rowFails[5]).toBe(1);
    expect(btn(root, 'table-craft').disabled).toBe(false);
  });

  it('a missed blank demotes its fact and the cell shows a crack afterwards', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    const run = scriptParts(h, [[true, true, false]]);
    const { root } = await open(h);
    btn(root, 'table-craft').click();
    await waitFor(() => q(root, 'table-pass'));
    const [r, c] = run.specs[0]!.blanks[2]!;
    const f = cellFact(r, c) as FactItemId;
    expect(h.state().progress[f]!.level).toBeLessThan(2);
    btn(root, 'table-pass-ok').click();
    await waitFor(() => !q(root, 'table-pass'));
    expect(q(root, `table-cell-${r}-${c}`)!.getAttribute('data-cracked')).toBe('1');
    expect(q(root, 'table-cracked')).not.toBeNull();
  });

  it('a host that reports no parts counts the whole result for every blank', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    const { root } = await open(h);
    btn(root, 'table-craft').click(); // the default harness answers right, without partResults
    await waitFor(() => q(root, 'table-pass'));
    expect(h.state().table.rowsCrafted).toContain(5);
  });
});

// ───────────────────────── the final window ─────────────────────────

describe('math-table screen: the final window', () => {
  function allRows(h: Harness): void {
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (let r = 2; r <= 10; r++) learnRow(h, r);
  }

  it('is hidden until every row is crafted, then offers the window', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1, 2];
    const a = await open(h);
    expect(q(a.root, 'table-window')).toBeNull();
    a.screen.unmount();
    const h2 = makeHarness({ island: 'math' });
    allRows(h2);
    const b = await open(h2);
    expect(btn(b.root, 'table-window').disabled).toBe(false);
  });

  it('3 of 4 completes the table: skin, emeralds, the complete chip', async () => {
    const h = makeHarness({ island: 'math' });
    allRows(h);
    const run = scriptParts(h, [[true, true, true, false]]);
    const { root } = await open(h);
    const emeralds = h.state().inventory.emerald ?? 0;
    btn(root, 'table-window').click();
    await waitFor(() => q(root, 'table-complete'));
    expect(run.specs[0]!.form).toBe('window');
    expect(run.specs[0]!.blanks).toHaveLength(TABLE.windowBlanks);
    expect(h.state().table.complete).toBe(true);
    expect(h.state().skins).toContain('table-master');
    expect(h.state().inventory.emerald).toBe(emeralds + 3);
    btn(root, 'table-complete-ok').click();
    await waitFor(() => !q(root, 'table-complete'));
    expect(q(root, 'table-window')).toBeNull();
    expect(q(root, 'table-complete-chip')).not.toBeNull();
  });

  it('2 of 4 fails without a limit: the window can be tried again', async () => {
    const h = makeHarness({ island: 'math' });
    allRows(h);
    scriptParts(h, [[true, true, false, false]]);
    const { root } = await open(h);
    btn(root, 'table-window').click();
    await waitFor(() => q(root, 'table-window-fail'));
    expect(h.state().table.complete).toBe(false);
    btn(root, 'table-window-fail-ok').click();
    await waitFor(() => !q(root, 'table-window-fail'));
    expect(btn(root, 'table-window').disabled).toBe(false);
  });
});

// ───────────────────────── row rides ─────────────────────────

describe('math-table screen: the row ride', () => {
  async function ride(h: Harness, row: number): Promise<HTMLElement> {
    const { root } = await open(h);
    btn(root, `table-row-${row}`).click();
    btn(root, 'table-ride').click();
    await waitFor(() => q(root, 'table-ride-summary'));
    return root;
  }

  it('plays 6 facts of the row untimed with hearts not at stake, and records each one', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    const root = await ride(h, 5);
    expect(h.mathRuns).toHaveLength(TABLE.rideSize);
    for (const run of h.mathRuns) {
      expect(run.opts.heartsAtStake).toBe(false);
      expect(run.opts.timer ?? null).toBeNull();
      expect(rowFacts(5)).toContain(run.spec.itemId as FactItemId);
    }
    expect(h.mathRuns.map((m) => m.opts.progress?.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(q(root, 'table-ride-score')!.textContent).toBe(T.rideScore(6, 6));
    expect(h.state().table.ridesToday).toBe(1);
    expect(h.state().table.rideDay).toBe(todayKey(NOW));
    // material drops on the first rides of the day
    expect(q(root, 'drop-row')).not.toBeNull();
  });

  it('the 4th ride of the day pays one stone, celebrates the reviewed cells, and says so briefly', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    h.state().table.rideDay = todayKey(NOW);
    h.state().table.ridesToday = TABLE.rideDropsPerDay;
    learnRow(h, 5);
    const stoneBefore = (h.state().inventory as Record<string, number>).stone ?? 0;
    const root = await ride(h, 5);
    expect((h.state().inventory as Record<string, number>).stone ?? 0).toBe(stoneBefore + TABLE.cappedRideStone);
    expect(q(root, 'drop-row')).not.toBeNull();
    expect(q(root, 'table-ride-nodrops')!.textContent).toBe(T.rideNoDrops);
    expect(T.rideNoDrops.length).toBeLessThan(30);
    const reviewed = new Set(h.mathRuns.map((m) => m.spec.itemId)).size;
    expect(q(root, 'table-ride-reviewed')!.textContent).toBe(T.rideReviewed(reviewed));
    expect(h.state().table.ridesToday).toBe(TABLE.rideDropsPerDay + 1);
    expect(h.state().table.rideDay).toBe(todayKey(NOW));
  });

  it('the row card shows the rides left with materials before the ride starts', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    learnRow(h, 5);
    let { root } = await open(h);
    btn(root, 'table-row-5').click();
    expect(q(root, 'table-rides-left')!.textContent).toBe(T.ridesLeft(TABLE.rideDropsPerDay));
    mounted!.screen.unmount();
    h.state().table.rideDay = todayKey(NOW);
    h.state().table.ridesToday = TABLE.rideDropsPerDay;
    ({ root } = await open(h));
    btn(root, 'table-row-5').click();
    expect(q(root, 'table-rides-left')!.textContent).toBe(T.ridesLeft(0));
    expect(T.ridesLeft(0)).not.toBe(T.ridesLeft(1));
  });

  it('a ride that makes new stones says how many', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    // the row's facts are one answer short of stone: two right answers in a ride seal them
    for (const f of rowFacts(5)) setProgress(h.state(), f, 1, { streak: 1 });
    const litBefore = tableView(h.state(), cat()).lit;
    const root = await ride(h, 5);
    const litAfter = tableView(h.state(), cat()).lit;
    expect(litAfter).toBeGreaterThan(litBefore);
    expect(q(root, 'table-ride-stones')).not.toBeNull();
  });

  it('closing the summary returns to the board, which flies the new blocks in', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.foundationGiven = true;
    h.state().table.rowsCrafted = [1];
    for (const f of rowFacts(5)) setProgress(h.state(), f, 1, { streak: 1 });
    const root = await ride(h, 5);
    btn(root, 'table-ride-done').click();
    await waitFor(() => !q(root, 'table-ride-summary') && root.querySelectorAll('[data-fresh="1"]').length > 0 && h.sfx.includes('block-land'));
    expect(h.sfx).toContain('block-land');
  });
});

// ───────────────────────── strings ─────────────────────────

describe('math-table screen: strings', () => {
  function strings(value: unknown, out: string[] = []): string[] {
    if (typeof value === 'string') out.push(value);
    else if (typeof value === 'function') {
      for (const n of [1, 3]) {
        const r = (value as (...a: unknown[]) => unknown)(n, n + 1, n + 2);
        if (typeof r === 'string') out.push(r);
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
    return out;
  }

  it('are Hebrew only (digits and math signs allowed), non-empty, and no spaced expression', () => {
    const all = strings(T);
    expect(all.length).toBeGreaterThan(60);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() === '')).toEqual([]);
    // "6 × 7" and "62 / 100" are built in the code inside a dir="ltr" box, never inside a string
    expect(all.filter((s) => /\d\s*[×/=]\s*\d/.test(s))).toEqual([]);
  });

  it('the screen no longer shows the stub text', async () => {
    const h = makeHarness({ island: 'math' });
    const { root } = await open(h);
    expect(q(root, 'math-table-soon')).toBeNull();
    expect(readFileSync('src/ui/screens/math-table.ts', 'utf8')).not.toContain('PLACEHOLDER');
    expect(readFileSync('src/ui/screens/math-table.ts', 'utf8')).not.toContain("i18n/math/table'");
  });
});
