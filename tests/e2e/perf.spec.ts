import { test, expect } from './fixtures';
import { REGISTRY } from './helpers';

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

/** ADR-0043 acceptance: a busy island (24 ground drops, 3 glowing rocks, 6 creatures approaching at night) at 4x CPU throttle. */
test('perf: 30 fps at 4x throttle with 24 drops, 3 ores and 6 mobs approaching at night', async ({ game, page, context }) => {
  test.setTimeout(90_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await game.open();
  const mobs = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word').slice(0, 6).map((i) => i.id);
  expect(mobs).toHaveLength(6);
  await page.evaluate((ids) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    hg.setState({
      explore: { ...st.explore, tutorial: { walk: true, ring: true, skipped: true } },
      night: { active: true, mobs: ids, lastNightDay: null, pendingMisses: [] },
      hearts: 5,
    });
  }, mobs);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(1000);
  const placed = await page.evaluate(() => {
    const hg = (window as any).__hgram;
    let drops = 0;
    const items = ['grass', 'dirt', 'stone', 'wood', 'sand', 'planks'];
    for (let i = 0; i < 24; i++) {
      const x = 10 + (i % 6) * 2, z = 10 + Math.floor(i / 6) * 3;
      if (hg.dropAt(x, z, items[i % items.length])) drops++;
    }
    const kinds = ['coal-ore', 'iron-ore', 'gold-ore'];
    let ores = 0;
    for (const k of kinds) if (hg.spawnOre(k)) ores++;
    hg.forceNightApproach(0);
    return { drops, ores };
  });
  expect(placed).toEqual({ drops: 24, ores: 3 });
  await page.waitForTimeout(3000);
  const w0 = await page.evaluate(() => (window as any).__hgram.world());
  expect(w0.drops).toBe(24);
  expect(w0.ores).toBe(3);
  expect(w0.mobs).toBe(6);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await page.evaluate(() => (window as any).__hgram.world().fps));
    await page.waitForTimeout(600);
  }
  console.log('busy island fps samples under 4x throttle:', samples.join(', '), 'approaching:', w0.approaching);
  expect(samples[samples.length - 1]!, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(Math.max(...samples)).toBeGreaterThanOrEqual(30);
});
