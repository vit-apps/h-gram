/**
 * מי גדול יותר? (compare: fraction comparison), E1. A tile game: tap the bigger bar, or "שווה". One try. Four levels
 * (picture, picture, picture + symbols, symbols only that flips to the picture after the answer). The right answer
 * is checked against an independent cross-multiplication oracle here, never against the code under test.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { EDGE, pickMathRef } from './math-helpers';
import { MATH_COMPARE as T } from '../../src/i18n/math/compare';
import type { CompareSpec, Fraction, MathExerciseRef, MathStep } from '../../src/core/types';

const STEPS: MathStep[] = ['guided', 'plain', 'solo'];
const LEVELS = ['m-cmp.1', 'm-cmp.2', 'm-cmp.3', 'm-cmp.4'] as const;
const VIEW: Record<(typeof LEVELS)[number], CompareSpec['view']> = {
  'm-cmp.1': 'picture', 'm-cmp.2': 'picture', 'm-cmp.3': 'picture+symbols', 'm-cmp.4': 'symbols',
};

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

const cmpSpec = (s: unknown): CompareSpec => s as CompareSpec;

/** The truth by cross-multiplication (BigInt), independent of src/math. */
function truth(l: Fraction, r: Fraction): 'left' | 'right' | 'equal' {
  const a = BigInt(l.n) * BigInt(r.d);
  const b = BigInt(r.n) * BigInt(l.d);
  return a === b ? 'equal' : a > b ? 'left' : 'right';
}

function ref(item: (typeof LEVELS)[number], step: MathStep, where?: (s: CompareSpec) => boolean, seeds = 400): MathExerciseRef {
  return pickMathRef({
    label: `${item} ${step}`, items: [item], steps: [step], seeds,
    where: (s) => s.game === 'compare' && (!where || where(s)),
  }).ref;
}

test.describe('every level, by hook and by real taps', () => {
  for (const item of LEVELS) {
    for (const how of ['hook', 'taps'] as const) {
      test(`${item} via ${how}: the right tile is correct and saved`, async ({ game, page }) => {
        const t = trackErrors(page);
        await onMath(game);
        const r = ref(item, item === 'm-cmp.1' ? 'guided' : 'plain');
        const spec = cmpSpec(await game.openMath(r));
        expect(spec.view).toBe(VIEW[item]);
        expect(spec.answer, 'the checker key is the cross-multiplication truth').toBe(truth(spec.left, spec.right));
        await expect(page.locator(tid('cmp-left'))).toBeVisible();
        await expect(page.locator(tid('cmp-right'))).toBeVisible();
        await expect(page.locator(tid('cmp-equal'))).toBeVisible();
        if (how === 'taps') {
          const taps = (await game.mathTaps())!;
          expect(taps).toEqual([{ testid: `cmp-${spec.answer}` }]);
          await game.tapSolution();
        } else {
          expect(await game.answer(true)).toBe(true);
        }
        await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
        const out = await game.mathOutcome();
        expect(out).toMatchObject({ correct: true, timedOut: false });
        const st = await game.state();
        expect(st.progress[r.itemId]).toMatchObject({ seen: 1, correct: 1 });
        expect(st.hearts).toBe(5);
        expect(t.errors).toEqual([]);
      });

      test(`${item} via ${how}: a wrong tap is a miss at once, one heart, and the truth is shown kindly`, async ({ game, page }) => {
        await onMath(game);
        const r = ref(item, 'plain');
        const spec = cmpSpec(await game.openMath(r));
        if (how === 'taps') {
          const wrong = await game.tapWrong();
          expect(wrong).not.toBeNull();
          expect(wrong!.testid).not.toBe(`cmp-${spec.answer}`);
        } else {
          expect(await game.answer(false)).toBe(true);
        }
        await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
        await expect(page.locator('.cmp-side.is-wrong'), 'the tapped tile turns red').toHaveCount(1);
        void spec;
        expect((await game.state()).hearts).toBe(4);
        await page.locator(tid('exercise-continue')).tap();
        expect((await game.mathOutcome()).correct).toBe(false);
        await game.overlayGone();
        const st = await game.state();
        expect(st.hearts).toBe(4);
        expect(st.night.pendingMisses).toContain(r.itemId);
      });
    }
  }

  for (const step of STEPS) {
    test(`m-cmp.2 ${step}: right by real tap`, async ({ game, page }) => {
      await onMath(game);
      await game.openMath(ref('m-cmp.2', step));
      await game.tapSolution();
      await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
      expect((await game.mathOutcome()).correct).toBe(true);
    });
  }
});

