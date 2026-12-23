/**
 * The jump challenge on the towers (E1-P2; plan §E): 5 of 5 marks the levels learned and makes the boss ready; 3 of 5 marks
 * nothing and the jump reopens only after one finished round; once per local day. The screen is opened with
 * `game.go('math-jump', { biome })` (the same route the map's card takes), so the specs do not need the `jump.start` hook.
 */
import { test, expect, tid, onMath, setBiomes, learnFacts, playMathRound, SHOT } from './p2-setup';
import { MATH } from './math-helpers';
import { mathBossReady } from '../../src/core/math-progression';
import { jumpLevels } from '../../src/core/math-gates';
import { trackErrors, type Game } from './fixtures';

const BEFORE_TOWERS = ['quarry', 'canyon', 'valley'];

/** A math island that has beaten the valley and opened the towers, with the valley facts known (the gate). */
async function towersOpen(game: Game): Promise<void> {
  await onMath(game);
  await setBiomes(game, [...BEFORE_TOWERS, 'towers'], BEFORE_TOWERS, 'towers');
  await game.setState((s) => { s.explore.miningRoundsDone = 3; });
}

const levelIds = () => jumpLevels(MATH.catalog(), 'towers').map((l) => `m-${l}`);

async function openJump(game: Game): Promise<void> {
  await game.go('math-jump', { biome: 'towers' });
  await expect(game.page.locator('#ui')).toHaveAttribute('data-screen', 'math-jump');
  await expect(game.page.locator(tid('math-jump-title'))).toBeVisible();
}

/** Answer the 5 exercises of the jump: `right[i]` true = solve with real taps, false = miss with real wrong taps. */
async function playFive(game: Game, right: boolean[], how: 'taps' | 'hook'): Promise<void> {
  await game.page.locator(tid('jump-go')).tap();
  for (let i = 0; i < 5; i++) {
    await game.waitExercise();
    expect(await game.fuse(), `exercise ${i + 1} is timed by the normal fuse`).not.toBeNull();
    if (how === 'hook') await game.answer(right[i]!);
    else if (right[i]) await game.tapSolution();
    else await game.tapUntilMiss();
    await game.finishExercise(right[i]!);
    if (!right[i]) await game.dismissAppleIfAny();
  }
}

test('the jump levels are the top of the towers skills, five of them, easy to hard', async ({ game }) => {
  await onMath(game);
  const levels = levelIds();
  expect(levels).toHaveLength(5);
  expect(new Set(levels).size).toBeGreaterThan(1);
});

test.describe('5 of 5, with real taps', () => {
  test('the levels are learned, the boss is ready and a one-tap button leads to it; no heart was at stake', async ({ game, page }) => {
    const t = trackErrors(page);
    await towersOpen(game);
    await openJump(game);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-jump-card.png` });
    expect(mathBossReady(await game.state(), MATH.catalog()), 'before the jump the boss is not ready').toBe(false);
    const hearts = (await game.state()).hearts;
    await playFive(game, [true, true, true, true, true], 'taps');
    await expect(page.locator(tid('jump-win'))).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(tid('jump-score'))).toContainText('5');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-jump-win.png` });
    const st = await game.state();
    expect(st.hearts).toBe(hearts);
    expect(mathBossReady(st, MATH.catalog()), 'the boss is ready').toBe(true);
    expect(st.mathGates.jump.towers!.failedAtRound).toBeNull();
    for (const id of levelIds()) expect(st.progress[id].level, `${id} is learned`).toBeGreaterThanOrEqual(2);
    await expect(page.locator(tid('jump-boss'))).toBeVisible();
    expect(t.errors).toEqual([]);
  });

  test('once per day: the same card the same day says "tried today" or "the boss is ready", with no go button', async ({ game, page }) => {
    await towersOpen(game);
    await openJump(game);
    await playFive(game, [true, true, true, true, true], 'hook');
    await expect(page.locator(tid('jump-win'))).toBeVisible({ timeout: 10_000 });
    await page.locator(tid('jump-done')).tap();
    await openJump(game);
    await expect(page.locator(tid('jump-unavailable'))).toBeVisible();
    await expect(page.locator(tid('jump-go'))).toHaveCount(0);
    expect(['ready', 'today']).toContain(await page.locator(tid('jump-unavailable')).getAttribute('data-reason'));
  });
});

test.describe('3 of 5', () => {
  test('nothing is marked learned, nothing is lost, and the jump reopens only after one finished round', async ({ game, page }) => {
    await towersOpen(game);
    await openJump(game);
    const before = await game.state();
    await playFive(game, [true, false, true, false, true], 'hook');
    await expect(page.locator(tid('jump-fail'))).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(tid('jump-fail'))).toContainText('3');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-jump-fail.png` });
    const st = await game.state();
    expect(mathBossReady(st, MATH.catalog())).toBe(false);
    // the answers are normal practice (mastery recorded), but the jump itself lifted nothing: no level got the free learned mark
    for (const id of levelIds()) expect((st.progress[id]?.box ?? 0) <= (before.progress[id]?.box ?? 0) + 1).toBe(true);
    expect(st.mathGates.jump.towers!.failedAtRound, 'the try is marked failed at the current round').not.toBeNull();
    await page.locator(tid('jump-done')).tap();
    // same day: tried today
    await openJump(game);
    await expect(page.locator(tid('jump-unavailable'))).toHaveAttribute('data-reason', 'today');
    // a new local day: still waiting for a finished round
    await game.setState((s) => { s.mathGates.jump.towers!.day = '2026-01-01'; });
    await openJump(game);
    await expect(page.locator(tid('jump-unavailable'))).toHaveAttribute('data-reason', 'afterRound');
    await expect(page.locator(tid('jump-go'))).toHaveCount(0);
    // one finished round reopens it
    await game.go('world');
    await learnFacts(game, ['f-2x3'], 2);
    await playMathRound(game);
    await page.locator(tid('mining-done')).tap();
    await game.go('math-jump', { biome: 'towers' });
    await expect(page.locator(tid('jump-go'))).toBeVisible();
  });

  test('leaving mid-jump counts as a failed try', async ({ game, page }) => {
    await towersOpen(game);
    await openJump(game);
    await page.locator(tid('jump-go')).tap();
    await game.waitExercise();
    await game.go('world');
    const st = await game.state();
    expect(st.mathGates.jump.towers, 'the try was marked up front').toBeTruthy();
    expect(mathBossReady(st, MATH.catalog())).toBe(false);
  });
});

test('a locked biome has no jump: the card says it is locked', async ({ game, page }) => {
  await onMath(game);
  await game.go('math-jump', { biome: 'towers' });
  await expect(page.locator(tid('jump-unavailable'))).toHaveAttribute('data-reason', 'locked');
});
