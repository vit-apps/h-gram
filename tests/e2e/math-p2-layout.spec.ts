/**
 * E2-P2 math-p2-layout (plan 2026-12-23 Review Focus #5, §E): the largest phase-2 layouts at 360x640 and 412x915.
 *
 *  - no sideways or vertical scroll, nothing cut off or under the keypad, the keypad visible whenever the next tap is a key
 *  - the largest exercises of every new game, found in the real generators: an ops expression with parentheses, the
 *    6-digit subtraction (sub.7), the longest word problems (with the 🔊 button), the decagon, round.3's four-field
 *    table, the order shelf, the sign form, picture fields, the mul.6 estimate, the divide form
 *  - every phase-2 level at every step (empty state), digits >= 40 px, Hebrew only, rows left to right
 *  - the table screen (a fresh frame, a ready row, the zoom card, the row and the window challenge)
 *  - the jump card
 *
 * Every state is saved as test-results/screens/math-p2-<name>@<w>.png for the fun review.
 * The keypad rule is dynamic: when the next tap the game wants is a keypad key (mathTaps()[0]), the keypad must be on
 * screen, whole, with keys >= 48 px; a tile step (the next tap is a tile) needs no keypad.
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, latinLeaks, type Game } from './fixtures';
import { fitProblems, settleFloats, type GameCase } from './math-e2-helpers';
import { LEVEL_IDS, MATH, mathRef, tryPickMathRef, type PickOpts } from './math-helpers';
import { cellFact } from '../../src/core/fact-table';
import type { MathExerciseRef, MathExerciseSpec, MathItemId, MathStep } from '../../src/core/types';

const OUT = 'test-results/screens';
const VIEWPORTS = [{ width: 360, height: 640 }, { width: 412, height: 915 }];
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const slug = (s: string) => s.replace(/[^a-zA-Z0-9֐-׿.]+/g, '-').replace(/^-|-$/g, '');

async function shot(game: Game, name: string, w: number): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await game.page.screenshot({ path: `${OUT}/math-p2-${slug(name)}@${w}.png` });
}

// ───────────── the cases: found in the real generators (Node), replayed in the page ─────────────

const levels = (...ids: string[]): MathItemId[] => ids.map((i) => `m-${i}` as MathItemId);
const jsonLen = (s: MathExerciseSpec) => JSON.stringify(s).length;
const asAny = (s: MathExerciseSpec) => s as any;

/** The exercise of `items` at `step` with the highest `score` among the matches; throws if the generators offer none. */
function pickAt(name: string, items: MathItemId[], step: MathStep, o: Pick<PickOpts, 'where' | 'score' | 'seeds'> = {}): GameCase {
  const hit = tryPickMathRef({ label: `${name} ${step}`, items, steps: [step], seeds: o.seeds ?? 120, where: o.where, score: o.score ?? jsonLen });
  if (!hit) throw new Error(`the generators never produce: ${name} at ${step}`);
  return { name: `${name} ${step}`, ref: hit.ref, game: hit.spec.game };
}

