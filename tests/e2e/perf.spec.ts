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
  // The median of the window, not the last single sample: one slow frame batch on a loaded CI box must not fail a 34 fps scene.
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(Math.max(...samples)).toBeGreaterThanOrEqual(30);
});

// ───────────── the math island (plan E2): 30 fps at 4x CPU throttle on BOTH islands ─────────────

import { biomeLevelIds, mathRef } from './math-helpers';

const throttle = async (context: import('@playwright/test').BrowserContext, page: import('@playwright/test').Page, rate = 4) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
};

/** Frames per second measured with requestAnimationFrame over `ms` (what the child's eye sees, overlays included). */
const rafFps = (page: import('@playwright/test').Page, ms: number): Promise<number> =>
  page.evaluate((span) => new Promise<number>((res) => {
    let n = 0;
    const t0 = performance.now();
    const tick = () => {
      n++;
      if (performance.now() - t0 < span) requestAnimationFrame(tick);
      else res(n / ((performance.now() - t0) / 1000));
    };
    requestAnimationFrame(tick);
  }), ms);

test('perf: the math island renders at >= 30 fps with 4x CPU throttling (arrival and idle)', async ({ game, page, context }) => {
  test.setTimeout(90_000);
  await throttle(context, page);
  await game.open();
  await game.switchIsland('math');
  await page.waitForTimeout(3000);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await page.evaluate(() => (window as any).__hgram.world().fps));
    await page.waitForTimeout(500);
  }
  console.log('math island fps samples under 4x throttle:', samples.join(', '));
  expect((await game.world()).island).toBe('math');
  // The median of the window, not the last single sample: one slow frame batch on a loaded CI box must not fail a 34 fps scene.
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(Math.max(...samples)).toBeGreaterThanOrEqual(30);
});

test('perf: the math island is not heavier than the word island (block count budget)', async ({ game, page }) => {
  await game.open();
  const word = (await game.world()).blocks;
  await game.switchIsland('math');
  await page.waitForTimeout(800);
  const math = (await game.world()).blocks;
  console.log('rendered blocks: word', word, 'math', math);
  expect(math).toBeGreaterThan(0);
  expect(math, 'the math island fits the word island budget').toBeLessThanOrEqual(Math.max(word, 1) * 1.15);
});

test('perf: 30 fps at 4x throttle on the math island at night, 6 creatures approaching (2 of them fast), drops and rocks', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  await game.switchIsland('math');
  const ids = ['m-add.1', 'm-add.2', 'm-sub.1', 'f-2x5', 'f-3x7', 'f-4x6'];
  await game.learnMath(ids, 1);
  await game.setState((st) => { st.hearts = 5; st.explore.tutorial = { walk: true, ring: true, skipped: true }; });
  await game.forceNight(ids, ['f-2x5', 'f-4x6']);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(1000);
  const placed = await page.evaluate(() => {
    const hg = (window as any).__hgram;
    let drops = 0;
    const items = ['number-stone', 'terracotta', 'wood', 'stone', 'sand', 'planks'];
    for (let i = 0; i < 24; i++) {
      const x = 10 + (i % 6) * 2, z = 10 + Math.floor(i / 6) * 3;
      if (hg.dropAt(x, z, items[i % items.length])) drops++;
    }
    let ores = 0;
    for (const k of ['coal-ore', 'iron-ore', 'gold-ore']) if (hg.spawnOre(k)) ores++;
    hg.forceNightApproach(0);
    return { drops, ores };
  });
  expect(placed.drops).toBe(24);
  expect(placed.ores).toBe(3);
  await page.waitForTimeout(3500);
  const w0 = await game.world();
  expect(w0.island).toBe('math');
  expect(w0.mobs).toBe(6);
  expect(w0.fastMobs).toBe(2);
  const samples: number[] = [];
  for (let i = 0; i < 6; i++) {
    samples.push(await page.evaluate(() => (window as any).__hgram.world().fps));
    await page.waitForTimeout(600);
  }
  console.log('math night fps samples under 4x throttle:', samples.join(', '), 'approaching:', w0.approaching);
  // The median of the window, not the last single sample: one slow frame batch on a loaded CI box must not fail a 34 fps scene.
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(Math.max(...samples)).toBeGreaterThanOrEqual(30);
});

test('perf: 30 fps at 4x throttle on the word island at night with fast creatures (glow, fuse, quicker bob)', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  const mobs = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word').slice(0, 6).map((i) => i.id);
  await game.setState((st) => { st.hearts = 5; st.explore.tutorial = { walk: true, ring: true, skipped: true }; });
  await game.forceNight(mobs, [mobs[1]!, mobs[4]!]);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(1000);
  await page.evaluate(() => (window as any).__hgram.forceNightApproach(0));
  await page.waitForTimeout(3500);
  const w0 = await game.world();
  expect(w0.mobs).toBe(6);
  expect(w0.fastMobs).toBe(2);
  const samples: number[] = [];
  for (let i = 0; i < 6; i++) {
    samples.push(await page.evaluate(() => (window as any).__hgram.world().fps));
    await page.waitForTimeout(600);
  }
  console.log('word night with fast creatures fps under 4x throttle:', samples.join(', '));
  // The median of the window, not the last single sample: one slow frame batch on a loaded CI box must not fail a 34 fps scene.
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
  expect(Math.max(...samples)).toBeGreaterThanOrEqual(30);
});

