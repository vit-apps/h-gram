import { test, expect } from './fixtures';

// The service worker is registered only outside the dev channel, so this spec runs on the
// /preview/ server (tests/e2e/serve-preview.mjs, port 4175): the real PWA path.
const URL = 'http://127.0.0.1:4175/preview/';

test('offline: after the first load the game still loads without a network', async ({ game, page, context }) => {
  await game.open({ path: URL, onboarded: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  // the install pre-caches the app shell; make sure the cache has the entry page
  await expect.poll(() => page.evaluate(async () => {
    const names = await caches.keys();
    return names.length;
  })).toBeGreaterThan(0);

  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__hgram, null, { timeout: 30_000 });
  await page.waitForSelector("#ui .screen");
  await game.tapSplashIfShown();
  expect(await game.screen()).toBe('world');
  expect((await game.state()).profile.onboarded).toBe(true);
  // and a round can be played offline
  await page.locator('[data-testid="btn-mining"]').click();
  const spec = await game.waitExercise();
  expect(spec.answer).toBeTruthy();
  await context.setOffline(false);
});

// ───────────── the math island (plan E2): the whole island is part of the offline app ─────────────

async function goOffline(game: import('./fixtures').Game, page: import('@playwright/test').Page, context: import('@playwright/test').BrowserContext): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await page.evaluate(() => (window as any).__hgram.flush());
  await context.setOffline(true);
  void game;
}

test('offline: a reload without network lands on the math island when it was the current one', async ({ game, page, context }) => {
  test.setTimeout(90_000);
  await game.open({ path: URL, onboarded: true });
  await game.switchIsland('math');
  expect((await game.world()).island).toBe('math');
  await goOffline(game, page, context);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__hgram, null, { timeout: 30_000 });
  await page.waitForSelector('#ui .screen');
  await game.tapSplashIfShown();
  expect(await game.screen()).toBe('world');
  expect(await game.island(), 'the game reopens where the child left off').toBe('math');
  await expect(page.locator('[data-testid="island-chip"]')).toBeVisible();
  await page.waitForFunction(() => (window as any).__hgram.world().island === 'math', null, { timeout: 15_000 });
  const st = await game.state();
  expect(st.currentIsland).toBe('math');
  expect(st.profile.onboarded).toBe(true);
  expect(Object.keys(st.parked)).toEqual(['word']);
  await context.setOffline(false);
});

test('offline: a math round and a fuse play without a network, and the other island is still there', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await game.open({ path: URL, onboarded: true, fakeclock: true });
  await game.switchIsland('math');
  await goOffline(game, page, context);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__hgram, null, { timeout: 30_000 });
  await page.waitForSelector('#ui .screen');
  await game.tapSplashIfShown();
  const failed: string[] = [];
  page.on('requestfailed', (r) => { if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) failed.push(r.url()); });

  // a real round by taps on the keypad
  await page.locator('[data-testid="btn-mining"]').tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
  const spec = await game.waitExercise();
  expect(spec.game, 'a math exercise, generated offline').toBeTruthy();
  await game.tapSolution();
  await game.overlayGone();
  for (let i = 0; i < 4; i++) { await game.waitExercise(); await game.answer(true); await game.overlayGone(); }
  await expect(page.locator('[data-testid="mining-summary"]')).toBeVisible({ timeout: 20_000 });
  await page.locator('[data-testid="mining-done"]').tap();

  // the progress is saved offline (IndexedDB)
  const st = await game.state();
  expect(Object.keys(st.progress).filter((k) => /^[mf]-/.test(k)).length).toBeGreaterThan(0);

  // the island chrome and the other island work offline too
  await game.switchIsland('word', { viaUi: true });
  expect(await game.island()).toBe('word');
  await game.switchIsland('math', { viaUi: true });
  expect(await game.island()).toBe('math');
  expect(failed.filter((u) => !/sw\.js|favicon/.test(u)), 'no request failed because of the missing network').toEqual([]);
  await context.setOffline(false);
});
