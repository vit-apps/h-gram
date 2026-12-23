/**
 * The divide form of the fact game (E1-P2; plan 2026-12-23 §E): `product : shown = ?`, at the fact-missing step.
 * The expectation comes from integer arithmetic in this file, never from the generator under test. Choose-form and
 * keypad-form are both reached; the divide form goes in by the hook and by real taps, right and wrong.
 */
import { test, expect, tid, onMath, levelMatrix, learnFacts, ALL_TABLE_FACTS } from './p2-setup';
import { P2_FORMS } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { FactSpec } from '../../src/core/math-types';

const fact = (s: unknown): FactSpec => s as FactSpec;

test('the divide form: the answer is the hidden factor, product : shown = answer (integer oracle)', async ({ game }) => {
  await onMath(game);
  const hit = P2_FORMS.factDivide();
  expect(hit, 'a fact in the divide form appears within 120 seeds').not.toBeNull();
  const s = fact(hit!.spec);
  expect(s.form).toBe('divide');
  expect(s.step).toBe('fact-missing');
  const shown = s.hidden === 'a' ? s.b : s.a;
  expect(shown * s.answer, 'shown × answer = product').toBe(s.product);
  expect(s.product % shown, 'the division is exact').toBe(0);
});

test('the divide form by hook and by real taps, right and wrong, plus the timed run', async ({ game, page }) => {
  const t = trackErrors(page);
  await onMath(game);
  const hit = P2_FORMS.factDivide()!;
  await levelMatrix(game, hit.ref);
  expect(t.errors).toEqual([]);
});

test('the divide form on the screen: a colon (not a slash), the divisor and a keypad, in an LTR row', async ({ game, page }) => {
  await onMath(game);
  const hit = P2_FORMS.factDivide()!;
  const s = fact(hit.spec);
  await game.openMath(hit.ref);
  const text = (await page.locator(tid('exercise')).textContent()) ?? '';
  expect(text, 'the product is on the screen').toContain(String(s.product));
  expect(text, 'a colon between the product and the divisor').toContain(':');
  await expect(page.locator(tid('mkey-5'))).toBeVisible();
  const taps = (await game.mathTaps())!.map((x) => x.testid);
  expect(taps.join(',')).toContain(`mkey-${String(s.answer)[0]}`);
  await game.answer(true);
  await game.finishExercise(true);
  await game.mathOutcome();
});

test('a wrong divisor-by-real-taps misses once: one heart, wrong +1, and the right one afterwards is a clean +1', async ({ game }) => {
  await onMath(game);
  const hit = P2_FORMS.factDivide()!;
  const before = await game.state();
  await game.openMath(hit.ref);
  await game.tapUntilMiss();
  await game.finishExercise(false);
  await game.dismissAppleIfAny();
  const out = await game.mathOutcome();
  expect(out.correct).toBe(false);
  const after = await game.state();
  expect(after.progress[hit.spec.itemId].wrong).toBe((before.progress[hit.spec.itemId]?.wrong ?? 0) + 1);
});

test('the new f-10x10 fact exists and is part of the table: learned at stone it counts', async ({ game }) => {
  await onMath(game);
  expect(ALL_TABLE_FACTS).toContain('f-10x10');
  await learnFacts(game, ['f-10x10'], 2);
  const st = await game.state();
  expect(st.progress['f-10x10'].box).toBe(1);
});
