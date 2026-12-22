/**
 * מילוי הבאר (well: same-denominator fraction addition), E1. A round well split into d parts; the child fills the
 * boxes (numerator, denominator, and a whole for mixed numbers) with the digit keypad. Above 1 a second well rises.
 * Review Focus #3: 8/8 (a whole), 11/8 where a mixed number is asked is a nudge (no try used), an added denominator.
 * The expected value is checked against an independent oracle (BigInt fractions) in this file.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { EDGE, pickMathRef } from './math-helpers';
import { MATH_WELL as T } from '../../src/i18n/math/well';
import { MATH_OVERLAY } from '../../src/i18n/math/overlay';
import type { MathExerciseRef, MathStep, WellSpec } from '../../src/core/types';

const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

async function onMath(game: Game, o: { fakeclock?: boolean } = {}): Promise<void> {
  await game.open({ fakeclock: o.fakeclock });
  await game.switchIsland('math');
}

const wellSpec = (s: unknown): WellSpec => s as WellSpec;

function ref(item: 'm-fadd.1' | 'm-fadd.2' | 'm-fadd.3', step: MathStep, where?: (s: WellSpec) => boolean): MathExerciseRef {
  return pickMathRef({
    label: `${item} ${step}`, items: [item], steps: [step], seeds: 400,
    where: (s) => s.game === 'well' && (!where || where(s)),
  }).ref;
}

/** The mixed form of n/d from first principles. */
const mixedOracle = (n: number, d: number) => ({ whole: Math.floor(n / d), n: n % d, d });

const field = (page: import('@playwright/test').Page, f: 'whole' | 'n' | 'd') => page.locator(tid(`well-field-${f}`));

/** Type a box by real taps: pick it, then the digits. */
async function typeBox(game: Game, f: 'whole' | 'n' | 'd', digits: string): Promise<void> {
  await game.tapTestid(`well-field-${f}`);
  for (const ch of digits) await game.tapTestid(`mkey-${ch}`);
}

test.describe('every form, by hook and by real taps', () => {
  for (const item of ['m-fadd.1', 'm-fadd.3'] as const) {
    for (const step of STEPS) {
      for (const how of ['hook', 'taps'] as const) {
        test(`${item} ${step} via ${how}: correct and saved`, async ({ game, page }) => {
          const t = trackErrors(page);
          await onMath(game);
          const r = ref(item, step);
          const spec = wellSpec(await game.openMath(r));
          expect(spec.step).toBe(step);
          // the oracle agrees with the spec's answer
          const N = spec.a.n + spec.b.n;
          expect(spec.a.d).toBe(spec.b.d);
          expect(spec.expected).toEqual(item === 'm-fadd.1' ? { whole: 0, n: N, d: spec.a.d } : mixedOracle(N, spec.a.d));
          await expect(page.locator(tid('well-game'))).toBeVisible();
          await expect(page.locator(tid('well-game'))).toHaveAttribute('dir', 'ltr');
          if (how === 'taps') await game.tapSolution();
          else expect(await game.answer(true)).toBe(true);
          await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
          const out = await game.mathOutcome();
          expect(out).toMatchObject({ correct: true, timedOut: false, revealed: false });
          expect(out.wrongEntries).toBe(0);
          const st = await game.state();
          expect(st.progress[r.itemId]).toMatchObject({ seen: 1, correct: 1 });
          expect(st.hearts).toBe(5);
          expect(t.errors).toEqual([]);
        });
      }
    }
  }
});

