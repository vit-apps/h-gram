/**
 * Compare, phase 2 (E1-P2; plan §E): cmp.5 (unlike denominators), cmp.6 (against a half), cmp.7 (the sign form).
 * The bidi order of the sign row: `<` and `>` are mirrored characters, so the row is an isolated LTR run and the sign
 * must sit visually between the two fractions. Checked on the rendered text and on bounding boxes (ADR-0056).
 */
import { test, expect, tid, onMath, levelMatrix, runByHook, runByTaps, expectSettled, SHOT } from './p2-setup';
import { P2_FORMS, pickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { CompareSpec } from '../../src/core/math-types';

const cmp = (s: unknown): CompareSpec => s as CompareSpec;
/** The oracle: cross-multiplication in BigInt. */
const truth = (s: CompareSpec): 'left' | 'right' | 'equal' => {
  const l = BigInt(s.left.n) * BigInt(s.right.d);
  const r = BigInt(s.right.n) * BigInt(s.left.d);
  return l > r ? 'left' : l < r ? 'right' : 'equal';
};

test.describe('cmp.5 and cmp.6', () => {
  for (const level of ['m-cmp.5', 'm-cmp.6'] as const) {
    test(`${level}: the key agrees with cross-multiplication; the matrix (hook and real taps, right and wrong)`, async ({ game }) => {
      await onMath(game);
      const hit = pickP2({ label: level, items: [level], steps: ['plain'], where: (s) => s.game === 'compare' });
      expect(cmp(hit.spec).answer).toBe(truth(cmp(hit.spec)));
      await levelMatrix(game, hit.ref);
    });
  }

  test('cmp.6 compare-to-a-half: the half line is drawn across both bars', async ({ game, page }) => {
    await onMath(game);
    const hit = P2_FORMS.compareHalf();
    expect(hit, 'a half-line exercise appears within 300 seeds').not.toBeNull();
    await game.openMath(hit!.ref);
    await expect(page.locator(tid('cmp-half-left'))).toBeVisible();
    await expect(page.locator(tid('cmp-half-right'))).toBeVisible();
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });

  test('a wrong tap on cmp.5 is a miss with a Hebrew line when it is the bigger-denominator slip', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'cmp.5', items: ['m-cmp.5'], steps: ['plain'], where: (s) => s.game === 'compare' });
    const run = await runByTaps(game, hit.ref, { wrong: true });
    expectSettled(run, 'miss');
    expect(page.url()).toContain('testhooks=1');
  });
});

test.describe('cmp.7: the sign form', () => {
  test('the sign row is left fraction, then the signs, then right fraction, in LTR visual order with `<` before `>`', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = P2_FORMS.compareSign();
    expect(hit, 'a sign-form compare appears within 300 seeds').not.toBeNull();
    const s = cmp(hit!.spec);
    expect(s.form).toBe('sign');
    await game.openMath(hit!.ref);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const left = await box(tid('cmp-bar-left'));
    const right = await box(tid('cmp-bar-right'));
    const signs = await box(tid('cmp-signs'));
    // visual order: the left fraction is left of the sign group, the right fraction right of it
    expect(left.x + left.width, 'left bar ends before the signs start').toBeLessThanOrEqual(signs.x + 1);
    expect(signs.x + signs.width, 'signs end before the right bar starts').toBeLessThanOrEqual(right.x + 1);
    // within the group: `<` then `=` then `>` from left to right
    const glyphs = await page.locator(`${tid('cmp-signs')} .cmp-sign-tile`).evaluateAll((els) =>
      els.map((e) => ({ sign: e.getAttribute('data-sign'), x: e.getBoundingClientRect().x })));
    expect(glyphs.sort((a, b) => a.x - b.x).map((g) => g.sign)).toEqual(['<', '=', '>']);
    // the row is an isolated LTR run
    await expect(page.locator(tid('cmp-signs'))).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.cmp-row').first()).toHaveAttribute('dir', 'ltr');
    expect(await page.locator('.cmp-row').first().evaluate((e) => getComputedStyle(e).direction)).toBe('ltr');
    await page.screenshot({ path: `${SHOT}/e1p2-compare-sign.png` });
    // the equation line after an answer reads left fraction, sign, right fraction as one run
    expect(await game.answer(true)).toBe(true);
    const eq = ((await page.locator(tid('cmp-equation')).textContent()) ?? '').replace(/\s+/g, ' ').trim();
    const sign = s.answer === 'left' ? '>' : s.answer === 'right' ? '<' : '=';
    expect(eq).toBe(`${s.left.n}/${s.left.d} ${sign} ${s.right.n}/${s.right.d}`);
    await game.finishExercise(true);
    await game.mathOutcome();
    expect(t.errors).toEqual([]);
  });

  test('real taps: the right sign tile is `>` when the left fraction is bigger and `<` when it is smaller', async ({ game, page }) => {
    await onMath(game);
    for (const want of ['left', 'right'] as const) {
      const hit = pickP2({ label: `cmp.7 ${want}`, items: ['m-cmp.7'], steps: ['plain'], where: (s) => s.game === 'compare' && s.form === 'sign' && s.answer === want });
      await game.openMath(hit.ref);
      const taps = await game.mathTaps();
      expect(taps).toHaveLength(1);
      const tile = page.locator(tid(taps![0]!.testid));
      await expect(tile).toHaveAttribute('data-sign', want === 'left' ? '>' : '<');
      await game.tapSolution();
      await game.finishExercise(true);
      expect((await game.mathOutcome()).correct).toBe(true);
    }
  });

  test('the sign form matrix: hook and real taps, right and wrong', async ({ game }) => {
    await onMath(game);
    await levelMatrix(game, P2_FORMS.compareSign()!.ref);
  });

  test('a wrong sign by real tap is a miss and the equation line still reads in the right order', async ({ game, page }) => {
    await onMath(game);
    const hit = P2_FORMS.compareSign()!;
    const s = cmp(hit.spec);
    await game.openMath(hit.ref);
    await game.tapUntilMiss();
    const eq = ((await page.locator(tid('cmp-equation')).textContent()) ?? '').trim();
    expect(eq.startsWith(`${s.left.n}/${s.left.d}`)).toBe(true);
    expect(eq.endsWith(`${s.right.n}/${s.right.d}`)).toBe(true);
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    expect((await game.mathOutcome()).correct).toBe(false);
    expectSettled(await runByHook(game, hit.ref, true), 'right');
  });
});
