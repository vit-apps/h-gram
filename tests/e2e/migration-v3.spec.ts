/**
 * Migration to v3 (E1-P2; plan §E): a real phase-1 (v2) save, written to IndexedDB before the app boots, comes up with both
 * islands intact, `backup-v2` is kept once, and the first table visit lights the facts the child already knew, with the
 * fly-in. A save from a NEWER version (4) is refused with the retry screen and is never overwritten. A v1 save still
 * migrates, straight to v3, with `backup-v1`.
 */
import { test, expect, tid, trackErrors, gameUrl } from './fixtures';
import { loadV1SaveFixture } from './math-helpers';
import { loadV2SaveFixture, v2Fixture, P2_TID } from './p2-helpers';
import { MATH } from './math-helpers';
import { tableView } from '../../src/core/fact-table';
import { SHOT } from './p2-setup';

test.describe('v2 save -> v3', () => {
  test('boots on the word island with both islands intact: world bytes, progress, night, the parked math drops', async ({ game, page }) => {
    const t = trackErrors(page);
    const v2 = await game.openWithV2Fixture();
    await page.evaluate(() => (window as any).__hgram.flush());
    const st = await game.state();
    expect(v2.version).toBe(2);
    expect(st.version).toBe(3);
    expect(st.currentIsland).toBe('word');
    // the word island (current): shared and island fields equal to what the child had
    expect(st.world.blocks, 'word world bytes are identical').toBe(v2.world.blocks);
    expect(st.world.size).toEqual(v2.world.size);
    expect(st.inventory).toEqual(v2.inventory);
    expect(st.skins).toEqual(v2.skins);
    expect(st.progress).toEqual(v2.progress);
    expect(st.explore.drops).toEqual(v2.explore.drops);
    expect(st.night.mobs).toEqual(v2.night.mobs);
    expect(st.night.pendingMisses).toEqual(v2.night.pendingMisses);
    // the parked math island: the world bytes, its biomes, night with the fast mob, and the parked drops
    const math = (await game.islandState('math'))!;
    expect(math, 'the math island is still there').not.toBeNull();
    const parkedV2 = v2.parked.math;
    expect(math.world.blocks, 'math world bytes are identical').toBe(parkedV2.world.blocks);
    expect(math.world.size).toEqual(parkedV2.world.size);
    expect(math.biomes).toEqual(parkedV2.biomes);
    expect(math.biomes.bossesBeaten).toEqual(['quarry', 'canyon', 'valley']);
    expect(math.night.mobs).toEqual(parkedV2.night.mobs);
    expect(math.night.fast).toEqual(['f-3x7']);
    expect(math.explore.drops, 'parked math drops survive').toEqual(parkedV2.explore.drops);
    expect(math.explore.drops.length).toBeGreaterThan(0);
    // the three new sections start empty
    expect(st.table.rowsCrafted).toEqual([]);
    expect(st.table.foundationGiven).toBe(false);
    // the citadel opens on load the stations the word bosses the child already beat have earned (phase2-sync
    // reconcileMath -> openStations), so a migrated child does not have to finish a word round first
    expect(st.citadel.opened).toEqual(['bridge', 'duel']);
    expect(st.mathGates).toBeTruthy();
    expect(t.errors).toEqual([]);
  });

  test('backup-v2 is kept once, equals the record that was seeded, and later loads never overwrite it', async ({ game, page }) => {
    const v2 = await game.openWithV2Fixture();
    await page.evaluate(() => (window as any).__hgram.flush());
    const keys = await game.idbKeys();
    expect(keys).toContain('backup-v2');
    expect(keys, 'a healthy v2 save needs no backup-v1').not.toContain('backup-v1');
    expect(keys.filter((k) => k.startsWith('corrupt-'))).toEqual([]);
    expect(await game.idbGet('backup-v2')).toEqual(v2);
    expect(((await game.idbGet('main')) as any).version).toBe(3);
    await game.setState((s) => { s.xp += 5; });
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    await game.reopen();
    expect(await game.idbGet('backup-v2')).toEqual(v2);
    expect(((await game.idbGet('main')) as any).version).toBe(3);
  });

  test('the first table visit lights the facts the child already knew, with the fly-in; later visits do not repeat it', async ({ game, page }) => {
    await game.openWithV2Fixture();
    await game.switchIsland('math');
    const before = tableView(await game.state(), MATH.catalog());
    expect(before.cells.filter((c) => c.fresh).length, 'the known facts are all fresh (never shown) before the first visit').toBeGreaterThan(10);
    expect((await game.state()).table.foundationGiven).toBe(false);
    await page.locator(tid('btn-table')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-table');
    // the fly-in: the fresh cells animate in, then settle
    await expect.poll(async () => page.locator('[data-testid^="table-cell-"][data-fresh="1"]').count(), { timeout: 3000 }).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOT}/e1p2-table-flyin.png` });
    await page.waitForTimeout(2800);
    const v = tableView(await game.state(), MATH.catalog());
    expect(v.lit, 'known facts (x2, x5, x10 and some of x3) are lit on top of the foundation').toBeGreaterThan(19 + 10);
    await expect(page.locator(tid('table-progress'))).toHaveAttribute('data-lit', String(v.lit));
    expect(v.rowsCrafted, 'no row is crafted by a migration').toEqual([1]);
    await page.screenshot({ path: `${SHOT}/e1p2-table-after-migration.png` });
    // a second visit: nothing is fresh
    await game.go('world');
    await page.locator(tid('btn-table')).tap();
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid^="table-cell-"][data-fresh="1"]')).toHaveCount(0);
    void P2_TID;
  });

  test('a save from a NEWER version (4) is refused with the retry screen and `main` is never overwritten', async ({ game, page }) => {
    const record = await loadV2SaveFixture(page, { mutate: (r) => { r.version = 4; r.futureField = { keep: 'me' }; } });
    await page.goto(gameUrl('/', { seed: 7 }));
    await expect(page.locator(tid('load-retry'))).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(tid('load-fresh'))).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOT}/e1p2-load-error-v4.png` });
    const main = (await game.idbGet('main')) as any;
    expect(main.version).toBe(4);
    expect(main.futureField).toEqual({ keep: 'me' });
    expect(main.xp).toBe(record.xp);
    expect(await game.idbKeys()).not.toContain('backup-v2');
    expect(await page.evaluate(() => !!(window as any).__hgram)).toBe(false);
  });

  test('the committed v2 fixture is a version-2 record without the three phase-2 sections', async () => {
    const v2 = v2Fixture();
    expect(v2.version).toBe(2);
    expect(v2.table).toBeUndefined();
    expect(v2.citadel).toBeUndefined();
    expect(v2.mathGates).toBeUndefined();
  });
});

test.describe('v1 save -> v3', () => {
  test('the v1 fixture still migrates, straight to v3, with backup-v1 and no backup-v2', async ({ game, page }) => {
    const v1 = await game.openWithV1Fixture();
    await page.evaluate(() => (window as any).__hgram.flush());
    const st = await game.state();
    expect(st.version).toBe(3);
    expect(st.currentIsland).toBe('word');
    expect(st.world.blocks).toBe(v1.world.blocks);
    expect(st.progress).toEqual(v1.progress);
    expect(st.table.rowsCrafted).toEqual([]);
    const keys = await game.idbKeys();
    expect(keys).toContain('backup-v1');
    expect(keys).not.toContain('backup-v2');
    expect(await game.idbGet('backup-v1')).toEqual(v1);
    expect(((await game.idbGet('main')) as any).version).toBe(3);
    void loadV1SaveFixture;
  });
});
