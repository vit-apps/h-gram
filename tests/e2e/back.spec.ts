import { test, expect, tid } from './fixtures';

/** Android back button (review R9): navigates inside the game and never closes it mid-play. */
test('back button returns to the island instead of leaving the game', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-inventory')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'inventory');
  await page.goBack();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  expect(page.url()).toContain('127.0.0.1');
});

test('back button during an exercise keeps the exercise open', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-mining')).click();
  await expect.poll(() => page.evaluate(() => (window as any).__hgram.currentExercise()?.type ?? null)).not.toBeNull();
  await page.goBack();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as any).__hgram.currentExercise()?.type ?? null)).not.toBeNull();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
});
