import { test, expect, tid } from './fixtures';
import { createListViaUi } from './helpers';

test('quest: a parent list makes the villager appear; finishing gives an emerald', async ({ game, page }) => {
  await game.open();
  await expect(page.locator(tid('quest-banner'))).toHaveCount(0);
  await createListViaUi(game, 'מילים לשבוע', 'שולחן\nכיסא\nמחברת\nעיפרון\nתיק\nמורה\nחבר\nספר');
  await game.go('world');
  await expect(page.locator(tid('quest-banner'))).toBeVisible();
  expect((await game.page.evaluate(() => (window as any).__hgram.world())).blocks).toBeGreaterThan(0);

  await page.locator(tid('quest-banner')).click({ force: true });
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'quest');
  await expect(page.locator(tid('quest-ask'))).toContainText('מילים לשבוע');
  await page.locator(tid('quest-accept')).click();

  // 8 parent items in 2 rounds of 4, first answered by real taps
  await game.solveByTaps(false);
  await game.overlayGone();
  const spokenIds = new Set<string>();
  for (let i = 1; i < 4; i++) { spokenIds.add((await game.answerAndClose(true)).itemId); }
  await expect(page.locator(tid('quest-part'))).toBeVisible();
  await page.locator(tid('quest-continue')).click();
  for (let i = 0; i < 4; i++) { spokenIds.add((await game.answerAndClose(true)).itemId); }
  await expect(page.locator(tid('quest-done'))).toBeVisible();
  await page.locator(tid('quest-finish')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

  const st = await game.state();
  expect(st.inventory.emerald).toBe(1);
  expect(st.parentLists[0].questDone).toBe(true);
  expect(st.achievements['quest-done']).toBeTruthy();
  for (const id of spokenIds) expect(id.startsWith('p-')).toBe(true);
  await expect(page.locator(tid('quest-banner'))).toHaveCount(0);
});

test('quest: an emerald can be traded for blocks', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory.emerald = 2; st.biomes.unlocked = ['meadow', 'forest', 'desert']; });
  await game.go('quest');
  await page.locator(tid('tab-trade')).click();
  await expect(page.locator(tid('emerald-count'))).toBeVisible();
  const card = page.locator('[data-testid^="trade-block-"]').first();
  const bid = (await card.getAttribute('data-testid'))!.replace('trade-block-', '');
  const before = (await game.state()).inventory[bid] ?? 0;
  await card.click();
  const after = await game.state();
  expect(after.inventory.emerald).toBe(1);
  expect(after.inventory[bid]).toBeGreaterThan(before);
});

test('quest: trading with the villager in the starting biome offers something to buy', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory.emerald = 2; });
  await game.go('quest');
  await page.locator(tid('tab-trade')).click();
  // The trade tab says "one emerald for 4 blocks": there must be at least one block card under it,
  // otherwise the child sees a promise with nothing to tap.
  await expect(page.locator('[data-testid^="trade-block-"]').first()).toBeVisible({ timeout: 2000 });
});
