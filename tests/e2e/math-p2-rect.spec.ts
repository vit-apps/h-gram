/**
 * The farm: area and perimeter (E1-P2; plan §E): rect.1 grid counting, rect.4 exercise + unit tiles (`want-unit` nudge),
 * rect.6 reverse at guided, rect.8 tiles. Oracles: w × h and 2(w + h) computed here. Every level: hook and real taps,
 * right and wrong, with partResults.
 */
import { test, expect, tid, onMath, levelMatrix, nudgeText, missShown, SHOT, runByTaps, expectSettled } from './p2-setup';
import { pickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import { MATH_OVERLAY } from '../../src/i18n/math/overlay';
import type { RectSpec } from '../../src/core/math-types';

const rect = (s: unknown): RectSpec => s as RectSpec;
const area = (s: RectSpec) => s.w * s.h;
const perimeter = (s: RectSpec) => 2 * (s.w + s.h);
const numberAnswers = (s: RectSpec) => s.parts.filter((p) => p.kind === 'number').map((p) => (p as { answer: number }).answer);

test('rect.1: a unit grid, the child can count; the key is w × h', async ({ game, page }) => {
  const t = trackErrors(page);
  await onMath(game);
  const hit = pickP2({ label: 'rect.1 plain', items: ['m-rect.1'], steps: ['plain'], where: (s) => s.game === 'rect' });
  const s = rect(hit.spec);
  expect(s.grid, 'rect.1 is drawn on a unit grid').toBe(true);
  expect(numberAnswers(s)).toEqual([area(s)]);
  await game.openMath(hit.ref);
  await expect(page.locator(tid('rect-plot'))).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/e1p2-rect1-grid.png` });
  await game.answer(true);
  await game.finishExercise(true);
  await game.mathOutcome();
  await levelMatrix(game, hit.ref, { parts: true });
  expect(t.errors).toEqual([]);
});

test('rect.2 and rect.3: perimeter 2(w + h); the sides of a square are all the same', async ({ game }) => {
  await onMath(game);
  const p = pickP2({ label: 'rect.2', items: ['m-rect.2'], steps: ['plain'], where: (s) => s.game === 'rect' });
  expect(numberAnswers(rect(p.spec))).toEqual([perimeter(rect(p.spec))]);
  await levelMatrix(game, p.ref, { parts: true, noTimed: true });
  const q = pickP2({ label: 'rect.3 square', items: ['m-rect.3'], steps: ['solo'], where: (s) => s.game === 'rect' && s.shape === 'square' });
  const sq = rect(q.spec);
  expect(sq.w).toBe(sq.h);
  expect(new Set(numberAnswers(sq))).toEqual(new Set([sq.w]));
  await levelMatrix(game, q.ref, { parts: true, noTimed: true });
});

test.describe('rect.4: exercise tile, number, unit tile', () => {
  test('the area and the perimeter come out right in the exercise and in the unit; matrix by hook and real taps', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'rect.4 plain, 6 parts', items: ['m-rect.4'], steps: ['plain'], where: (s) => s.game === 'rect' && s.parts.length === 6 });
    const s = rect(hit.spec);
    expect(numberAnswers(s)).toEqual([area(s), perimeter(s)]);
    await levelMatrix(game, hit.ref, { parts: true });
  });

  test('a right area with the wrong unit (cm, not cm squared) is the nudge want-unit: no try used, no heart, then the right unit settles', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'rect.4 solo', items: ['m-rect.4'], steps: ['solo'], where: (s) => s.game === 'rect' });
    const before = await game.state();
    await game.openMath(hit.ref);
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    const firstOpt = taps.findIndex((x) => x.startsWith('rect-opt-'));
    expect(firstOpt, 'solo: the area number, then its unit tile').toBeGreaterThan(0);
    await game.tapSolution({ upTo: firstOpt });
    const wrong = await game.mathWrongTap();
    expect(wrong?.testid, 'a wrong unit tile is offered').toMatch(/^rect-opt-/);
    await page.locator(tid(wrong!.testid)).tap();
    await page.waitForTimeout(300);
    expect(await missShown(page), 'a wrong unit is not a miss').toBe(false);
    expect(await nudgeText(page)).toBe(MATH_OVERLAY.nudge['want-unit']);
    await page.screenshot({ path: `${SHOT}/e1p2-rect4-nudge-unit.png` });
    expect((await game.state()).hearts).toBe(before.hearts);
    await game.tapSolution({ requery: true });
    await game.finishExercise(true);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    expect(out.wrongEntries, 'a nudge is not a wrong entry').toBe(0);
    expect(out.partResults!.every(Boolean)).toBe(true);
  });
});

test('rect.5 mixed units and rect.7 reverse with two sides: matrix with partResults', async ({ game }) => {
  await onMath(game);
  for (const level of ['m-rect.5', 'm-rect.7'] as const) {
    const hit = pickP2({ label: level, items: [level], steps: ['plain'], where: (s) => s.game === 'rect' });
    await levelMatrix(game, hit.ref, { parts: true, noTimed: true });
  }
});

test('rect.6 reverse at guided: the side is asked first, then the area; the key is the square root', async ({ game, page }) => {
  await onMath(game);
  const hit = pickP2({ label: 'rect.6 guided', items: ['m-rect.6'], steps: ['guided'], where: (s) => s.game === 'rect' && s.ask === 'reverse-square' });
  const s = rect(hit.spec);
  expect(s.w).toBe(s.h);
  expect(s.given.perimeter, 'a square is given its perimeter').toBeDefined();
  expect(s.given.perimeter).toBe(4 * s.w);
  expect(numberAnswers(s)).toEqual([s.w, s.w * s.w]);
  await game.openMath(hit.ref);
  await expect(page.locator(tid('rect-given'))).toBeVisible();
  await page.screenshot({ path: `${SHOT}/e1p2-rect6-guided.png` });
  await game.answer(true);
  await game.finishExercise(true);
  await game.mathOutcome();
  await levelMatrix(game, hit.ref, { parts: true });
});

test('rect.8 tiles: pick the exercise that gives the area; the wrong tile at real taps is a miss', async ({ game }) => {
  await onMath(game);
  const hit = pickP2({ label: 'rect.8', items: ['m-rect.8'], steps: ['plain'], where: (s) => s.game === 'rect' });
  const s = rect(hit.spec);
  expect(s.parts).toHaveLength(1);
  expect(s.parts[0]!.kind).toBe('tile');
  await levelMatrix(game, hit.ref, { parts: true });
  expectSettled(await runByTaps(game, hit.ref, { wrong: true }), 'miss');
});
