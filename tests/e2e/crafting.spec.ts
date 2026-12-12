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
  await page.waitForSelector(tid('exercise'), { state: 'detached' });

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

test('crafting: locked biome recipes are marked locked', async ({ game, page }) => {
  await game.open();
  await game.go('crafting');
  await expect(page.locator(`${tid('recipe-chest')} .recipe-lock`)).toBeVisible();
});
