import { test, expect, tid } from './fixtures';
import { G } from '../../src/i18n/he-game';
import { CENTER, dbg, openFlat, tapCell, waitIdle } from './world-helpers';

/** The first-steps hint on the island (ADR-0043): walk, then ring, skippable, never again. */

const hint = (page: import('@playwright/test').Page) => page.locator(tid('tutorial-hint'));

test('tutorial: hint 1 (walk), then hint 2 (ring), then it is gone for good, also after a reload', async ({ game, page }) => {
  await openFlat(game, { tutorialDone: false });
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).toHaveAttribute('data-step', 'walk');
  await expect(hint(page)).toContainText(G.tutorial.walk);

  // a real walk of 1 cell or more ends step 1
  await tapCell(page, CENTER + 4, 1, CENTER);
  await waitIdle(page);
  await expect(hint(page)).toHaveAttribute('data-step', 'ring');
  await expect(hint(page)).toContainText(G.tutorial.ring);
  expect((await game.state()).explore.tutorial).toMatchObject({ walk: true, ring: false, skipped: false });

  // using the ring (here: build nothing, just break) ends step 2
  const me = (await dbg(page)).avatar;
  await tapCell(page, me.x + 1, 1, me.z);
  await expect(page.locator(tid('action-ring'))).toBeVisible();
  await page.locator(tid('ring-break')).click();
  await expect(hint(page)).toBeHidden();
  expect((await game.state()).explore.tutorial).toMatchObject({ walk: true, ring: true });

  await page.evaluate(() => (window as any).__hgram.flush());
  await game.reopen();
  await page.waitForTimeout(600);
  await expect(hint(page)).toBeHidden();
});

test('tutorial: the skip button ends it at once and it never shows again after a reload', async ({ game, page }) => {
  await openFlat(game, { tutorialDone: false });
  await expect(hint(page)).toBeVisible();
  const skip = page.locator(tid('tutorial-skip'));
  await expect(skip).toBeVisible();
  const box = (await skip.boundingBox())!;
  expect(Math.min(box.width, box.height), 'the skip button is a touch target').toBeGreaterThanOrEqual(32);
  await skip.click();
  await expect(hint(page)).toBeHidden();
  expect((await game.state()).explore.tutorial.skipped).toBe(true);

  await page.evaluate(() => (window as any).__hgram.flush());
  await game.reopen();
  await page.waitForTimeout(600);
  await expect(hint(page)).toBeHidden();
  // and it stays away after a walk and a ring too
  await tapCell(page, CENTER + 4, 1, CENTER);
  await waitIdle(page);
  await expect(hint(page)).toBeHidden();
});

test('tutorial: an old save without the explore section sees it once', async ({ game, page }) => {
  await game.open();
  await page.evaluate(() => {
    const hg = (window as any).__hgram;
    hg.setState({ explore: { drops: [], ores: [], nextId: 1, oreDay: null, oreSpawnsToday: 0, miningRoundsDone: 0, tutorial: { walk: false, ring: false, skipped: false } } });
  });
  await game.go('world');
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).toHaveAttribute('data-step', 'walk');
});

test('tutorial: the hint is Hebrew only and sits inside a 360x640 screen without covering the hotbar', async ({ game, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openFlat(game, { tutorialDone: false });
  await expect(hint(page)).toBeVisible();
  const text = (await hint(page).textContent()) ?? '';
  expect(text).not.toMatch(/[A-Za-z]/);
  const b = (await hint(page).boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(360 + 0.5);
  const hot = (await page.locator(tid('hotbar')).boundingBox())!;
  expect(b.y + b.height, 'the hint does not sit on the hotbar').toBeLessThanOrEqual(hot.y + 1);
});