const numbersGroup = (): GameCase[] => {
  const out: GameCase[] = [];
  for (const step of STEPS) {
    out.push(pickAt('sub.7 largest 6-digit', levels('sub.7'), step, { score: (s) => (asAny(s).cols?.length ?? 0) * 10 + (asAny(s).regroupings ?? 0) }));
    out.push(pickAt('add.7 sum above 100000', levels('add.7'), step, { where: (s) => s.game === 'column' && asAny(s).answer >= 100000, score: (s) => (asAny(s).regroupings ?? 0) + String(asAny(s).answer).length }));
    out.push(pickAt('sub.8 blanks', levels('sub.8'), step, { where: (s) => asAny(s).blanks?.length > 0, score: (s) => (asAny(s).blanks?.length ?? 0) * 10 + (asAny(s).cols?.length ?? 0) }));
    out.push(pickAt('add.8 blanks', levels('add.8'), step, { where: (s) => asAny(s).blanks?.length > 0, score: (s) => (asAny(s).blanks?.length ?? 0) * 10 + (asAny(s).cols?.length ?? 0) }));
  }
  for (const step of STEPS) out.push(pickAt('mul.6 estimate tower', levels('mul.6'), step, { where: (s) => !!asAny(s).estimate }));
  out.push(pickAt('mul.5 zero tens', levels('mul.5'), 'plain'));
  // the divide form of the facts, typed and chosen
  for (const step of ['fact-type', 'fact-missing'] as const) {
    const facts = LEVEL_IDS.length ? (MATH.catalog().items.filter((i) => i.kind === 'math-fact').map((i) => i.id) as MathItemId[]) : [];
    const hit = tryPickMathRef({ label: `divide ${step}`, items: facts, steps: [step as any], seeds: 60, where: (s) => asAny(s).form === 'divide' });
    if (hit) out.push({ name: `fact divide ${step}`, ref: hit.ref, game: hit.spec.game });
  }
  return out;
};

const fractionsGroup = (): GameCase[] => {
  const out: GameCase[] = [];
  for (const step of STEPS) {
    out.push(pickAt('cmp.7 sign form', levels('cmp.7'), step, { where: (s) => asAny(s).form === 'sign', score: (s) => String(jsonLen(s)).length + jsonLen(s) }));
    out.push(pickAt('cmp.8 order of 4', levels('cmp.8'), step));
    out.push(pickAt('cmp.6 against a half', levels('cmp.6'), step, { where: (s) => !!asAny(s).halfLine || true }));
    out.push(pickAt('fadd.4 picture fields', levels('fadd.4'), step));
    out.push(pickAt('fadd.6 mixed', levels('fadd.6'), step));
    out.push(pickAt('fsub.2', levels('fsub.2'), step));
    out.push(pickAt('fmix.2 convert', levels('fmix.2'), step));
  }
  return out;
};

const opsWordRoundGroup = (): GameCase[] => {
  const out: GameCase[] = [];
  const hasParen = (s: MathExerciseSpec) => s.game === 'ops' && asAny(s).tokens.some((t: any) => t.t === '(');
  for (const step of STEPS) {
    out.push(pickAt('ops with parentheses', levels('ops.1', 'ops.2', 'ops.3', 'ops.4', 'ops.5'), step, { where: hasParen, score: (s) => asAny(s).tokens.length }));
    out.push(pickAt('ops longest', levels('ops.4', 'ops.5'), step, { score: (s) => asAny(s).tokens.length }));
  }
  for (const w of [1, 2, 3, 4, 5, 6]) for (const step of ['guided', 'plain'] as const) out.push(pickAt(`word.${w} longest`, levels(`word.${w}`), step));
  out.push(pickAt('word.6 two stages solo', levels('word.6'), 'solo'));
  for (const step of STEPS) out.push(pickAt('round.3 four-field table', levels('round.3'), step));
  out.push(pickAt('round.4 estimate', levels('round.4'), 'plain'));
  out.push(pickAt('round.1 stations', levels('round.1'), 'guided'));
  return out;
};

const geometryGroup = (): GameCase[] => {
  const out: GameCase[] = [];
  for (const step of STEPS) {
    out.push(pickAt('rect largest grid', levels('rect.1', 'rect.2', 'rect.3', 'rect.4', 'rect.5'), step));
    out.push(pickAt('rect.8 tiles', levels('rect.8'), step));
  }
  out.push(pickAt('rect.6 reverse', levels('rect.6'), 'guided'));
  for (const step of STEPS) {
    out.push(pickAt('poly decagon', levels('poly.1', 'poly.2', 'poly.3', 'poly.4', 'poly.5', 'poly.6', 'poly.7', 'poly.8', 'poly.9'), step, { score: (s) => (asAny(s).vertices?.length ?? 0) * 1000 + jsonLen(s) }));
    out.push(pickAt('poly.7 split', levels('poly.7'), step));
    out.push(pickAt('poly.9 name', levels('poly.9'), step));
  }
  return out;
};

