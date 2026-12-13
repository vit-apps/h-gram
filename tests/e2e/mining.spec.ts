import { test, expect, tid, trackErrors } from './fixtures';

test('mining: a round of 5 answered through the hook rewards drops and XP', async ({ game, page }) => {
  const t = trackErrors(page);
  await game.open();
  const before = await game.state();
  await page.locator(tid('btn-mining')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
  for (let i = 0; i < 5; i++) {
    const spec = await game.answerAndClose(true);
    expect(spec.answer.length).toBeGreaterThan(0);
  }
  await expect(page.locator(tid('mining-summary'))).toBeVisible();
  await expect(page.locator(tid('mining-score'))).toContainText('5');
  const after = await game.state();
  expect(after.stats.totalExercises).toBe(before.stats.totalExercises + 5);
  expect(after.stats.totalCorrect).toBe(before.stats.totalCorrect + 5);
  expect(after.xp).toBeGreaterThan(before.xp);
  expect(Object.keys(after.progress).length).toBe(5);
  expect(after.hearts).toBe(5);
  const invBefore = Object.values(before.inventory).reduce((a: number, b) => a + (b as number), 0);
  const invAfter = Object.values(after.inventory).reduce((a: number, b) => a + (b as number), 0);
  expect(invAfter).toBeGreaterThan(invBefore);
  await page.locator(tid('mining-done')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  expect(t.errors).toEqual([]);
});

test('mining: two rounds solved with real taps on tiles, options and the keyboard', async ({ game, page }) => {
  const t = trackErrors(page);
  await game.open();
  const types = new Set<string>();
  await page.locator(tid('btn-mining')).click();
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 5; i++) {
      const spec = await game.solveByTaps(false);
      types.add(spec.type);
      await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
      await game.overlayGone();
    }
    await expect(page.locator(tid('mining-summary'))).toBeVisible();
    await expect(page.locator(tid('mining-score'))).toContainText('5');
    if (round === 0) await page.locator(tid('mining-again')).click();
  }
  const st = await game.state();
  expect(st.stats.totalExercises).toBe(10);
  expect(st.stats.totalCorrect).toBe(10);
  expect(st.hearts).toBe(5);
  expect(types.size).toBeGreaterThan(0);
  expect(t.errors).toEqual([]);
});

test('mining: wrong answer shows the right spelling, costs a heart, offers the golden apple (hearts <= 3)', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.hearts = 4; });
  await page.locator(tid('btn-mining')).click();
  const spec = await game.waitExercise();
  expect(await game.answer(false)).toBe(true);
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
  await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', /.+/);
  const expected = await page.locator(tid('exercise-expected')).getAttribute('data-expected');
  expect(expected).toBeTruthy();
  expect((await game.state()).hearts).toBe(3);
  await page.locator(tid('exercise-continue')).click();
  await expect(page.locator(tid('apple-dialog'))).toBeVisible();
  await page.locator(tid('apple-decline')).click();
  expect(spec.type).toBeTruthy();
  const st = await game.state();
  expect(st.night.pendingMisses.length).toBe(1);
});

test('mining: hear-* exercises speak the item through the Hebrew voice', async ({ game, page }) => {
  await game.open();
  // force a hearing exercise: item levels 4 = hear-tiles
  await game.setState((st) => {
    st.progress = {};
  });
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  // first words are visual; still the hear button is offered and speaks
  await page.locator(tid('exercise-hear')).click();
  await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0);
  const spoken = await game.spoken();
  expect(spoken.every((s) => /[א-ת]/.test(s))).toBe(true);
});

test('mining: the golden apple is not offered while hearts are above 3, and only once per round', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  expect(await game.answer(false)).toBe(true); // 5 -> 4 hearts
  await game.finishExercise(false);
  await game.waitExercise(); // straight to the next exercise: no apple dialog
  await expect(page.locator(tid('apple-dialog'))).toHaveCount(0);
  expect(await game.answer(false)).toBe(true); // 4 -> 3 hearts: now it is offered
  await game.finishExercise(false);
  await expect(page.locator(tid('apple-dialog'))).toBeVisible();
  await page.locator(tid('apple-decline')).click();
  await game.waitExercise();
  expect(await game.answer(false)).toBe(true); // 3 -> 2, same round: not offered again
  await game.finishExercise(false);
  await game.waitExercise();
  await expect(page.locator(tid('apple-dialog'))).toHaveCount(0);
});

test('mining: a right answer cracks and breaks a block before the drop, and the summary shows the boss meter', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  expect(await game.answer(true)).toBe(true);
  await expect(page.locator(tid('crack-block'))).toBeVisible();
  await expect(page.locator(tid('drop-row'))).toBeVisible();
  for (let i = 1; i < 5; i++) await game.answerAndClose(true);
  await expect(page.locator(tid('mining-summary'))).toBeVisible();
  await expect(page.locator(tid('boss-meter-label'))).toContainText('עוד');
});
