/**
 * Rounding and estimating (E1-P2; plan §E): round.1 station tiles, the round.3 four-field table, round.4 estimate.
 * Oracle: round half up, computed here with integer arithmetic.
 */
import { test, expect, tid, onMath, levelMatrix, SHOT, expectSettled, runByTaps } from './p2-setup';
import { pickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { RoundSpec, MathPart } from '../../src/core/math-types';

const round = (s: unknown): RoundSpec => s as RoundSpec;
const roundTo = (n: number, place: number): number => Math.floor((n + place / 2) / place) * place;
const KEYS = ['tens', 'hundreds', 'thousands', 'ten-thousands'];
const PLACES = [10, 100, 1000, 10000];

/** Rounds only: the expected values of the parts, whichever their kind (number answer or the tile's option). */
function expectedValues(s: RoundSpec): number[] {
  return s.parts.map((p: MathPart) => (p.kind === 'number' ? p.answer : NaN));
}

test('round.1 at guided: two stations (the lower and the upper ten) as tiles; the right station is the nearest', async ({ game, page }) => {
  const t = trackErrors(page);
  await onMath(game);
  const hit = pickP2({ label: 'round.1 guided', items: ['m-round.1'], steps: ['guided'], where: (s) => s.game === 'round' });
  const s = round(hit.spec);
  const part = s.parts[0]!;
  expect(part.kind).toBe('tile');
  const tile = part as Extract<MathPart, { kind: 'tile' }>;
  const lower = Math.floor(s.n / 10) * 10;
  const want = roundTo(s.n, 10);
  expect([lower, lower + 10]).toContain(want);
  expect(tile.answer, 'tile 0 is the lower station, tile 1 the upper').toBe(want === lower ? 0 : 1);
  await game.openMath(hit.ref);
  await expect(page.locator(tid('round-station-0'))).toBeVisible();
  await expect(page.locator(tid('round-station-1'))).toBeVisible();
  await expect(page.locator(tid('round-n'))).toContainText(String(s.n).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/e1p2-round1-guided.png` });
  const taps = (await game.mathTaps())!.map((x) => x.testid);
  expect(taps).toEqual([`round-station-${tile.answer}`]);
  await game.answer(true);
  await game.finishExercise(true);
  await game.mathOutcome();
  await levelMatrix(game, hit.ref, { parts: true });
  expect(t.errors).toEqual([]);
});

test('round.1 and round.2 plain: the rounded number by the keypad; half rounds up (…5 goes up)', async ({ game }) => {
  await onMath(game);
  const half = pickP2({ label: 'a number ending in 5', items: ['m-round.1'], steps: ['plain'], seeds: 200, where: (s) => s.game === 'round' && s.n % 10 === 5 });
  const s = round(half.spec);
  expect(expectedValues(s)[0]).toBe(roundTo(s.n, 10));
  expect(expectedValues(s)[0]! % 10).toBe(0);
  expect(expectedValues(s)[0]! > s.n, 'a 5 rounds up').toBe(true);
  await levelMatrix(game, half.ref, { parts: true });
  await game.setState((st) => { st.hearts = 5; }); // a right streak heals one heart; the next matrix starts from a known count
  const two = pickP2({ label: 'round.2', items: ['m-round.2'], steps: ['plain'], where: (x) => x.game === 'round' });
  expect(expectedValues(round(two.spec))[0]).toBe(roundTo(round(two.spec).n, 100));
  await levelMatrix(game, two.ref, { parts: true, noTimed: true });
});

test.describe('round.3: the four-field table', () => {
  test('one number rounded to tens, hundreds, thousands and ten-thousands; every answer against the oracle', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'round.3 plain', items: ['m-round.3'], steps: ['plain'], where: (s) => s.game === 'round' });
    const s = round(hit.spec);
    expect(s.places).toEqual(PLACES);
    expect(s.parts.map((p) => p.key)).toEqual(KEYS);
    expectedValues(s).forEach((v, i) => expect(v, `place ${PLACES[i]}`).toBe(roundTo(s.n, PLACES[i]!)));
    await game.openMath(hit.ref);
    for (let i = 0; i < 4; i++) await expect(page.locator(tid(`round-field-${i}`))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-round3-table.png` });
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });

  test('matrix with partResults: four parts reported, a miss names the part that failed', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'round.3', items: ['m-round.3'], steps: ['plain'], where: (s) => s.game === 'round' });
    await levelMatrix(game, hit.ref, { parts: true });
    const run = await runByTaps(game, hit.ref, { wrong: true });
    expectSettled(run, 'miss');
    expect(run.outcome.partResults).toHaveLength(4);
  });
});

test.describe('round.4: the product estimate', () => {
  test('the estimate is the product of the rounded factors (the exercise tile, then its value)', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'round.4 plain', items: ['m-round.4'], steps: ['plain'], where: (s) => s.game === 'round' });
    const s = round(hit.spec);
    const [a, b] = s.product!;
    const est = s.parts.find((p) => p.key === 'estimate') as Extract<MathPart, { kind: 'number' }>;
    const top = (n: number) => { const p = 10 ** (String(n).length - 1); return roundTo(n, p); };
    expect(est.answer, 'the estimate of the rounded factors').toBe(top(a) * top(b));
    await levelMatrix(game, hit.ref, { parts: true });
  });

  test('round.4 solo asks only for the estimate; guided has the exercise tile first', async ({ game, page }) => {
    await onMath(game);
    const solo = pickP2({ label: 'round.4 solo', items: ['m-round.4'], steps: ['solo'], where: (s) => s.game === 'round' });
    expect(round(solo.spec).parts.map((p) => p.key)).toEqual(['estimate']);
    const guided = pickP2({ label: 'round.4 guided', items: ['m-round.4'], steps: ['guided'], where: (s) => s.game === 'round' });
    expect(round(guided.spec).parts.map((p) => p.key)).toEqual(['exercise', 'estimate']);
    await game.openMath(guided.ref);
    await expect(page.locator(tid('round-opt-0'))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-round4-guided.png` });
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
    await levelMatrix(game, solo.ref, { parts: true, noTimed: true });
  });
});
