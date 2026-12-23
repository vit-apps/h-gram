/**
 * The temple: polygons (E1-P2; plan §E): poly.3/4 including `diag-out` (a diagonal that leaves the polygon is still a
 * diagonal), poly.5 vertex set (a neighbour tap = `drew-side`), poly.7 any valid split, poly.9 a less precise name
 * (`want-precise`). Every level: hook and real taps, right and wrong, partResults.
 */
import { test, expect, tid, onMath, levelMatrix, nudgeText, missShown, feedbackLine, SHOT, runByHook, expectSettled } from './p2-setup';
import { pickP2, tryPickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import { MATH_OVERLAY } from '../../src/i18n/math/overlay';
import { MATH_FEEDBACK } from '../../src/i18n/math/feedback';
import type { PolySpec, MathPart } from '../../src/core/math-types';

const poly = (s: unknown): PolySpec => s as PolySpec;
const adjacent = (n: number, a: number, b: number) => (a + 1) % n === b || (b + 1) % n === a;

test('poly.1 and poly.2: name by the number of sides; two adjacent sides', async ({ game, page }) => {
  const t = trackErrors(page);
  await onMath(game);
  const a = pickP2({ label: 'poly.1', items: ['m-poly.1'], steps: ['plain'], where: (s) => s.game === 'poly' });
  const s = poly(a.spec);
  const nums = s.parts.filter((p) => p.kind === 'number').map((p) => (p as { answer: number }).answer);
  expect(nums, 'sides = vertices = the polygon').toEqual([s.vertices.length, s.vertices.length]);
  await levelMatrix(game, a.ref, { parts: true, noTimed: true });
  const b = pickP2({ label: 'poly.2 plain', items: ['m-poly.2'], steps: ['plain'], where: (x) => x.game === 'poly' });
  const sp = poly(b.spec).parts[0] as Extract<MathPart, { kind: 'side-pair' }>;
  for (const [i, j] of sp.valid) expect(adjacent(poly(b.spec).vertices.length, i, j), 'valid side pairs share a vertex').toBe(true);
  await levelMatrix(game, b.ref, { parts: true, noTimed: true });
  expect(t.errors).toEqual([]);
});

test.describe('poly.3 and poly.4: is it a diagonal', () => {
  test('a diagonal that leaves the polygon (diag-out) IS a diagonal: the right verdict tile is "yes", by hook and by real taps', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'poly.4 diag-out', items: ['m-poly.3', 'm-poly.4'], steps: ['plain', 'solo'], seeds: 400, where: (s) => s.game === 'poly' && s.ask === 'is-diagonal' && s.segment?.kind === 'diag-out' });
    const s = poly(hit.spec);
    const verdict = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const yes = verdict.options[verdict.answer]!;
    expect('term' in yes && yes.term, 'the right verdict names a diagonal, not a "no"').toMatch(/yes|diagonal/);
    await game.openMath(hit.ref);
    await expect(page.locator(tid('poly-seg'))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-poly-diag-out.png` });
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    expect(taps[0]).toBe(`poly-tile-${verdict.answer}`);
    await game.tapSolution();
    await game.finishExercise(true);
    expect((await game.mathOutcome()).correct).toBe(true);
    await levelMatrix(game, hit.ref, { parts: true });
  });

  test('a side is not a diagonal: saying "yes" is a miss with the named line', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'poly.3 side', items: ['m-poly.3'], steps: ['plain'], seeds: 400, where: (s) => s.game === 'poly' && s.ask === 'is-diagonal' && s.segment?.kind === 'side' });
    await game.openMath(hit.ref);
    await game.tapUntilMiss();
    const line = await feedbackLine(page);
    expect(line, 'a tagged slip has its line').toBe(MATH_FEEDBACK['side-is-diagonal']);
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    expect((await game.mathOutcome()).correct).toBe(false);
  });

  test('poly.4 "which shape has no diagonal": four floors, the triangle is the answer; matrix', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'no-diagonal', items: ['m-poly.4'], steps: ['plain'], seeds: 200, where: (s) => s.game === 'poly' && s.ask === 'no-diagonal' });
    const s = poly(hit.spec);
    expect(s.shapes).toHaveLength(4);
    const answer = (s.parts[0] as Extract<MathPart, { kind: 'shape' }>).answer;
    expect(s.shapes![answer]!.length, 'the shape without a diagonal is the triangle').toBe(3);
    expect(s.shapes!.filter((sh) => sh.length === 3)).toHaveLength(1);
    await levelMatrix(game, hit.ref, { parts: true, noTimed: true });
  });
});

test.describe('poly.5: the diagonals from one corner', () => {
  const pick = () => pickP2({ label: 'poly.5', items: ['m-poly.5'], steps: ['plain'], where: (s) => s.game === 'poly' && s.ask === 'diagonals-from' });

  test('the set is every non-adjacent vertex (n − 3), the count part agrees; matrix with partResults', async ({ game }) => {
    await onMath(game);
    const hit = pick();
    const s = poly(hit.spec);
    const set = s.parts[0] as Extract<MathPart, { kind: 'vertex-set' }>;
    const n = s.vertices.length;
    expect(set.answer.length).toBe(n - 3);
    expect(set.answer.every((v) => v !== s.marked && !adjacent(n, s.marked!, v))).toBe(true);
    expect((s.parts[1] as { answer: number }).answer).toBe(n - 3);
    await levelMatrix(game, hit.ref, { parts: true });
  });

  test('tapping a NEIGHBOUR of the lit crystal is the slip drew-side: a miss with its Hebrew line, the floor shows the wall', async ({ game, page }) => {
    await onMath(game);
    const hit = pick();
    const s = poly(hit.spec);
    const n = s.vertices.length;
    const before = await game.state();
    await game.openMath(hit.ref);
    await page.locator(tid(`poly-v-${(s.marked! + 1) % n}`)).tap();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible({ timeout: 6000 });
    expect(await feedbackLine(page)).toBe(MATH_FEEDBACK['drew-side']);
    await page.screenshot({ path: `${SHOT}/e1p2-poly5-drew-side.png` });
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    const out = await game.mathOutcome();
    expect(out.correct).toBe(false);
    expect(out.partResults![0]).toBe(false);
    expect((await game.state()).hearts).toBe(before.hearts - 1);
    expectSettled(await runByHook(game, hit.ref, true), 'right');
  });
});

test.describe('poly.6 and poly.8: the rule and convex', () => {
  test('the rule exercise and the "outside" tile settle by hook and taps', async ({ game }) => {
    await onMath(game);
    for (const level of ['m-poly.6', 'm-poly.8'] as const) {
      const hit = pickP2({ label: level, items: [level], steps: ['plain'], where: (s) => s.game === 'poly' });
      await levelMatrix(game, hit.ref, { parts: true, noTimed: true });
    }
  });
});

test.describe('poly.7: any valid split', () => {
  test('every valid pair is accepted, not only the first one the generator lists', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'poly.7 with 2+ valid splits', items: ['m-poly.7'], steps: ['plain'], seeds: 200, where: (s) => s.game === 'poly' && s.ask === 'split' && (s.parts[0] as { valid: unknown[] }).valid.length >= 2 });
    const part = poly(hit.spec).parts[0] as Extract<MathPart, { kind: 'vertex-pair' }>;
    const [a, b] = part.valid[part.valid.length - 1]!;
    await game.openMath(hit.ref);
    await page.locator(tid(`poly-v-${b}`)).tap();
    await page.locator(tid(`poly-v-${a}`)).tap(); // reversed order: unordered pair
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/, { timeout: 6000 });
    await page.screenshot({ path: `${SHOT}/e1p2-poly7-split.png` });
    await game.finishExercise(true);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    await levelMatrix(game, hit.ref, { parts: true });
  });

  test('two neighbouring vertices are a side, not a split: drew-side', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'poly.7', items: ['m-poly.7'], steps: ['plain'], where: (s) => s.game === 'poly' && s.ask === 'split' });
    await game.openMath(hit.ref);
    await page.locator(tid('poly-v-0')).tap();
    await page.locator(tid('poly-v-1')).tap();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible({ timeout: 6000 });
    expect(await feedbackLine(page)).toBe(MATH_FEEDBACK['drew-side']);
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    await game.mathOutcome();
  });
});

test.describe('poly.9: name the quadrilateral', () => {
  test('a less precise but true name (rectangle for a square) is the nudge want-precise: no try, no heart, then the precise name settles', async ({ game, page }) => {
    await onMath(game);
    const hit = tryPickP2({ label: 'poly.9 with alsoTrue', items: ['m-poly.9'], steps: ['plain', 'solo'], seeds: 400, where: (s) => s.game === 'poly' && s.ask === 'quad-name' && ((s.parts[0] as { alsoTrue?: number[] }).alsoTrue?.length ?? 0) > 0 });
    expect(hit, 'a quad-name with a less precise true name appears within 400 seeds').not.toBeNull();
    const part = poly(hit!.spec).parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const before = await game.state();
    await game.openMath(hit!.ref);
    await page.locator(tid(`poly-tile-${part.alsoTrue![0]}`)).tap();
    await page.waitForTimeout(300);
    expect(await missShown(page), 'a true but less precise name is not a miss').toBe(false);
    expect(await nudgeText(page)).toBe(MATH_OVERLAY.nudge['want-precise']);
    await page.screenshot({ path: `${SHOT}/e1p2-poly9-want-precise.png` });
    expect((await game.state()).hearts).toBe(before.hearts);
    await page.locator(tid(`poly-tile-${part.answer}`)).tap();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/, { timeout: 6000 });
    await game.finishExercise(true);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    expect(out.wrongEntries, 'a nudge is not a wrong entry').toBe(0);
    await levelMatrix(game, hit!.ref, { parts: true });
  });

  test('a wrong name is a miss', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'poly.9', items: ['m-poly.9'], steps: ['plain'], where: (s) => s.game === 'poly' });
    await levelMatrix(game, hit.ref, { parts: true, noTimed: true });
  });
});