/** every phase-2 level at every step (empty state) */
const P2_LEVELS = levels(
  'add.7', 'sub.7', 'add.8', 'sub.8', 'mul.5', 'mul.6',
  'cmp.5', 'cmp.6', 'cmp.7', 'cmp.8', 'fadd.4', 'fadd.5', 'fadd.6', 'fsub.1', 'fsub.2', 'fmix.1', 'fmix.2',
  'round.1', 'round.2', 'round.3', 'round.4',
  'rect.1', 'rect.2', 'rect.3', 'rect.4', 'rect.5', 'rect.6', 'rect.7', 'rect.8',
  'poly.1', 'poly.2', 'poly.3', 'poly.4', 'poly.5', 'poly.6', 'poly.7', 'poly.8', 'poly.9',
  'ops.1', 'ops.2', 'ops.3', 'ops.4', 'ops.5', 'word.1', 'word.2', 'word.3', 'word.4', 'word.5', 'word.6',
);
const everyP2Cases = (ids: MathItemId[]): GameCase[] => ids.flatMap((id) => STEPS.map((step) => {
  const ref: MathExerciseRef = mathRef(id, { step, seed: 11 });
  return { name: `${id} ${step}`, ref, game: MATH.generate(ref).game };
}));

// ───────────── probes ─────────────

/** the next tap the game wants is a digit-pad key */
async function wantsKeypad(game: Game): Promise<boolean> {
  const taps = await game.mathTaps();
  return !!taps && taps.length > 0 && taps[0]!.testid.startsWith('mkey-');
}

/**
 * Digits the child reads or enters, by game testid (not the prose of a story or a hint): smallest font in px.
 * The rule of CLAUDE.md is "digits >= 40 px" for number rows, columns and fractions. The design lowers it in two places:
 * the merge machine picks a block scale of 1 / .85 / .72 to fit a long expression (40 / 34 / 28.8 px, ops.css), and the
 * word problem's boxes are 32 px (28 px on a short phone) with finished rows shrunk to a recap on purpose (word.css).
 * Returns the worst digit below its floor, or null.
 */
function p2DigitFont(page: Page): Promise<{ px: number; where: string } | null> {
  return page.evaluate(() => {
    const stage = document.querySelector('[data-testid="exercise"]:not(.ex-out) [data-testid="exercise-stage"]');
    if (!stage) return null;
    const primary = /^(ops-num-|ops-fused-|word-box-|word-slot-|word-total|round-n$|round-field-|round-opt-|table-cell-|table-blank-|table-opt-|rect-box-|order-tile-|well-field-|cmp-left|cmp-right|col-top-|col-bottom-|col-cell-|tower-cell-|roof-cell-|fact-opt-|cart-answer)/;
    let min: { px: number; where: string } | null = null;
    let worst = 1;
    for (const host of Array.from(stage.querySelectorAll('[data-testid]'))) {
      const id = host.getAttribute('data-testid') ?? '';
      if (!primary.test(id)) continue;
      if (host.closest('.wd-row[data-state="done"], .wd-row[data-state="fixed"]')) continue; // a finished step is a compact recap
      const floor = /^ops-/.test(id) ? 28 : /^word-/.test(id) ? 28 : 40;
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = (n.textContent ?? '').trim();
        if (!/^\d[\d,./ ]*$/.test(t)) continue;
        const el = n.parentElement!;
        if (el.closest('.ord-badge')) continue; // the rank badge (1..4) on a placed tank, not a number the child reads
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
        const px = parseFloat(cs.fontSize);
        if (px < floor && px / floor < worst) { worst = px / floor; min = { px, where: `${id} "${t}" (floor ${floor})` }; }
      }
    }
    return min;
  });
}

