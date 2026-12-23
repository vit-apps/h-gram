/**
 * cmp.8, the order game (E1-P2; plan §E): tap four fractions from the smallest to the largest. By real taps; a reversed
 * order is tagged (a Hebrew line names the slip).
 */
import { test, expect, tid, onMath, levelMatrix, expectSettled, feedbackLine, runByHook, SHOT } from './p2-setup';
import { tryP2Game } from './p2-helpers';
import type { OrderSpec } from '../../src/core/math-types';

const order = (s: unknown): OrderSpec => s as OrderSpec;
const value = (f: { n: number; d: number }) => f.n / f.d;
const pick = () => tryP2Game('order', { step: 'plain' })!;

test('the generator: four distinct fractions and the key is their ascending order (exact cross-multiplication)', async ({ game }) => {
  await onMath(game);
  const hit = pick();
  expect(hit).toBeTruthy();
  const s = order(hit.spec);
  expect(s.items).toHaveLength(4);
  const sorted = s.answer.map((i) => s.items[i]!);
  for (let i = 1; i < 4; i++) {
    expect(BigInt(sorted[i - 1]!.n) * BigInt(sorted[i]!.d) < BigInt(sorted[i]!.n) * BigInt(sorted[i - 1]!.d)).toBe(true);
  }
});

test('real taps place the tanks on the shelf with `<` between them in LTR order, and a right order settles', async ({ game, page }) => {
  await onMath(game);
  const hit = pick();
  const s = order(hit.spec);
  await game.openMath(hit.ref);
  const taps = (await game.mathTaps())!.map((x) => x.testid);
  expect(taps).toEqual(s.answer.map((i) => `order-tile-${i}`));
  // visual order of the slots: left to right
  const xs = await page.locator('[data-testid^="order-slot-"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
  expect(xs).toEqual([...xs].sort((a, b) => a - b));
  await page.locator(tid(taps[0]!)).tap();
  await expect(page.locator(tid('order-slot-0'))).toHaveAttribute('data-state', /filled|full|placed|on/);
  await page.screenshot({ path: `${SHOT}/e1p2-order-open.png` });
  await game.tapSolution({ requery: true });
  await expect(page.locator(tid('order-shelf'))).toHaveAttribute('data-result', 'correct');
  await game.finishExercise(true);
  expect((await game.mathOutcome()).correct).toBe(true);
});

test('the level matrix: hook and real taps, right and wrong, timed', async ({ game }) => {
  await onMath(game);
  await levelMatrix(game, pick().ref);
});

test('a reversed order (largest first) is a miss and is tagged with a Hebrew line', async ({ game, page }) => {
  await onMath(game);
  const hit = pick();
  const s = order(hit.spec);
  const before = await game.state();
  await game.openMath(hit.ref);
  const reversed = [...s.answer].reverse();
  for (const i of reversed) await page.locator(tid(`order-tile-${i}`)).tap();
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible({ timeout: 8000 });
  const line = await feedbackLine(page);
  expect(line, 'the reversed order carries the named hint').toBeTruthy();
  expect(line).toMatch(/[֐-׿]/);
  await game.finishExercise(false);
  await game.dismissAppleIfAny();
  const out = await game.mathOutcome();
  expect(out.correct).toBe(false);
  expect((await game.state()).hearts).toBe(before.hearts - 1);
  expectSettled(await runByHook(game, hit.ref, true), 'right');
  expect(s.items.map(value).length).toBe(4);
});

test('undo takes the last tank back and it can be placed again', async ({ game, page }) => {
  await onMath(game);
  const hit = pick();
  const s = order(hit.spec);
  await game.openMath(hit.ref);
  await page.locator(tid(`order-tile-${s.answer[0]}`)).tap();
  await page.locator(tid('order-undo')).tap();
  await expect(page.locator(tid('order-slot-0'))).toHaveAttribute('data-state', 'empty');
  await game.tapSolution({ requery: true });
  await game.finishExercise(true);
  expect((await game.mathOutcome()).correct).toBe(true);
});
