/**
 * Tower, phase 2 (E1-P2; plan §E): mul.5 (zero tens, zero-times) and mul.6 (estimate first). A wrong estimate is never a
 * miss (gameplay §2.5); the right one is a plain step. Oracles are BigInt products computed here.
 */
import { test, expect, tid, onMath, levelMatrix, runByHook, runByTaps, expectSettled, nudgeText, missShown } from './p2-setup';
import { P2_FORMS, pickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { TowerSpec } from '../../src/core/math-types';

const tower = (s: unknown): TowerSpec => s as TowerSpec;

test.describe('mul.5', () => {
  test('a product with a zero tens digit: the floors and the product agree with BigInt, by hook and real taps', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = pickP2({ label: 'mul.5 with a zero tens digit in a', items: ['m-mul.5'], steps: ['plain'], where: (s) => s.game === 'tower' && String(s.a)[1] === '0' });
    const s = tower(hit.spec);
    expect(BigInt(s.answer)).toBe(BigInt(s.a) * BigInt(s.b));
    const sum = s.floors.reduce((acc, f) => acc + BigInt(f.value) * 10n ** BigInt(f.shift), 0n);
    expect(sum, 'the floors add up to the product').toBe(BigInt(s.answer));
    await levelMatrix(game, hit.ref);
    expect(t.errors).toEqual([]);
  });

  test('the zero floor shows its pre-laid grey 0 and the child never has to type it', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'mul.5 shifted floor', items: ['m-mul.5'], steps: ['guided', 'plain'], where: (s) => s.game === 'tower' && s.floors.some((f) => f.shift === 1) });
    await game.openMath(hit.ref);
    await expect(page.locator(tid('placeholder-zero')).first()).toBeVisible();
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });
});

test.describe('mul.6: the estimate', () => {
  test('the estimate is the product of the rounded factors (BigInt) and is one of three distinct tiles', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.towerEstimate();
    expect(hit, 'a tower with an estimate within 300 seeds').not.toBeNull();
    const s = tower(hit!.spec);
    const e = s.estimate!;
    expect(BigInt(e.factors[0]) * BigInt(e.factors[1])).toBe(BigInt(e.value));
    expect(e.options.length).toBe(3);
    expect(new Set(e.options).size).toBe(3);
    expect(e.options).toContain(e.value);
  });

  test('a WRONG estimate tile is never a miss: no feedback panel, no heart, the game names the right estimate and goes on building', async ({ game, page }) => {
    await onMath(game);
    const hit = P2_FORMS.towerEstimate()!;
    const s = tower(hit.spec);
    const before = await game.state();
    await game.openMath(hit.ref);
    const wrongIdx = s.estimate!.options.findIndex((o) => o !== s.estimate!.value);
    const rightIdx = s.estimate!.options.findIndex((o) => o === s.estimate!.value);
    await page.locator(tid(`estimate-tile-${wrongIdx}`)).tap();
    await page.waitForTimeout(250);
    expect(await missShown(page), 'a wrong estimate is not a miss').toBe(false);
    expect((await game.state()).hearts, 'no heart for a wrong estimate').toBe(before.hearts);
    await expect(page.locator(tid('exercise'))).toBeVisible();
    // the game names the right estimate and moves on to building the tower: the tiles are gone, the exercise is open
    expect(rightIdx).toBeGreaterThanOrEqual(0);
    await expect(page.locator(tid(`estimate-tile-${rightIdx}`))).toBeHidden();
    await expect(page.locator(tid('tower-estimate-line'))).toContainText(/[0-9]/);
    const line = await nudgeText(page);
    if (line !== null) expect(line).toMatch(/[֐-׿]/);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    const out = await game.mathOutcome();
    expect(out.correct, 'a wrong estimate then a right product is a right exercise').toBe(true);
  });

  test('the level matrix with the estimate (hook right and wrong, real taps right and wrong)', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.towerEstimate()!;
    await levelMatrix(game, hit.ref);
  });

  test('real taps: the solution taps start with the RIGHT estimate tile, then the digits', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.towerEstimate()!;
    const s = tower(hit.spec);
    const run = await runByTaps(game, hit.ref);
    expectSettled(run, 'right');
    const rightIdx = s.estimate!.options.findIndex((o) => o === s.estimate!.value);
    expect(run.taps[0]).toBe(`estimate-tile-${rightIdx}`);
  });

  test('a wrong product after the right estimate is a normal miss, and the next exercise is clean', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.towerEstimate()!;
    expectSettled(await runByTaps(game, hit.ref, { wrong: true }), 'miss');
    expectSettled(await runByHook(game, hit.ref, true), 'right');
  });
});
