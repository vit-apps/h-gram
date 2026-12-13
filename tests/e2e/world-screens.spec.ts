import { test, expect, tid, latinLeaks, horizontalOverflow } from './fixtures';
import { mkdirSync } from 'node:fs';
import { REGISTRY } from './helpers';
import { CENTER, dbg, openFlat, tapCell, waitIdle } from './world-helpers';

/**
 * Screenshots of the new island states at 360x640 for the game designer's fun review and for our own look
 * (ring open, drop spinning, ore glowing by day and night, night approach, tutorial hint), plus layout, RTL and
 * Latin checks on them. Output: test-results/screens/world-*.png
 */
const DIR = 'test-results/screens';
mkdirSync(DIR, { recursive: true });
const shot = (page: import('@playwright/test').Page, name: string) => page.screenshot({ path: `${DIR}/world-${name}.png` });

test.use({ viewport: { width: 360, height: 640 } });

async function layoutOk(page: import('@playwright/test').Page, what: string): Promise<void> {
  const o = await horizontalOverflow(page);
  expect(o.culprits, `${what}: nothing leaves the 360 px screen`).toEqual([]);
  expect(o.overflow, `${what}: no horizontal scroll`).toBe(false);
  expect(await latinLeaks(page), `${what}: no Latin text`).toEqual([]);
  expect(await page.evaluate(() => document.dir)).toBe('rtl');
}

test('world screens 360x640: tutorial hint', async ({ game, page }) => {
  await openFlat(game, { tutorialDone: false });
  await expect(page.locator(tid('tutorial-hint'))).toBeVisible();
  await layoutOk(page, 'tutorial hint');
  await shot(page, 'tutorial');
  const hint = (await page.locator(tid('tutorial-hint')).boundingBox())!;
  const btn = (await page.locator(tid('btn-mining')).boundingBox())!;
  expect(hint.y + hint.height <= btn.y + 1 || hint.x + hint.width <= btn.x || hint.x >= btn.x + btn.width, 'hint does not sit on the pickaxe button').toBe(true);
});

test('world screens 360x640: ring open (break and build), disabled build with hint, and the ring stays on screen', async ({ game, page }) => {
  await openFlat(game, { inventory: { grass: 5 } });
  await page.locator('[data-testid^="hotbar-slot-"][data-block="grass"]').click();
  await tapCell(page, CENTER + 1, 1, CENTER);
  const ring = page.locator(tid('action-ring'));
  await expect(ring).toBeVisible();
  await page.waitForTimeout(350);
  await layoutOk(page, 'ring');
  await shot(page, 'ring');
  const rb = (await ring.boundingBox())!;
  expect(rb.x).toBeGreaterThanOrEqual(0);
  expect(rb.x + rb.width).toBeLessThanOrEqual(360);
  expect(rb.y).toBeGreaterThanOrEqual(0);
  expect(rb.y + rb.height).toBeLessThanOrEqual(640);
  for (const id of ['ring-break', 'ring-place']) {
    const b = (await page.locator(tid(id)).boundingBox())!;
    expect(Math.min(b.width, b.height), `${id} is at least 44 px`).toBeGreaterThanOrEqual(44);
  }
  const hot = (await page.locator(tid('hotbar')).boundingBox())!;
  expect(rb.y + rb.height, 'the ring does not cover the hotbar').toBeLessThanOrEqual(hot.y + 1);

  // the hint line with no block selected
  await page.locator(tid('ring-close')).click();
  await game.setState((st) => { st.inventory = {}; });
  await tapCell(page, CENTER + 1, 1, CENTER + 1);
  await expect(page.locator(tid('ring-hint'))).toBeVisible();
  await layoutOk(page, 'ring with hint');
  await shot(page, 'ring-hint');
});

test('world screens 360x640: a spinning drop, a glowing rock by day and by night, the goal chip', async ({ game, page }) => {
  await openFlat(game, { half: 6 });
  await page.evaluate(([x, z]) => (window as any).__hgram.dropAt(x, z, 'grass'), [CENTER + 2, CENTER + 1] as const);
  await page.evaluate(([x, z]) => (window as any).__hgram.dropAt(x, z, 'stone'), [CENTER - 2, CENTER + 1] as const);
  const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('diamond-ore'));
  expect(ore).not.toBeNull();
  await page.waitForTimeout(600);
  expect((await dbg(page)).drops).toBe(2);
  await layoutOk(page, 'drops and ore by day');
  await shot(page, 'drop-and-ore-day');
  await page.waitForTimeout(450); // a later frame: the drop has turned
  await shot(page, 'drop-spinning-2');
  const chip = page.locator(tid('goal-chip'));
  await expect(chip).toHaveAttribute('data-goal', 'ore');
  const cb = (await chip.boundingBox())!;
  expect(cb.x).toBeGreaterThanOrEqual(0);
  expect(cb.x + cb.width).toBeLessThanOrEqual(360);

  // the same island at night: the rock glows against the dark
  const one = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word')[0]!.id;
  await page.evaluate((id) => {
    (window as any).__hgram.setState({ night: { active: true, mobs: [id], lastNightDay: null, pendingMisses: [] } });
  }, one);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(1200);
  await layoutOk(page, 'ore at night');
  await shot(page, 'ore-night');
});

test('world screens 360x640: night with a creature approaching', async ({ game, page }) => {
  test.setTimeout(60_000);
  const mobs = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word').slice(0, 3).map((i) => i.id);
  await openFlat(game, {
    half: 5,
    state: (st) => { st.night = { active: true, mobs: [], lastNightDay: null, pendingMisses: [] }; },
  });
  await page.evaluate((ids) => {
    const hg = (window as any).__hgram;
    hg.setState({ night: { active: true, mobs: ids, lastNightDay: null, pendingMisses: [] }, hearts: 5 });
  }, mobs);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
  await page.waitForTimeout(400);
  await layoutOk(page, 'night island');
  await shot(page, 'night');
  await expect.poll(async () => (await dbg(page)).approaching, { timeout: 25_000 }).toBe(true);
  await page.waitForTimeout(2500);
  await layoutOk(page, 'night approach');
  await shot(page, 'night-approach');
});

test('world screens 360x640: after the walk the island is still in frame and the camera follows softly', async ({ game, page }) => {
  await openFlat(game, { half: 7 });
  await tapCell(page, CENTER + 7, 1, CENTER + 6);
  await waitIdle(page);
  await page.waitForTimeout(1200);
  await layoutOk(page, 'after walk');
  await shot(page, 'after-walk');
});
