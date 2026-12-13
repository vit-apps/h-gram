import { test, expect } from './fixtures';

/** Budget phone: 4x CPU throttle; the island must keep 30 fps. */
test('perf: island renders at >= 30 fps with 4x CPU throttling', async ({ game, page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await game.open();
  await page.waitForTimeout(3000);
  const samples: number[] = [];
  for (let i = 0; i < 4; i++) {
    samples.push(await page.evaluate(() => (window as any).__hgram.world().fps));
    await page.waitForTimeout(500);
  }
  const best = Math.max(...samples);
  const last = samples[samples.length - 1]!;
  console.log('fps samples under 4x throttle:', samples.join(', '));
  expect(last, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(best).toBeGreaterThanOrEqual(30);
});

test('perf: first interactive screen appears quickly under throttling', async ({ game, page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await game.open({ onboarded: false });
  const ms = Date.now() - t0;
  console.log('time to first screen (4x throttle):', ms, 'ms');
  expect(ms).toBeLessThan(10_000);
});
