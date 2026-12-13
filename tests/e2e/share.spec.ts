import { test, expect, tid, stubSpeech } from './fixtures';

test('share: the clip is recorded (non-empty blob) and handed to the share sheet', async ({ game, page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: async (data: any) => {
        const f = data.files?.[0];
        w.__shared.push({ name: f?.name, size: f?.size, type: f?.type });
      },
      configurable: true,
    });
  });
  await game.open();
  await page.locator(tid('btn-share')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'share');
  await page.locator(tid('share-record')).click();
  await expect(page.locator(tid('share-countdown'))).toBeVisible();
  await expect(page.locator(tid('share-recording'))).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(tid('share-preview'))).toBeVisible({ timeout: 30_000 });
  const clip = await page.evaluate(async () => {
    const v = document.querySelector('[data-testid="share-preview"]') as HTMLVideoElement;
    const blob = await (await fetch(v.src)).blob();
    return { size: blob.size, type: blob.type };
  });
  expect(clip.size).toBeGreaterThan(1000);
  expect(clip.type).toMatch(/^video\//);
  await page.locator(tid('share-send')).click();
  await expect.poll(() => page.evaluate(() => (window as any).__shared.length)).toBe(1);
  const shared = await page.evaluate(() => (window as any).__shared[0]);
  expect(shared.size).toBeGreaterThan(1000);
  expect(shared.name).toMatch(/\.(mp4|webm)$/);
  void stubSpeech;
});
