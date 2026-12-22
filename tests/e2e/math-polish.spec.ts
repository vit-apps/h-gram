import { test, expect, tid } from './fixtures';

/**
 * Math island polish (screens-dev, review round): geometry checks at 360x640 for four layout bugs found in the screenshot review.
 *  1. the round summary: no leftover round pips, no toast over it (they wait until it closes), the level-up line plays inside it
 *  2. the night list: a fast creature's fuse mark never covers its fact badge
 *  3. the first-digit finger sits below the 🔦 button, never on it
 *  4. the map's island tabs: both names on one line, equal height, text clear of the card's edge
 */
test.use({ viewport: { width: 360, height: 640 } });

interface Box { left: number; right: number; top: number; bottom: number }
const overlap = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const boxOf = async (page: import('@playwright/test').Page, selector: string): Promise<Box> => {
  const r = await page.locator(selector).first().boundingBox();
  if (!r) throw new Error(`no box for ${selector}`);
  return { left: r.x, right: r.x + r.width, top: r.y, bottom: r.y + r.height };
};

test('round summary: no stale pips, no toast over the show, the toasts come after it closes', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open();
  await game.switchIsland('math');
  await game.setState((st) => { st.hearts = 5; st.xp = 8; });
  await page.locator(tid('btn-mining')).tap();
  for (let i = 0; i < 5; i++) {
    await game.waitExercise();
    await game.answer(true);
    await game.overlayGone();
  }
  await page.waitForSelector(tid('mining-summary'));
  await page.waitForTimeout(700);
  // the round tracker is gone, and the level-up and the achievement are held back: the summary has the screen to itself
  await expect(page.locator('.round-pips')).toHaveCount(0);
  await expect(page.locator('.toast-host .toast')).toHaveCount(0);
  // the level-up is told by the summary's own animated line
  await expect(page.locator(tid('level-up-line'))).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.toast-host .toast')).toHaveCount(0);
  // the dialog fits the phone with its buttons on screen
  const done = await boxOf(page, tid('mining-done'));
  expect(done.bottom).toBeLessThanOrEqual(640);
  // after it closes the achievement shows (and the level-up toast does not repeat the summary)
  await page.locator(tid('mining-done')).tap();
  await expect(page.locator('.toast-host .toast').first()).toBeVisible({ timeout: 5000 });
  const texts = await page.locator('.toast-host .toast').allTextContents();
  expect(texts.some((t) => t.includes('עליתם לדרגה'))).toBe(false);
});

test('night list: the fuse mark does not cover the fact badge', async ({ game, page }) => {
  test.setTimeout(90_000);
  await game.open();
  await game.switchIsland('math');
  await game.setState((st) => { st.hearts = 5; st.explore.tutorial = { walk: true, ring: true, skipped: true }; });
  await game.learnMath(['m-add.1', 'f-2x5', 'm-sub.1'], 1);
  await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['f-2x5']);
  await game.go('night');
  await page.waitForSelector(tid('mob-fast'));
  await page.waitForTimeout(450);
  const card = page.locator(`${tid('mob-card')}[data-fast="true"]`).first();
  const fuse = (await card.locator(tid('mob-fast')).boundingBox())!;
  const badge = (await card.locator(tid('mob-badge')).boundingBox())!;
  const f: Box = { left: fuse.x, right: fuse.x + fuse.width, top: fuse.y, bottom: fuse.y + fuse.height };
  const b: Box = { left: badge.x, right: badge.x + badge.width, top: badge.y, bottom: badge.y + badge.height };
  expect(overlap(f, b), 'fuse mark covers the fact badge').toBe(false);
  // both stay inside the card
  const c = (await card.boundingBox())!;
  for (const x of [f, b]) {
    expect(x.left).toBeGreaterThanOrEqual(c.x - 1);
    expect(x.right).toBeLessThanOrEqual(c.x + c.width + 1);
  }
});

test('first-digit finger sits below the flashlight button', async ({ game, page }) => {
  test.setTimeout(90_000);
  await game.open();
  await game.switchIsland('math');
  await game.setState((st) => { st.hearts = 5; });
  await page.locator(tid('btn-mining')).tap();
  await game.waitExercise();
  const hint = page.locator(tid('digit-hint'));
  const help = page.locator(tid('col-help-0'));
  await hint.waitFor({ state: 'visible', timeout: 10_000 });
  // the help button appears (idle or guided); wait for it and for its pop-in to settle
  if (!(await help.isVisible())) await help.waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(700);
  const h = (await hint.boundingBox())!;
  const b = (await help.boundingBox())!;
  expect(h.y, 'hint pill starts below the 🔦 button').toBeGreaterThanOrEqual(b.y + b.height);
});

test('map: both island tabs are one line, equal height, text clear of the edge', async ({ game, page }) => {
  await game.open();
  await game.go('map');
  await page.waitForTimeout(500);
  const names = page.locator('.island-tab-name');
  expect(await names.count()).toBe(2);
  const heights: number[] = [];
  for (const id of ['island-tab-word', 'island-tab-math']) {
    const tab = (await page.locator(tid(id)).boundingBox())!;
    heights.push(tab.height);
    const name = (await page.locator(`${tid(id)} .island-tab-name`).boundingBox())!;
    // one line of a 14px font
    expect(name.height, `${id} name wraps`).toBeLessThan(24);
    expect(name.y - tab.y, `${id} name is tight to the top edge`).toBeGreaterThanOrEqual(8);
    expect(name.x + name.width, `${id} name overflows the tab`).toBeLessThanOrEqual(tab.x + tab.width);
    expect(name.x).toBeGreaterThanOrEqual(tab.x);
  }
  expect(Math.abs(heights[0]! - heights[1]!)).toBeLessThan(2);
});
