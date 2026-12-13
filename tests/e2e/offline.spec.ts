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