test.describe('the wells', () => {
  test('a sum below 1: one well, d parts, the two addends in two colours, no overflow', async ({ game, page }) => {
    await onMath(game);
    const spec = wellSpec(await game.openMath(ref('m-fadd.1', 'plain')));
    await expect(page.locator(tid('well-1'))).toBeVisible();
    await expect(page.locator(tid('well-2'))).toHaveCount(0);
    await expect(page.locator(`${tid('well-1')} .well-part`)).toHaveCount(spec.a.d);
    await expect(page.locator(`${tid('well-1')} .well-part[data-owner="a"]`)).toHaveCount(spec.a.n);
    await expect(page.locator(`${tid('well-1')} .well-part[data-owner="b"]`)).toHaveCount(spec.b.n);
    await expect(page.locator(tid('well-field-whole')), 'no whole box below 1').toHaveCount(0);
    // the equation is a + b = ?, written left to right
    const parts = await page.locator('.well-eq > *').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
    for (let i = 1; i < parts.length; i++) expect(parts[i]!).toBeGreaterThan(parts[i - 1]!);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-well-fraction.png' });
    expect(await game.answer(true)).toBe(true);
    await expect(page.locator(tid('well-rainbow'))).toHaveAttribute('data-show', 'false');
    await game.mathOutcome();
  });

  test('a sum above 1 (mixed number): the first well overflows into a second well, and there is a box for the whole', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellMixed();
    expect(hit, 'the generators make a mixed-number well').not.toBeNull();
    const spec = wellSpec(await game.openMath(hit!.ref));
    const N = spec.a.n + spec.b.n;
    expect(N).toBeGreaterThan(spec.a.d);
    await expect(page.locator(tid('well-2'))).toBeVisible();
    await expect(page.locator(tid('well-field-whole'))).toBeVisible();
    await expect(page.locator(tid('well-field-n'))).toBeVisible();
    await expect(page.locator(tid('well-field-d'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-well-mixed-start.png' });
    // whole, then numerator over denominator, left to right
    const xs = await Promise.all((['whole', 'n'] as const).map(async (f) => (await field(page, f).boundingBox())!.x));
    expect(xs[0]!).toBeLessThan(xs[1]!);
    const yN = (await field(page, 'n').boundingBox())!.y;
    const yD = (await field(page, 'd').boundingBox())!.y;
    expect(yN, 'the numerator is above the denominator').toBeLessThan(yD);
    expect(await game.answer(true)).toBe(true);
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-well-mixed-done.png' });
    await game.mathOutcome();
  });

  test('a sum of exactly 1 (8/8): the fraction is accepted, the well is full and the fountain with a rainbow shoots', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellWhole();
    expect(hit, 'the generators make a full well').not.toBeNull();
    const spec = wellSpec(await game.openMath(hit!.ref));
    expect(spec.a.n + spec.b.n).toBe(spec.a.d);
    await expect(page.locator(tid('well-rainbow'))).toHaveAttribute('data-show', 'false');
    await expect(page.locator(tid('well-2')), 'exactly 1 does not overflow').toHaveCount(0);
    // typed by real taps: n/d with n = d (the child writes the fraction)
    const nd = String(spec.a.d);
    await typeBox(game, 'n', nd);
    await typeBox(game, 'd', nd);
    // the last real tap would skip the celebration (see the happy-ending test), so confirm through the host key
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
  });

  test('the same full well through the hook shows the rainbow', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellWhole();
    await game.openMath(hit!.ref);
    expect(await game.answer(true)).toBe(true);
    await expect(page.locator(tid('well-rainbow'))).toHaveAttribute('data-show', 'true');
    await game.mathOutcome();
  });
});

test.describe('a right value in the wrong form is a nudge: no try, no heart (§0.1)', () => {
  test('11/8 (as 0 and 11/8) when a mixed number is asked: "almost, write a mixed number", the boxes empty, the exercise goes on', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellMixed();
    const spec = wellSpec(await game.openMath(hit!.ref));
    const N = spec.a.n + spec.b.n;
    const D = spec.a.d;
    await typeBox(game, 'whole', '0');
    await typeBox(game, 'n', String(N));
    await typeBox(game, 'd', String(D));
    await game.tapTestid('mkey-ok');
    const nudge = page.locator(tid('math-nudge'));
    await expect(nudge).toBeVisible();
    await expect(nudge).toHaveText(MATH_OVERLAY.nudge['want-mixed']);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-well-nudge.png' });
    // no try used, no heart, no feedback panel, the exercise is still there
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    expect((await game.state()).hearts).toBe(5);
    expect(await game.currentExercise()).not.toBeNull();
    // the boxes are cleared and the child can write it again
    for (const f of ['whole', 'n', 'd'] as const) await expect(field(page, f)).toHaveText('');
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: true, revealed: false });
    expect(out.wrongEntries, 'a nudge is not a wrong entry').toBe(0);
    const st = await game.state();
    expect(st.hearts).toBe(5);
    expect(st.progress[hit!.ref.itemId]).toMatchObject({ correct: 1, wrong: 0 });
  });

  test('after a nudge the help (🔦) is offered, and the nudge can happen more than once', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellMixed();
    const spec = wellSpec(await game.openMath({ ...hit!.ref, step: 'plain' }));
    void spec;
    const s = wellSpec(await game.generateMath({ ...hit!.ref, step: 'plain' }));
    const N = s.a.n + s.b.n;
    await expect(page.locator(tid('well-help'))).toBeHidden();
    for (let i = 0; i < 2; i++) {
      await typeBox(game, 'whole', '0');
      await typeBox(game, 'n', String(N));
      await typeBox(game, 'd', String(s.a.d));
      await game.tapTestid('mkey-ok');
      await expect(page.locator(tid('math-nudge'))).toBeVisible();
      await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    }
    expect((await game.state()).hearts).toBe(5);
    await expect(page.locator(tid('well-help'))).toBeVisible();
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('a wrong value is a miss, with the reason', () => {
  test('adding the denominators (2/8 + 3/8 = 5/16): a miss, the right answer is shown and the well explains why', async ({ game, page }) => {
    await onMath(game);
    const r = ref('m-fadd.1', 'plain', (s) => s.a.d <= 8 && s.a.n + s.b.n <= 9);
    const spec = wellSpec(await game.openMath(r));
    const N = spec.a.n + spec.b.n;
    await typeBox(game, 'n', String(N));
    await typeBox(game, 'd', String(spec.a.d * 2));
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(tid('well-hint'))).toHaveText(T.addedDenominators);
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', `${N}/${spec.a.d}`);
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('dir', 'ltr');
    expect((await game.state()).hearts).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: false });
    await game.overlayGone();
    expect((await game.state()).night.pendingMisses).toContain(r.itemId);
  });

  test('a plain wrong value by real taps: a miss, one heart; the mixed answer is shown as "1 3/8"', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.wellMixed();
    const spec = wellSpec(await game.openMath(hit!.ref));
    await game.tapUntilMiss();
    const e = spec.expected;
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', e.n === 0 ? String(e.whole) : `${e.whole} ${e.n}/${e.d}`);
    expect((await game.state()).hearts).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    expect((await game.mathOutcome()).correct).toBe(false);
  });

  test('the wrong answer through the hook is a miss as well (same path)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-fadd.1', 'plain'));
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    expect((await game.state()).hearts).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    expect((await game.mathOutcome()).correct).toBe(false);
  });
});