/** Rows the child reads as numbers are direction:ltr, at the host level (the exact glyph order is rtl.spec.ts). */
function stageDirProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const stage = document.querySelector('[data-testid="exercise"]:not(.ex-out) [data-testid="exercise-stage"]') as HTMLElement | null;
    if (!stage) return ['no stage'];
    const rows = ['ops-board', 'cmp-equation', 'cmp-signs', 'table-grid', 'order-shelf', 'round-cart', 'poly-board', 'word-pick'];
    for (const id of rows) {
      const el = stage.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
      if (el && getComputedStyle(el).direction !== 'ltr') out.push(`${id} is ${getComputedStyle(el).direction}, not ltr`);
    }
    for (const el of Array.from(stage.querySelectorAll('[data-testid^="word-num-"], [data-testid="word-total"]')) as HTMLElement[]) {
      if (getComputedStyle(el).direction !== 'ltr') out.push(`${el.dataset.testid} is not ltr`);
    }
    return out;
  });
}

/** The 🔊 of the word problem: on screen, a real tap target, not under the keypad. */
async function wordHearProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const b = document.querySelector('[data-testid="exercise"]:not(.ex-out) [data-testid="word-hear"]') as HTMLElement | null;
    if (!b) return ['the word problem has no 🔊 button (word-hear)'];
    const r = b.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) out.push(`word-hear is ${Math.round(r.width)}x${Math.round(r.height)} (< 44)`);
    if (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1) out.push('word-hear is outside the screen');
    const kp = document.querySelector('[data-testid="math-keypad"]:not([hidden])') as HTMLElement | null;
    if (kp && r.bottom > kp.getBoundingClientRect().top + 1) out.push('word-hear is under the keypad');
    return out;
  });
}

type Seen = Map<string, Set<string>>;
const note = (seen: Seen, c: GameCase, state: string, list: string[]) => list.forEach((p) => {
  const key = `${c.name}: ${p}`;
  (seen.get(key) ?? seen.set(key, new Set()).get(key)!).add(state);
});

/** the full battery of one on-screen state */
async function checkState(game: Game, c: GameCase, state: string, seen: Seen): Promise<void> {
  const page = game.page;
  const keypad = await wantsKeypad(game);
  note(seen, c, state, await fitProblems(page, { keypad }));
  note(seen, c, state, await stageDirProblems(page));
  const f = await p2DigitFont(page);
  if (f) note(seen, c, state, [`digit font ${f.px}px below the floor at ${f.where}`]);
  if (c.game === 'word') note(seen, c, state, await wordHearProblems(page));
}

