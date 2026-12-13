import { test, expect, tid } from './fixtures';
import { G } from '../../src/i18n/he-game';
import { CENTER, dbg, explore, invCount, openFlat, select, tapCell, waitIdle } from './world-helpers';

/** Building with the one-tap controls (ADR-0043): tap a block near the figure, then pick the pickaxe or the block. */

const NEAR = { x: CENTER + 1, z: CENTER };

test('building: tap a nearby block, the block button places the selected block; the pickaxe breaks it and walking over it collects it', async ({ game, page }) => {
  await openFlat(game, { inventory: { grass: 4 } });
  await select(page, 'grass');
  const world0 = await dbg(page);
  const grass0 = await invCount(game, 'grass');

  // build: tap near the figure, press the block button
  await tapCell(page, NEAR.x, 1, NEAR.z);
  await page.locator(tid('ring-place')).click();
  expect(await invCount(game, 'grass')).toBe(grass0 - 1);
  expect((await dbg(page)).blocks).toBe(world0.blocks + 1);
  expect((await game.state()).stats.blocksPlaced).toBe(1);

  // break the block just placed: it drops on the island instead of jumping into the bag
  await tapCell(page, NEAR.x, 2, NEAR.z);
  await page.locator(tid('ring-break')).click();
  expect((await dbg(page)).blocks).toBe(world0.blocks);
  expect(await invCount(game, 'grass')).toBe(grass0 - 1);
  expect((await explore(page)).drops).toHaveLength(1);

  // walk over it (a drop is a tap target) to get it back
  const d = (await explore(page)).drops[0];
  await tapCell(page, d.x, d.y - 1, d.z);
  await expect.poll(() => invCount(game, 'grass'), { timeout: 8000 }).toBe(grass0);
  await waitIdle(page);
  expect((await explore(page)).drops).toHaveLength(0);
});

test('building: with an empty bag the block button is off and says why', async ({ game, page }) => {
  await openFlat(game, { bag: {} });
  await tapCell(page, NEAR.x, 1, NEAR.z);
  await expect(page.locator(tid('action-ring'))).toBeVisible();
  await expect(page.locator(tid('ring-place'))).toBeDisabled();
  await expect(page.locator(tid('ring-hint'))).toBeVisible();
  await page.locator(tid('ring-close')).click();
  expect((await game.state()).stats.blocksPlaced).toBe(0);
});

test('building: the hint text on the island after a craft says what to press (Hebrew, no old long-press wording)', async ({ game, page }) => {
  await game.open();
  expect(G.hud.placeHint).toContain('לחצו');
  expect(G.hud.placeHint).not.toContain('הקישו');
  expect(G.hud.placeHint).not.toMatch(/לחיצה ארוכה|החזיקו/);
  await expect(page.locator(tid('hotbar'))).toBeVisible();
});