test.describe('the three views', () => {
  test('picture: bars with counted parts and NO numerals', async ({ game, page }) => {
    await onMath(game);
    const spec = cmpSpec(await game.openMath(ref('m-cmp.1', 'plain')));
    await expect(page.locator('.cmp-frac')).toHaveCount(0);
    for (const side of ['left', 'right'] as const) {
      const f = spec[side];
      await expect(page.locator(`${tid(`cmp-bar-${side}`)} .cmp-part`)).toHaveCount(f.d);
      await expect(page.locator(`${tid(`cmp-bar-${side}`)} .cmp-part.on`)).toHaveCount(f.n);
    }
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-compare-picture.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('picture + symbols: bars and the numerals, drawn as n over d, left to right', async ({ game, page }) => {
    await onMath(game);
    const spec = cmpSpec(await game.openMath(ref('m-cmp.3', 'plain')));
    await expect(page.locator('.cmp-frac')).toHaveCount(2);
    for (const side of ['left', 'right'] as const) {
      const f = spec[side];
      await expect(page.locator(`${tid(`cmp-${side}`)} .cmp-n`)).toHaveText(String(f.n));
      await expect(page.locator(`${tid(`cmp-${side}`)} .cmp-d`)).toHaveText(String(f.d));
      await expect(page.locator(`${tid(`cmp-${side}`)} .cmp-part`)).toHaveCount(f.d);
    }
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-compare-symbols-picture.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  for (const how of ['right', 'wrong'] as const) {
    test(`symbols only: the bars are covered until the answer, then flip in as proof (${how} answer)`, async ({ game, page }) => {
      await onMath(game);
      const spec = cmpSpec(await game.openMath(ref('m-cmp.4', 'plain', (s) => s.answer !== 'equal')));
      await expect(page.locator('.cmp-frac')).toHaveCount(2);
      for (const side of ['left', 'right']) {
        await expect(page.locator(tid(`cmp-bar-${side}`))).toHaveAttribute('data-covered', 'true');
        await expect(page.locator(`${tid(`cmp-bar-${side}`)} .cmp-cover`)).toBeVisible();
      }
      await page.waitForTimeout(600); // let the fade-in finish
      await page.screenshot({ path: 'test-results/screens/e1-compare-symbols.png' });
      // the right answer goes through the hook so the payoff is still up when we look (see the happy-ending test)
      if (how === 'right') expect(await game.answer(true)).toBe(true);
      else await game.tapWrong();
      for (const side of ['left', 'right']) {
        await expect(page.locator(tid(`cmp-bar-${side}`)), 'the picture is shown after the answer, always').toHaveAttribute('data-covered', 'false');
      }
      await expect(page.locator(tid('exercise'))).toHaveClass(how === 'right' ? /is-correct/ : /is-wrong/);
      await page.waitForTimeout(600); // let the fade-in finish
      await page.screenshot({ path: `test-results/screens/e1-compare-symbols-after-${how}.png` });
      if (how === 'wrong') await page.locator(tid('exercise-continue')).tap();
      expect((await game.mathOutcome()).correct).toBe(how === 'right');
      void spec;
    });
  }
});

test.describe('what the answer looks like (§7.4)', () => {
  test('the bigger bar grows a crown and bounces, the smaller squishes, the middle becomes the sign >', async ({ game, page }) => {
    await onMath(game);
    const spec = cmpSpec(await game.openMath(ref('m-cmp.1', 'plain', (s) => s.answer !== 'equal')));
    const big = spec.answer as 'left' | 'right';
    const small = big === 'left' ? 'right' : 'left';
    await expect(page.locator(tid(`cmp-crown-${big}`))).toBeHidden();
    expect(await game.answer(true)).toBe(true);
    await expect(page.locator(tid(`cmp-crown-${big}`))).toBeVisible();
    await expect(page.locator(tid(`cmp-crown-${small}`))).toBeHidden();
    await expect(page.locator(tid(`cmp-${big}`))).toHaveClass(/is-bigger/);
    await expect(page.locator(tid(`cmp-${small}`))).toHaveClass(/is-smaller/);
    await expect(page.locator(tid('cmp-sign'))).toHaveText(big === 'left' ? '>' : '<');
    await expect(page.locator(tid('cmp-note'))).toHaveText(T.caption.bigger);
    await game.mathOutcome();
  });

  test('equal fractions with different denominators (2/4 and 1/2): "שווה" is the right tile, both bars high-five', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.compareEqual();
    expect(hit).not.toBeNull();
    const spec = cmpSpec(await game.openMath(hit!.ref));
    expect(spec.left.d).not.toBe(spec.right.d);
    expect(truth(spec.left, spec.right)).toBe('equal');
    await expect(page.locator(tid('cmp-equal'))).toHaveText(T.equalButton);
    expect((await game.mathTaps())!).toEqual([{ testid: 'cmp-equal' }]);
    expect(await game.answer(true)).toBe(true);
    await expect(page.locator(tid('cmp-left'))).toHaveClass(/is-equal/);
    await expect(page.locator(tid('cmp-right'))).toHaveClass(/is-equal/);
    await expect(page.locator(tid('cmp-sign'))).toHaveText('=');
    await expect(page.locator(tid('cmp-note'))).toHaveText(T.caption.equal);
    await game.mathOutcome();
  });

  test('tapping a side when the fractions are equal is a miss: the sign = is shown, kindly', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.compareEqual();
    await game.openMath(hit!.ref);
    await game.tapTestid('cmp-left');
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(tid('cmp-sign'))).toHaveText('=');
    await expect(page.locator(tid('cmp-note'))).toHaveText(T.caption.truthEqual);
    await page.locator(tid('exercise-continue')).tap();
    expect((await game.mathOutcome()).correct).toBe(false);
  });

  test('the trap "a bigger denominator is a bigger fraction": choosing it gets a kind one-line reminder (cmp.2)', async ({ game, page }) => {
    await onMath(game);
    const spec = cmpSpec(await game.openMath(ref('m-cmp.2', 'plain')));
    expect(spec.left.n, 'same numerator').toBe(spec.right.n);
    const biggerD: 'left' | 'right' = spec.left.d > spec.right.d ? 'left' : 'right';
    expect(spec.answer, 'the larger denominator is the smaller fraction').not.toBe(biggerD);
    await game.tapTestid(`cmp-${biggerD}`);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(tid('cmp-note'))).toHaveText(T.caption.biggerDenominator);
    await page.locator(tid('exercise-continue')).tap();
    await game.mathOutcome();
  });
});

