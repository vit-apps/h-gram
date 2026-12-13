import { test, expect, tid } from './fixtures';

test('crafting: planks from wood by hearing + writing the word', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-crafting')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'crafting');
  await expect(page.locator(tid('recipe-grid'))).toBeVisible();
  const before = await game.state();
  expect(before.inventory.wood).toBe(3);

  // the card never shows the item's name (the child must write it)
  const card = page.locator(tid('recipe-planks'));
  await expect(card).toHaveAttribute('data-craftable', 'true');
  expect(await card.innerText()).not.toContain('קרשים');

  await card.click();
  const spec = await game.waitExercise();
  expect(spec.type).toBe('hear-tiles');
  expect(spec.answer).toBe('קרשים');
  await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0); // the word is read aloud
  await game.solveByTaps(false);
  await game.overlayGone();

  const after = await game.state();
  expect(after.inventory.wood).toBe(2);
  expect(after.inventory.planks).toBe(4);
  expect(after.achievements['first-craft']).toBeTruthy();
});

test('crafting: a wrong spelling keeps the materials', async ({ game, page }) => {
  await game.open();
  await game.go('crafting');
  await page.locator(tid('recipe-planks')).click();
  await game.waitExercise();
  await game.answer(false);
  await page.locator(tid('exercise-continue')).click();
  await game.dismissAppleIfAny();
  const st = await game.state();
  expect(st.inventory.wood).toBe(3);
  expect(st.inventory.planks ?? 0).toBe(0);
});

test('crafting: a recipe that is not affordable does not start an exercise', async ({ game, page }) => {
  await game.open();
  await game.go('crafting');
  const table = page.locator(tid('recipe-crafting-table'));
  await expect(table).toHaveAttribute('data-craftable', 'false');
  await table.click();
  await expect(page.locator(tid('exercise'))).toHaveCount(0);
});

test('crafting: recipes of later worlds are folded into one "next world" card', async ({ game, page }) => {
  await game.open();
  await game.go('crafting');
  // no card per locked recipe any more, just one card with the count
  await expect(page.locator(tid('recipe-chest'))).toHaveCount(0);
  const folded = page.locator(tid('recipes-locked'));
  await expect(folded).toBeVisible();
  const n = Number(await folded.getAttribute('data-count'));
  expect(n).toBeGreaterThan(0);
  await expect(folded).toContainText(String(n));
  // the open recipes of this world are still there
  await expect(page.locator(tid('recipe-planks'))).toBeVisible();
});

test('crafting: a finished craft selects the new block, returns to the island and hints where to place it', async ({ game, page }) => {
  await game.open();
  await game.go('crafting');
  await page.locator(tid('recipe-planks')).click();
  await game.solveByTaps(false);
  await game.overlayGone();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  await expect(page.locator(tid('place-hint'))).toBeVisible();
  await expect(page.locator(`${tid('hotbar')} .slot-selected`)).toHaveAttribute('data-block', 'planks');
});
