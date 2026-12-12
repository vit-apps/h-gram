import { test, expect, tid } from './fixtures';

/** Review Focus #5: hearts at 0 -> rest screen -> recovery; mobs and the boss cannot be fought. */
test('hearts: 0 hearts forces rest, blocks mobs and boss, and recovery heals', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.hearts = 1; });
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  await game.answer(false);
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
  await page.locator(tid('exercise-continue')).click();
  // 0 hearts -> straight to the rest screen (no golden-apple, no next exercise)
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'recovery');
  expect((await game.state()).hearts).toBe(0);
  const st0 = await game.state();
  expect(st0.inventory.dirt).toBeGreaterThan(0); // nothing is taken away

  // the world offers only rest while at 0 hearts
  await game.go('world');
  await expect(page.locator(tid('rest-banner'))).toBeVisible();
  await page.locator(tid('btn-mining')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'recovery');

  // recovery: easy exercises, no heart loss, heals
  await page.locator(tid('recovery-start')).click();
  await game.waitExercise();
  await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
  await game.solveByTaps(false);
  await page.waitForSelector(tid('exercise'), { state: 'detached' });
  await expect(page.locator(tid('recovery-done'))).toBeVisible();
  expect((await game.state()).hearts).toBeGreaterThanOrEqual(1);
  await page.locator(tid('recovery-done')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  await expect(page.locator(tid('rest-banner'))).toHaveCount(0);
});

test('hearts: a wrong answer in recovery costs nothing', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.hearts = 0; });
  await game.go('recovery');
  await page.locator(tid('recovery-start')).click();
  await game.waitExercise();
  await game.answer(false);
  await page.locator(tid('exercise-continue')).click();
  expect((await game.state()).hearts).toBe(0);
  await game.waitExercise();
  await game.answer(true);
  await expect(page.locator(tid('recovery-done'))).toBeVisible();
  expect((await game.state()).hearts).toBe(1);
});

test('hearts: mobs and the boss cannot be started at 0 hearts', async ({ game, page }) => {
  await game.open();
  const ids = ['w-door', 'w-bed'];
  await game.setState((st) => {
    st.hearts = 0;
    st.night = { active: true, mobs: ['w-door', 'w-bed'], lastNightDay: null, pendingMisses: [] };
  });
  await game.go('world');
  await expect(page.locator(tid('night-banner'))).toBeVisible();
  await game.go('night');
  expect(ids.length).toBe(2);
  const first = page.locator(tid('mob-fight-0'));
  await first.click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'recovery');
  expect(await page.locator(tid('exercise')).count()).toBe(0);
  expect((await game.state()).night.mobs.length).toBe(2);

  await game.go('boss');
  await expect(page.locator(tid('boss-fight'))).toBeDisabled();
});

test('hearts: a shield absorbs the first mistake of a round', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory.shield = 1; });
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  await game.answer(false);
  await expect(page.locator(tid('shield-note'))).toBeVisible();
  expect((await game.state()).hearts).toBe(5);
});