test.describe('layout, notation and touch', () => {
  test('left tile, "שווה" and right tile are in this order left to right; targets are big; no keypad; 360×640 fits', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await onMath(game);
    await game.openMath(ref('m-cmp.3', 'plain'));
    await expect(page.locator('.cmp-row')).toHaveAttribute('dir', 'ltr');
    const l = (await page.locator(tid('cmp-left')).boundingBox())!;
    const e = (await page.locator(tid('cmp-equal')).boundingBox())!;
    const r = (await page.locator(tid('cmp-right')).boundingBox())!;
    expect(l.x).toBeLessThan(e.x);
    expect(e.x).toBeLessThan(r.x);
    for (const [name, b] of [['left', l], ['equal', e], ['right', r]] as const) {
      expect(b.width, name).toBeGreaterThanOrEqual(48);
      expect(b.height, name).toBeGreaterThanOrEqual(48);
      expect(b.x, name).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, name).toBeLessThanOrEqual(360 + 1);
    }
    await expect(page.locator(tid('mkey-1')), 'a tile game has no keypad').toBeHidden();
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
    expect(sc.sw).toBeLessThanOrEqual(sc.w + 1);
    expect(sc.sh).toBeLessThanOrEqual(sc.h + 1);
    // the numerals are 40+ px? the fractions are the content: at least readable
    const fs = await page.locator(`${tid('cmp-left')} .cmp-n`).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fs).toBeGreaterThanOrEqual(24);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-compare-360.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('the hint line is Hebrew and there is no focusable input', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-cmp.4', 'plain'));
    await expect(page.locator('.cmp-hint')).toHaveText(T.hint.symbols);
    expect(await page.locator('#ui input, #ui textarea, #ui [contenteditable="true"]').count()).toBe(0);
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('the happy ending', () => {
  test('after the real tap on the right tile the payoff stays on screen for a moment (not skipped by that same tap)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-cmp.1', 'plain'));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(500);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`), 'the tap that finished the exercise must not skip its celebration').toHaveCount(1);
    await game.mathOutcome();
  });
});