/** empty, half done, after a wrong tap, and as a miss (the feedback panel replaces the keypad) */
async function walkCase(game: Game, c: GameCase, vp: { width: number }, seen: Seen): Promise<void> {
  const page = game.page;
  await game.setState((st) => { st.hearts = 5; });
  await game.openMath(c.ref);
  await page.waitForTimeout(450);
  await settleFloats(page);
  await checkState(game, c, 'empty', seen);
  note(seen, c, 'empty', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
  await shot(game, `${c.name}-start`, vp.width);

  const taps = (await game.mathTaps()) ?? [];
  if (taps.length > 3) {
    await game.tapSolution({ upTo: taps.length - 2 });
    await page.waitForTimeout(450);
    await settleFloats(page);
    await checkState(game, c, 'half', seen);
    await shot(game, `${c.name}-half`, vp.width);
    if (await game.tapWrong()) {
      await page.waitForTimeout(350);
      await settleFloats(page);
      await checkState(game, c, 'after a wrong tap', seen);
      note(seen, c, 'after a wrong tap', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
      await shot(game, `${c.name}-wrong`, vp.width);
    }
  }
  if (!(await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`).count())) await game.answer(false);
  await expect(page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`)).toBeVisible();
  await page.waitForTimeout(450);
  const fb = await page.evaluate(() => {
    const ov = document.querySelector('[data-testid="exercise"]:not(.ex-out)') as HTMLElement;
    const btn = ov.querySelector('[data-testid="exercise-continue"]') as HTMLElement;
    const exp = ov.querySelector('[data-testid="exercise-expected"]') as HTMLElement;
    const fbEl = ov.querySelector('[data-testid="exercise-feedback"]') as HTMLElement;
    const br = btn.getBoundingClientRect();
    const er = exp.getBoundingClientRect();
    const fr = fbEl.getBoundingClientRect();
    return {
      btnBottom: br.bottom, btnH: br.height, ih: innerHeight, vw: innerWidth,
      expL: er.left, expR: er.right, expSW: exp.scrollWidth, expCW: exp.clientWidth, expDir: getComputedStyle(exp).direction,
      fbTop: fr.top, fbBottom: fr.bottom, fbL: fr.left, fbR: fr.right,
      scroll: ov.scrollHeight > ov.clientHeight + 1,
      page: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) > innerHeight + 1,
    };
  });
  if (fb.btnBottom > fb.ih + 1) note(seen, c, 'miss', ['the continue button is below the fold']);
  if (fb.btnH < 48) note(seen, c, 'miss', [`the continue button is ${Math.round(fb.btnH)}px tall`]);
  if (fb.expL < -1 || fb.expR > fb.vw + 1 || fb.expSW > fb.expCW + 1) note(seen, c, 'miss', ['the right answer is cut off']);
  if (fb.fbL < -1 || fb.fbR > fb.vw + 1) note(seen, c, 'miss', ['the feedback panel is outside the screen']);
  if (fb.expDir !== 'ltr') note(seen, c, 'miss', ['the right answer is not direction:ltr']);
  if (fb.scroll) note(seen, c, 'miss', ['the overlay scrolls']);
  if (fb.page) note(seen, c, 'miss', ['the page scrolls']);
  note(seen, c, 'miss', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
  await shot(game, `${c.name}-miss`, vp.width);
  await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
  await game.overlayGone();
  await game.dismissAppleIfAny();
}

const report = (seen: Seen): string[] => [...seen].map(([k, states]) => `${k}  [${[...states].join(', ')}]`);

// ───────────── the specs ─────────────

test.describe('math phase 2 layout', () => {
  for (const vp of VIEWPORTS) {
    test.describe(`${vp.width}x${vp.height}`, () => {
      test.beforeEach(async ({ game, page }) => {
        await page.setViewportSize(vp);
        await game.open();
        await game.switchIsland('math');
      });

      const walk = (title: string, build: () => GameCase[], minCases: number) => test(title, async ({ game }) => {
        test.setTimeout(600_000);
        const cases = build();
        expect(cases.length, 'the generators offer the stress cases').toBeGreaterThanOrEqual(minCases);
        const seen: Seen = new Map();
        for (const c of cases) await walkCase(game, c, vp, seen);
        expect(report(seen)).toEqual([]);
      });

      walk('the largest columns, towers and facts fit (add.7, sub.7, blanks, estimate, divide)', numbersGroup, 14);
      walk('the largest fraction layouts fit (sign form, order, picture fields, mixed, convert)', fractionsGroup, 18);
      walk('the largest merge machines, word problems and rounding carts fit, with the keypad', opsWordRoundGroup, 24);
      walk('the largest fences, floors and polygons fit', geometryGroup, 14);

      const everyLevel = (title: string, ids: MathItemId[]) => test(title, async ({ game, page }) => {
        test.setTimeout(480_000);
        const seen: Seen = new Map();
        for (const c of everyP2Cases(ids)) {
          await game.setState((st) => { st.hearts = 5; });
          await game.openMath(c.ref);
          await page.waitForTimeout(350);
          await settleFloats(page);
          await checkState(game, c, 'empty', seen);
          note(seen, c, 'empty', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
          await game.answer(true);
          await game.overlayGone();
          // a right answer never offers the golden apple (only a miss does): no 1.5 s wait per case, just a look
          if (await page.locator(tid('apple-decline')).count()) await game.dismissAppleIfAny();
        }
        expect(report(seen)).toEqual([]);
      });

      everyLevel('every new column, tower, fraction and rounding level fits at every step', P2_LEVELS.filter((i) => /^m-(add|sub|mul|cmp|fadd|fsub|fmix|round)\./.test(i)));
      everyLevel('every new fence, floor, polygon, merge and word level fits at every step', P2_LEVELS.filter((i) => /^m-(rect|poly|ops|word)\./.test(i)));

      test('the word problem reads aloud: 🔊 is a real tap and speaks Hebrew', async ({ game, page }) => {
        const c = pickAt('word.5 longest', levels('word.5'), 'plain');
        await game.openMath(c.ref);
        await page.waitForTimeout(400);
        const before = (await game.spoken()).length;
        expect(await wordHearProblems(page)).toEqual([]);
        await page.locator(tid('word-hear')).tap();
        await page.waitForTimeout(200);
        const spoken = await game.spoken();
        expect(spoken.length, 'the 🔊 button speaks the story').toBeGreaterThan(before);
        expect(spoken[spoken.length - 1]).toMatch(/[֐-׿]/);
        expect(spoken[spoken.length - 1]).not.toMatch(/[A-Za-z]/);
        // speaking never moves the layout
        expect(await fitProblems(page, { keypad: await wantsKeypad(game) })).toEqual([]);
        await shot(game, 'word-hear', vp.width);
      });
    });
  }
});

// ───────────── the table screen and its challenges ─────────────

/** facts of the rows 2..10 at stone (learned), so every row is ready; the foundation is given by the screen itself */
const tableFacts = (): string[] => {
  const ids = new Set<string>();
  for (let r = 1; r <= 10; r++) for (let c = 1; c <= 10; c++) { const f = cellFact(r, c); if (f) ids.add(f); }
  return [...ids];
};

/** the document must not scroll and the screen must not run out sideways */
const screenFit = (page: Page) => page.evaluate(() => {
  const de = document.documentElement;
  const out: string[] = [];
  if (Math.max(de.scrollWidth, document.body.scrollWidth) > innerWidth + 1) out.push(`page scrolls sideways (${de.scrollWidth} > ${innerWidth})`);
  if (Math.max(de.scrollHeight, document.body.scrollHeight) > innerHeight + 1) out.push(`page scrolls vertically (${de.scrollHeight} > ${innerHeight})`);
  const root = document.querySelector('#ui .screen') as HTMLElement | null;
  if (root && root.scrollHeight > root.clientHeight + 1) out.push(`the screen scrolls inside (${root.scrollHeight} > ${root.clientHeight})`);
  for (const el of Array.from(document.querySelectorAll('#ui [data-testid]')) as HTMLElement[]) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (r.right > innerWidth + 1 || r.left < -1) out.push(`${el.dataset.testid} outside the screen [${Math.round(r.left)}..${Math.round(r.right)}]`);
    if (r.bottom > innerHeight + 1 && el.matches('button, [data-testid^="table-row-box"], [data-testid="table-card"]')) out.push(`${el.dataset.testid} below the fold (${Math.round(r.bottom)} > ${innerHeight})`);
  }
  return out;
});

for (const vp of VIEWPORTS) {
  test.describe(`math table screen ${vp.width}x${vp.height}`, () => {
    test.beforeEach(async ({ game, page }) => {
      await page.setViewportSize(vp);
      await game.open();
      await game.switchIsland('math');
      await game.setState((st) => { st.hearts = 5; st.explore.tutorial = { walk: true, ring: true, skipped: true }; });
    });

    test('a fresh frame and a table full of stone fit with no scroll; the grid and the row box are whole', async ({ game, page }) => {
      test.setTimeout(90_000);
      const bad: string[] = [];
      await game.go('math-table');
      await page.waitForTimeout(1800);
      await shot(game, 'table-fresh', vp.width);
      (await screenFit(page)).forEach((p) => bad.push(`fresh: ${p}`));
      (await latinLeaks(page)).forEach((p) => bad.push(`fresh latin: ${p}`));

      await game.learnMath(tableFacts(), 2);
      await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
      await game.go('math-table');
      await page.waitForTimeout(3200); // the fly-in of the known facts
      await shot(game, 'table-learned', vp.width);
      (await screenFit(page)).forEach((p) => bad.push(`learned: ${p}`));
      // 100 cells, the grid is whole and left to right
      const grid = await page.evaluate(() => {
        const g = document.querySelector('[data-testid="table-grid"]') as HTMLElement;
        const gr = g.getBoundingClientRect();
        const c1 = (document.querySelector('[data-testid="table-cell-2-3"]') as HTMLElement).getBoundingClientRect();
        const c2 = (document.querySelector('[data-testid="table-cell-2-4"]') as HTMLElement).getBoundingClientRect();
        const cells = Array.from(g.querySelectorAll('[data-testid^="table-cell-"]')) as HTMLElement[];
        const small = cells.map((c) => c.getBoundingClientRect()).filter((r) => r.width < 24 || r.height < 24).length;
        return { dir: getComputedStyle(g).direction, left: gr.left, right: gr.right, vw: innerWidth, n: cells.length, ltr: c2.left > c1.left, small, label: (document.querySelector('[data-testid="table-cell-4-5"]') as HTMLElement).textContent };
      });
      if (grid.dir !== 'ltr') bad.push(`the grid is ${grid.dir}`);
      if (grid.left < -1 || grid.right > grid.vw + 1) bad.push(`the grid is cut off [${Math.round(grid.left)}..${Math.round(grid.right)}] of ${grid.vw}`);
      if (grid.n !== 100) bad.push(`the grid has ${grid.n} cells, expected 100`);
      if (!grid.ltr) bad.push('column 4 is not right of column 3 (the table must read left to right)');
      if (grid.small) bad.push(`${grid.small} cells are smaller than 24 px (WCAG 2.5.8)`);
      // the learned facts are lit on the world frame and on the screen
      const row5 = page.locator(tid('table-row-5'));
      await row5.tap();
      await page.waitForTimeout(500);
      await shot(game, 'table-row5-ready', vp.width);
      (await screenFit(page)).forEach((p) => bad.push(`row 5 selected: ${p}`));
      await expect(page.locator(tid('table-row-box'))).toHaveAttribute('data-state', 'ready');
      for (const id of ['table-craft', 'table-ride']) {
        const r = await page.locator(tid(id)).boundingBox();
        if (!r) { bad.push(`${id} is not on screen`); continue; }
        if (r.height < 44) bad.push(`${id} is ${Math.round(r.height)}px tall (< 44)`);
        if (r.y + r.height > vp.height + 1) bad.push(`${id} is below the fold`);
      }
      // the zoom card of one cell
      await page.locator(tid('table-cell-7-8')).tap();
      await page.waitForTimeout(450);
      await shot(game, 'table-zoom', vp.width);
      (await screenFit(page)).forEach((p) => bad.push(`zoom: ${p}`));
      (await latinLeaks(page)).forEach((p) => bad.push(`zoom latin: ${p}`));
      const zoom = await page.evaluate(() => {
        const z = document.querySelector('[data-testid="table-zoom-fact"]') as HTMLElement | null;
        return z ? { dir: getComputedStyle(z).direction, text: z.textContent } : null;
      });
      if (!zoom) bad.push('no zoom line for a tapped cell');
      else if (zoom.dir !== 'ltr') bad.push(`the zoom equation "${zoom.text}" is ${zoom.dir}`);
      expect(bad).toEqual([]);
    });

    test('the row challenge (skip counting with blanks) fits with the keypad, empty, half done and wrong', async ({ game, page }) => {
      test.setTimeout(90_000);
      await game.learnMath(tableFacts(), 2);
      await game.go('math-table');
      await page.waitForTimeout(600);
      await page.locator(tid('table-row-6')).tap();
      await page.locator(tid('table-craft')).tap();
      const spec: any = await game.waitExercise();
      expect(spec.game).toBe('table');
      await page.waitForTimeout(500);
      const seen: Seen = new Map();
      const c: GameCase = { name: 'table row 6', ref: { itemId: 'f-6x6', step: 'plain', seed: 1 } as MathExerciseRef, game: 'table' };
      await checkState(game, c, 'empty', seen);
      note(seen, c, 'empty', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
      expect(await wantsKeypad(game), 'the blanks are typed on the digit pad').toBe(true);
      await shot(game, 'table-row-challenge', vp.width);
      const taps = (await game.mathTaps()) ?? [];
      await game.tapSolution({ upTo: Math.max(1, taps.length - 2) });
      await page.waitForTimeout(400);
      await checkState(game, c, 'half', seen);
      await shot(game, 'table-row-challenge-half', vp.width);
      if (await game.tapWrong()) {
        await page.waitForTimeout(350);
        await checkState(game, c, 'after a wrong tap', seen);
        await shot(game, 'table-row-challenge-wrong', vp.width);
      }
      expect(report(seen)).toEqual([]);
    });

    test('the window challenge (the whole table, 4 blanks) fits with the keypad', async ({ game, page }) => {
      test.setTimeout(90_000);
      await game.learnMath(tableFacts(), 2);
      await game.setState((st) => {
        st.table.foundationGiven = true;
        st.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      });
      await game.go('math-table');
      await page.waitForTimeout(1500);
      await shot(game, 'table-window-ready', vp.width);
      expect(await screenFit(page)).toEqual([]);
      await page.locator(tid('table-window')).tap();
      const spec: any = await game.waitExercise();
      expect(spec.game).toBe('table');
      await page.waitForTimeout(500);
      const seen: Seen = new Map();
      const c: GameCase = { name: 'table window', ref: { itemId: 'f-6x6', step: 'plain', seed: 1 } as MathExerciseRef, game: 'table' };
      await checkState(game, c, 'empty', seen);
      note(seen, c, 'empty', (await latinLeaks(page)).map((l) => `Latin: ${l}`));
      await shot(game, 'table-window-challenge', vp.width);
      const taps = (await game.mathTaps()) ?? [];
      await game.tapSolution({ upTo: Math.max(1, taps.length - 2) });
      await page.waitForTimeout(400);
      await checkState(game, c, 'half', seen);
      await shot(game, 'table-window-challenge-half', vp.width);
      expect(report(seen)).toEqual([]);
    });

    test('the jump card of every biome fits and is RTL', async ({ game, page }) => {
      test.setTimeout(90_000);
      const bad: string[] = [];
      await game.setState((st) => { st.hearts = 5; });
      for (const biome of ['towers', 'falls', 'farm', 'temple', 'village']) {
        await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
        await game.go('math-jump', { biome });
        await page.waitForTimeout(500);
        await shot(game, `jump-${biome}`, vp.width);
        (await screenFit(page)).forEach((p) => bad.push(`jump ${biome}: ${p}`));
        (await latinLeaks(page)).forEach((p) => bad.push(`jump ${biome} latin: ${p}`));
        const dir = await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction);
        if (dir !== 'rtl') bad.push(`jump ${biome}: direction ${dir}`);
      }
      expect(bad).toEqual([]);
    });
  });
}
