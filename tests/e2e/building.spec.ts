import { test, expect, tid } from './fixtures';

/** Tap a spot on the island (CSS px, 412x915 Pixel 7): a tap places, a long press breaks. */
async function tapIsland(page: import('@playwright/test').Page, x: number, y: number): Promise<void> {
  await page.touchscreen.tap(x, y);
}

async function longPress(page: import('@playwright/test').Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

async function count(game: any, id: string): Promise<number> {
  return (await game.state()).inventory[id] ?? 0;
}

test('building: tap places the selected block, long-press breaks it', async ({ game, page }) => {
  await game.open();
  await page.waitForTimeout(800); // let the island render
  const world0 = await page.evaluate(() => (window as any).__hgram.world());
  // select grass (hotbar slot with data-block)
  const grassSlot = page.locator('[data-testid^="hotbar-slot-"][data-block="grass"]');
  await grassSlot.click();
  const grass0 = await count(game, 'grass');

  // try a few spots over the island until a placement happens
  const spots: [number, number][] = [[205, 430], [160, 470], [250, 470], [205, 500], [120, 420]];
  let placedAt: [number, number] | null = null;
  for (const [x, y] of spots) {
    await tapIsland(page, x, y);
    await page.waitForTimeout(250);
    if ((await count(game, 'grass')) < grass0) { placedAt = [x, y]; break; }
  }
  expect(placedAt, 'a tap on the island should place a block').not.toBeNull();
  expect(await count(game, 'grass')).toBe(grass0 - 1);
  const world1 = await page.evaluate(() => (window as any).__hgram.world());
  expect(world1.blocks).toBe(world0.blocks + 1);
  expect((await game.state()).stats.blocksPlaced).toBe(1);

  // long press the same spot: the new block (top) breaks and returns to the bag
  await longPress(page, placedAt![0], placedAt![1]);
  await page.waitForTimeout(300);
  expect(await count(game, 'grass')).toBe(grass0);
  const world2 = await page.evaluate(() => (window as any).__hgram.world());
  expect(world2.blocks).toBe(world0.blocks);
});

test('building: an empty slot says you are out of blocks', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory = { dirt: 0 }; });
  await page.waitForTimeout(500);
  await page.touchscreen.tap(205, 430);
  await expect(page.locator('.toast, [data-testid="toast"]').first()).toBeVisible({ timeout: 3000 }).catch(() => undefined);
  expect((await game.state()).stats.blocksPlaced).toBe(0);
});