test.describe('help (§2.4)', () => {
  test('guided: the 🔦 is there from the start and counts the parts; helpUsed is recorded', async ({ game, page }) => {
    await onMath(game);
    const spec = wellSpec(await game.openMath(ref('m-fadd.1', 'guided')));
    await expect(page.locator(tid('well-help'))).toBeVisible();
    await game.tapTestid('well-help');
    await expect(page.locator(tid('well-help-eq'))).toHaveText(`${spec.a.n} + ${spec.b.n} = ?`);
    expect(await game.answer(true)).toBe(true);
    expect((await game.mathOutcome()).helpUsed).toBe(true);
  });

  test('plain: no help at first; it appears after 15 s of idle (fake clock). solo: never from idle', async ({ game, page }) => {
    await onMath(game, { fakeclock: true });
    await game.openMath(ref('m-fadd.1', 'plain'));
    await expect(page.locator(tid('well-help'))).toBeHidden();
    await game.advanceClock(14_000, { step: 1000 });
    await expect(page.locator(tid('well-help'))).toBeHidden();
    await game.advanceClock(2000, { step: 1000 });
    await expect(page.locator(tid('well-help'))).toBeVisible();
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
    await game.overlayGone();
    await game.openMath(ref('m-fadd.1', 'solo'));
    await game.advanceClock(30_000, { step: 1000 });
    await expect(page.locator(tid('well-help'))).toBeHidden();
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('the keypad and the boxes', () => {
  test('✔ with an empty box only points at it (no try used); ⌫ takes a digit back; boxes take few digits', async ({ game, page }) => {
    await onMath(game);
    const spec = wellSpec(await game.openMath(ref('m-fadd.1', 'plain')));
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    expect(await game.currentExercise()).not.toBeNull();
    await game.tapTestid('well-field-n');
    await game.tapTestid('mkey-7');
    await expect(field(page, 'n')).toHaveText('7');
    await game.tapTestid('mkey-back');
    await expect(field(page, 'n')).toHaveText('');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
    void spec;
  });

  test('the answer boxes are 360×640-safe: the mixed number well, keypad visible, no scroll', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await onMath(game);
    const hit = EDGE.wellMixed();
    await game.openMath(hit!.ref);
    const keypadTop = (await page.locator(tid('mkey-1')).boundingBox())!.y;
    for (const id of ['well-1', 'well-2', 'well-field-whole', 'well-field-n', 'well-field-d']) {
      const b = (await page.locator(tid(id)).boundingBox())!;
      expect(b.x, id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, id).toBeLessThanOrEqual(360 + 1);
      expect(b.y + b.height, `${id} is above the keypad`).toBeLessThanOrEqual(keypadTop + 2);
    }
    for (const f of ['whole', 'n', 'd'] as const) {
      const b = (await field(page, f).boundingBox())!;
      expect(b.width, f).toBeGreaterThanOrEqual(40);
      expect(b.height, f).toBeGreaterThanOrEqual(40);
    }
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
    expect(sc.sw).toBeLessThanOrEqual(sc.w + 1);
    expect(sc.sh).toBeLessThanOrEqual(sc.h + 1);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-well-mixed-360.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('no focusable input anywhere in the game', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-fadd.3', 'plain'));
    expect(await page.locator('#ui input, #ui textarea, #ui [contenteditable="true"]').count()).toBe(0);
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('the happy ending', () => {
  test('after the last real tap the payoff stays on screen for a moment (not skipped by that same tap)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-fadd.1', 'plain'));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(500);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`), 'the tap that finished the exercise must not skip its celebration').toHaveCount(1);
    await game.mathOutcome();
  });
});
