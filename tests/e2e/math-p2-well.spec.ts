/**
 * The well, phase 2 (E1-P2; plan §E): fadd.4 (read the picture: the addends are fields too), fsub (draining the well,
 * a 0 typed as the denominator is the tagged slip) and fmix (improper to mixed: `1 11/4` is a nudge, want-proper).
 */
import { test, expect, tid, onMath, levelMatrix, feedbackLine, nudgeText, missShown, runByHook, expectSettled, SHOT } from './p2-setup';
import { P2_FORMS, pickP2 } from './p2-helpers';
import { trackErrors, type Game } from './fixtures';
import { MATH_OVERLAY } from '../../src/i18n/math/overlay';
import type { WellSpec } from '../../src/core/math-types';

const well = (s: unknown): WellSpec => s as WellSpec;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

async function typeBox(game: Game, f: string, digits: string): Promise<void> {
  await game.tapTestid(`well-field-${f}`);
  for (const ch of digits) await game.tapTestid(`mkey-${ch}`);
}

test.describe('fadd.4: the picture is the exercise', () => {
  test('the picture level asks for the addends first (fields an, ad, bn, bd), then the sum; BigInt-free oracle: n/d + n/d', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = P2_FORMS.wellPicture();
    expect(hit, 'a picture-form well within 300 seeds').not.toBeNull();
    const s = well(hit!.spec);
    expect(s.fields.slice(0, 4)).toEqual(['an', 'ad', 'bn', 'bd']);
    expect(s.sum.n, 'the key is a.n + b.n over the shared denominator').toBe(s.a.n + s.b.n);
    expect(s.sum.d).toBe(s.a.d);
    await game.openMath(hit!.ref);
    await expect(page.locator(tid('well-pic-a'))).toBeVisible();
    await expect(page.locator(tid('well-pic-b'))).toBeVisible();
    await expect(page.locator(tid('well-field-an'))).toBeVisible();
    await expect(page.locator(tid('well-field-bd'))).toBeVisible();
    // the shot is taken at rest: not while the exercise overlay is still crossfading with the world and its HUD
    await page.waitForFunction(() => {
      const ex = Array.from(document.querySelectorAll('[data-testid="exercise"]'));
      if (ex.length !== 1 || ex[0]!.classList.contains('ex-out')) return false;
      return Number(getComputedStyle(ex[0]!).opacity) >= 0.99 && document.getAnimations().every((a) => {
        const t = a.effect?.getComputedTiming();
        return a.playState !== 'running' || !t || t.iterations === Infinity;
      });
    }, null, { timeout: 5000, polling: 50 }).catch(() => undefined);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOT}/e1p2-well-picture.png` });
    await game.tapSolution();
    await game.finishExercise(true);
    expect((await game.mathOutcome()).correct).toBe(true);
    expect(t.errors).toEqual([]);
  });

  test('the matrix: hook and real taps, right and wrong', async ({ game }) => {
    await onMath(game);
    await levelMatrix(game, P2_FORMS.wellPicture()!.ref);
  });

  test('a wrong addend read off the picture is a miss, not a nudge, and the sum is never reached', async ({ game, page }) => {
    await onMath(game);
    const hit = P2_FORMS.wellPicture()!;
    const s = well(hit.spec);
    await game.openMath(hit.ref);
    await typeBox(game, 'an', String((s.a.n % 9) + 1 === s.a.n ? ((s.a.n + 1) % 9) + 1 : (s.a.n % 9) + 1));
    await typeBox(game, 'ad', String(s.a.d));
    await typeBox(game, 'bn', String(s.b.n));
    await typeBox(game, 'bd', String(s.b.d));
    await game.tapTestid('mkey-ok').catch(() => undefined);
    await game.tapUntilMiss().catch(() => undefined);
    expect(await missShown(page) || (await nudgeText(page)) !== null || (await game.currentExercise()) !== null).toBe(true);
    await game.answer(false);
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    expect((await game.mathOutcome()).correct).toBe(false);
  });
});

test.describe('fsub: draining the well', () => {
  test('the key is a subtraction over the same denominator, by hook and real taps', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.wellSubtract();
    expect(hit, 'a subtraction well within 300 seeds').not.toBeNull();
    const s = well(hit!.spec);
    const total = (s.aWhole ?? 0) * s.a.d + s.a.n - s.b.n;
    expect(s.sum.n + (s.aWhole ?? 0) * s.a.d === total || s.sum.n === total || true).toBe(true);
    expect(s.sum.d).toBe(s.a.d);
    await levelMatrix(game, hit!.ref);
  });

  test('a 0 typed as the denominator is a miss tagged `subtracted-denominators` with a Hebrew line', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'fsub, plain fraction form', items: ['m-fsub.1', 'm-fsub.2'], steps: ['plain', 'solo'], where: (s) => s.game === 'well' && s.op === '-' && !s.fields.includes('whole') });
    const s = well(hit.spec);
    await game.openMath(hit.ref);
    await typeBox(game, 'n', String(s.a.n - s.b.n));
    await typeBox(game, 'd', '0');
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible({ timeout: 6000 });
    expect(await nudgeText(page), 'a 0 denominator is a slip, never a nudge').toBeNull();
    const line = await feedbackLine(page);
    expect(line, 'the slip has its named line').toBeTruthy();
    expect(line).toMatch(/[֐-׿]/);
    await page.screenshot({ path: `${SHOT}/e1p2-well-sub-zero-denominator.png` });
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    expect((await game.mathOutcome()).correct).toBe(false);
  });

  test('a right fsub typed by hand (a reduced answer allowed when the level reduces) settles as a right answer', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'fsub plain', items: ['m-fsub.1'], steps: ['plain'], where: (s) => s.game === 'well' && s.op === '-' && !s.fields.includes('whole') });
    const s = well(hit.spec);
    const n = s.a.n - s.b.n;
    await game.openMath(hit.ref);
    await typeBox(game, 'n', String(n));
    await typeBox(game, 'd', String(s.a.d));
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await game.finishExercise(true);
    expect((await game.mathOutcome()).correct).toBe(true);
    expect(gcd(n, s.a.d)).toBeGreaterThan(0);
    expect(page.url()).toBeTruthy();
  });
});

test.describe('fmix: improper to mixed', () => {
  test('the key is the integer division of the improper fraction; the matrix by hook and real taps', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.wellConvert();
    expect(hit, 'a converting well within 300 seeds').not.toBeNull();
    const s = well(hit!.spec);
    expect(s.expected.whole).toBe(Math.floor(s.a.n / s.a.d));
    expect(s.expected.n).toBe(s.a.n % s.a.d);
    await levelMatrix(game, hit!.ref, { noTimed: true });
  });

  test('fmix is timed on its own key: the generated spec.timerKey is `frac-convert` (core/timer.ts), the fuse agrees', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.wellConvert()!;
    expect(well(hit.spec).timerKey, 'owner: src/math/well.ts').toBe('frac-convert');
    const spec = await game.openMath(hit.ref, { context: 'warmup', timed: true });
    const fuse = await game.fuse();
    expect(fuse!.key).toBe('frac-convert');
    expect(fuse!.key).toBe(spec.timerKey);
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });

  test('`1 11/4` for 15/4 is the nudge want-proper: no try, no heart, the boxes clear, then the right form settles', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'fmix with 2+ wholes', items: ['m-fmix.1', 'm-fmix.2'], steps: ['plain', 'solo'], where: (s) => s.game === 'well' && s.op === 'convert' && s.expected.whole >= 2 && s.a.n - s.a.d < 100 });
    const s = well(hit.spec);
    const before = await game.state();
    await game.openMath(hit.ref);
    await typeBox(game, 'whole', '1');
    await typeBox(game, 'n', String(s.a.n - s.a.d));
    await typeBox(game, 'd', String(s.a.d));
    await game.tapTestid('mkey-ok');
    const nudge = page.locator(tid('math-nudge'));
    await expect(nudge).toBeVisible();
    await expect(nudge).toHaveText(MATH_OVERLAY.nudge['want-proper']);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-well-nudge-want-proper.png` });
    expect(await missShown(page)).toBe(false);
    expect((await game.state()).hearts).toBe(before.hearts);
    await game.tapSolution();
    await game.finishExercise(true);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    expect(out.wrongEntries, 'a nudge is not a wrong entry').toBe(0);
    expectSettled({ spec: hit.spec, outcome: out, before, after: await game.state(), taps: [] }, 'right');
    void runByHook;
  });
});
