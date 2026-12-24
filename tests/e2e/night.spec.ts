import { test, expect, tid } from './fixtures';

/** Misses become night mobs; spelling the word defeats the mob; the last one brings the day. */
test('night: five missed words summon mobs; fighting them brings the day back', async ({ game, page }) => {
  await game.open();
  // Not the very first night (that one comes at 3 misses, see game-rules-tuning.md).
  await page.evaluate(() => {
    const hg = (window as any).__hgram;
    const s = hg.state();
    s.night.lastNightDay = '2026-01-01';
    hg.setState({ night: s.night });
  });
  // real misses: wrong answers in a round (golden apple declined)
  await page.locator(tid('btn-mining')).click();
  for (let i = 0; i < 3; i++) {
    await game.answerAndClose(false);
    await game.dismissAppleIfAny();
  }
  await game.answerAndClose(true);
  await game.answerAndClose(true);
  await page.locator(tid('mining-done')).click();
  let st = await game.state();
  expect(st.night.pendingMisses.length).toBe(3);
  expect(st.night.active).toBe(false);

  // two more misses (as if from a second session); the world mount starts the night
  const extra = Object.keys(st.progress).filter((id) => !st.night.pendingMisses.includes(id)).slice(0, 2);
  expect(extra.length).toBe(2);
  await game.setState((s) => { s.hearts = 5; });
  await page.evaluate((ids) => {
    const hg = (window as any).__hgram;
    const s = hg.state();
    s.night.pendingMisses = [...s.night.pendingMisses, ...ids];
    hg.setState({ night: s.night });
  }, extra);
  await game.go('world');
  await expect(page.locator(tid('night-banner'))).toBeVisible();
  st = await game.state();
  expect(st.night.active).toBe(true);
  expect(st.night.mobs.length).toBe(5);
  expect((await page.evaluate(() => (window as any).__hgram.world())).night).toBe(true);
  expect((await page.evaluate(() => (window as any).__hgram.world())).mobs).toBe(5);

  await page.locator(tid('night-banner')).click({ force: true });
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'night');
  await expect(page.locator(tid('mob-card'))).toHaveCount(5);

  // first mob by real taps, the rest through the hook
  await page.locator(tid('mob-fight-0')).click();
  await game.solveByTaps(false);
  await game.overlayGone();
  await expect(page.locator(tid('mob-card'))).toHaveCount(4);
  for (let left = 4; left > 0; left--) {
    // the night screen sends us to the world when the last mob is gone
    await page.locator(tid('mob-fight-0')).click();
    await game.answerAndClose(true);
    if (left > 1) await expect(page.locator(tid('mob-card'))).toHaveCount(left - 1);
  }
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  st = await game.state();
  expect(st.night.active).toBe(false);
  expect(st.night.mobs.length).toBe(0);
  await expect.poll(async () => (await page.evaluate(() => (window as any).__hgram.world())).night).toBe(false);
  await expect.poll(async () => (await page.evaluate(() => (window as any).__hgram.world())).mobs).toBe(0);
});

test('night: a wrong answer against a mob costs a heart and the mob stays', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => {
    st.night = { active: true, mobs: ['w-door'], lastNightDay: null, pendingMisses: [] };
  });
  await game.go('night');
  await page.locator(tid('mob-fight-0')).click();
  await game.waitExercise();
  await game.answer(false);
  await page.locator(tid('exercise-continue')).click();
  await game.dismissAppleIfAny();
  const st = await game.state();
  expect(st.hearts).toBe(4);
  expect(st.night.mobs).toEqual(['w-door']);
});

/**
 * Review fix: the mob picker never shows through a live exercise. While the overlay is open (even during its
 * fade-in) the night panel is hidden; when the fight ends the picker is back.
 */
test('night: only the exercise or the mob picker is visible, never both', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => {
    st.night = { active: true, mobs: ['w-door', 'w-bed'], lastNightDay: null, pendingMisses: [] };
  });
  await game.go('night');
  await expect(page.locator(tid('mob-list'))).toBeVisible();
  await page.locator(tid('mob-fight-0')).click();
  // checked at once, while the overlay is still fading in: the picker must already be gone
  await page.waitForSelector(`${tid('exercise')}:not(.ex-out)`);
  await expect(page.locator(tid('mob-list'))).toBeHidden({ timeout: 100 });
  await expect(page.locator('.night-panel')).toBeHidden({ timeout: 100 });
  await game.waitExercise();
  await expect(page.locator(tid('exercise'))).toBeVisible();
  expect(await game.answer(true)).toBe(true);
  await game.finishExercise(true);
  await expect(page.locator(tid('mob-list'))).toBeVisible();
  await expect(page.locator(tid('exercise'))).toHaveCount(0);
});

/** ADR-0043: at night the island is still safe to look at. Only the spelling fight can cost a heart. */
test('night: the island at night shows the banner, costs nothing and the banner opens the night screen', async ({ game, page }) => {
  const { openFlat, dbg } = await import('./world-helpers');
  await openFlat(game, {
    half: 6,
    state: (st) => { st.night = { active: true, mobs: ['w-door', 'w-bed'], lastNightDay: null, pendingMisses: [] }; st.hearts = 5; },
  });
  expect((await dbg(page)).night).toBe(true);
  expect((await dbg(page)).approaching, 'no creature moves during the first seconds').toBe(false);
  expect((await game.state()).hearts).toBe(5);
  await expect(page.locator(tid('night-banner'))).toBeVisible();
  await page.locator(tid('night-banner')).click({ force: true });
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'night');
  await expect(page.locator(tid('mob-card'))).toHaveCount(2);
});