test('perf: a math exercise with a burning fuse keeps >= 30 fps at 4x throttle while the child taps', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  await game.switchIsland('math');
  await game.learnMath(biomeLevelIds('quarry'));
  await game.setState((st) => { st.hearts = 5; });
  const idle: number[] = [];
  const busy: number[] = [];
  for (const ref of [mathRef('m-add.4', { step: 'plain', seed: 9 }), mathRef('m-mul.4', { step: 'plain', seed: 1 }), mathRef('m-fadd.3', { step: 'plain', seed: 13 })]) {
    await game.openMath(ref, { context: 'boss', timed: true });
    await game.waitFuse();
    idle.push(await rafFps(page, 1500));
    // tap digits while measuring
    const measuring = rafFps(page, 2500);
    await game.tapSolution({ upTo: 5 });
    busy.push(await measuring);
    await game.answer(true);
    await game.overlayGone();
  }
  console.log('exercise rAF fps (fuse burning), idle:', idle.map((x) => x.toFixed(0)).join(', '), 'while tapping:', busy.map((x) => x.toFixed(0)).join(', '));
  for (const f of [...idle, ...busy]) expect(f).toBeGreaterThanOrEqual(30);
});

test('perf: switching islands and booting on the math island stay quick under throttling', async ({ game, page, context }) => {
  test.setTimeout(90_000);
  await throttle(context, page);
  await game.open();
  const t0 = Date.now();
  await game.switchIsland('math');
  const toMath = Date.now() - t0;
  const t1 = Date.now();
  await game.switchIsland('word');
  const toWord = Date.now() - t1;
  console.log('switch island under 4x throttle: to math', toMath, 'ms, to word', toWord, 'ms');
  expect(toMath).toBeLessThan(8000);
  expect(toWord).toBeLessThan(8000);
  // reopening while the child is on the math island
  await game.switchIsland('math');
  await page.evaluate(() => (window as any).__hgram.flush());
  const t2 = Date.now();
  await game.reopen();
  expect(await game.island()).toBe('math');
  expect(Date.now() - t2).toBeLessThan(12_000);
});

// ───────────── phase 2 (E2-P2): the table frame and the citadel tower stay at 30 fps ─────────────

import { learnFacts, ALL_TABLE_FACTS } from './p2-setup';

test('perf (phase 2): the math island with a full table frame (all rows crafted, the wall at night) renders at >= 30 fps at 4x throttle', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  await game.switchIsland('math');
  await learnFacts(game, ALL_TABLE_FACTS, 4);
  await game.setState((st) => {
    st.table.foundationGiven = true;
    st.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    st.table.complete = true;
  });
  await page.evaluate(() => (window as any).__hgram.flush()); // the save is debounced: write it before the reload
  await game.reopen();
  await page.waitForTimeout(3000);
  const w = await game.world();
  expect(w.island).toBe('math');
  expect(w.table?.lit ?? 0, 'the frame is drawn with its cells').toBeGreaterThan(0);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    samples.push(await rafFps(page, 1000));
    await page.waitForTimeout(200);
  }
  console.log('math island + full table frame, rAF fps at 4x:', samples.map((x) => x.toFixed(0)).join(', '));
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
});

test('perf (phase 2): the math island with the table frame at night, 6 creatures, drops and rocks, stays >= 30 fps at 4x throttle', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  await game.switchIsland('math');
  await learnFacts(game, ALL_TABLE_FACTS, 3);
  await game.setState((st) => { st.table.foundationGiven = true; st.table.rowsCrafted = [1, 2, 3, 4, 5]; st.hearts = 5; });
  await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1', 'f-3x4', 'm-add.2', 'f-6x7'], ['f-2x5', 'f-6x7']);
  await game.go('night');
  await game.go('world');
  await page.waitForTimeout(3500);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) { samples.push(await rafFps(page, 1000)); await page.waitForTimeout(200); }
  console.log('math island night + table frame, rAF fps at 4x:', samples.map((x) => x.toFixed(0)).join(', '));
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
});

test('perf (phase 2): the word island with the full citadel tower (3 stars on every station, crowns) renders at >= 30 fps at 4x throttle', async ({ game, page, context }) => {
  test.setTimeout(120_000);
  await throttle(context, page);
  await game.open();
  await game.setState((st) => {
    st.citadel.keys = 3;
    st.citadel.opened = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
    const stars: Record<string, number[]> = {};
    for (const s of st.citadel.opened) stars[s] = [3, 3, 3];
    st.citadel.stars = stars;
  });
  await page.evaluate(() => (window as any).__hgram.flush()); // the save is debounced: write it before the reload
  await game.reopen();
  await page.waitForTimeout(3000);
  const w = await game.world();
  expect(w.citadel, 'the tower is on the word island with its floors').toBeTruthy();
  expect(w.citadel?.floors ?? 0).toBeGreaterThan(0);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) { samples.push(await rafFps(page, 1000)); await page.waitForTimeout(200); }
  console.log('word island + full citadel tower, rAF fps at 4x:', samples.map((x) => x.toFixed(0)).join(', '));
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  expect(median, `fps samples ${samples.join(',')}`).toBeGreaterThanOrEqual(30);
});
