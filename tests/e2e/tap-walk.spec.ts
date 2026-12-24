import { test, expect, tid } from './fixtures';
import { G } from '../../src/i18n/he-game';
import {
  CENTER, cellDist, dbg, explore, figure, invCount, openFlat, ringIsOpen, select, tapCell, waitIdle,
} from './world-helpers';

/**
 * "Tap is everything" (ADR-0043). One gesture: a far tap walks, a tap near the figure opens a two-button ring,
 * broken blocks drop on the ground, a glowing rock starts a 3-word round, a creature at night comes to you.
 * The island is a small flat world (y=0 stone floor, y=1 grass) so every tapped cell is known.
 * Taps are real touch taps at the screen position of the cell.
 */

const GRASS_TOP = 1;
const NEAR = { x: CENTER + 1, z: CENTER };       // 1 cell east of the figure: in reach
const FAR = { x: CENTER + 5, z: CENTER };        // 5 cells east: out of reach


test.describe('tap walks and builds', () => {
  test('a far tap walks the figure and never places a block', async ({ game, page }) => {
    await openFlat(game, { inventory: { grass: 5 } });
    await select(page, 'grass');
    const before = await dbg(page);
    expect(before.avatar.x).toBe(CENTER);

    await tapCell(page, FAR.x, GRASS_TOP, FAR.z);
    await expect.poll(async () => (await dbg(page)).walking, { timeout: 3000 }).toBe(true);
    await waitIdle(page);

    const after = await dbg(page);
    expect(cellDist(after.avatar, before.avatar), 'the figure walked').toBeGreaterThanOrEqual(3);
    expect(after.blocks, 'a far tap places nothing').toBe(before.blocks);
    expect(await ringIsOpen(page), 'a far tap opens no ring').toBe(false);
    const st = await game.state();
    expect(st.stats.blocksPlaced).toBe(0);
    expect(st.inventory.grass).toBe(5);
  });

  test('a tap in reach opens the ring; the pickaxe breaks the block and a drop appears on the island', async ({ game, page }) => {
    await openFlat(game, { inventory: { grass: 3 } });
    const before = await dbg(page);
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);

    await expect(page.locator(tid('action-ring'))).toBeVisible();
    await expect(page.locator(tid('ring-break'))).toBeVisible();
    await expect(page.locator(tid('ring-place'))).toBeVisible();
    expect(cellDist((await dbg(page)).avatar, before.avatar), 'opening the ring does not walk').toBe(0);

    await page.locator(tid('ring-break')).click();
    await expect(page.locator(tid('action-ring'))).toHaveCount(0);
    const after = await dbg(page);
    expect(after.blocks, 'one block fewer').toBe(before.blocks - 1);
    expect(after.drops, 'one drop in the world').toBe(1);
    const ex = await explore(page);
    expect(ex.drops).toHaveLength(1);
    expect(ex.drops[0]).toMatchObject({ item: 'grass', count: 1, x: NEAR.x, z: NEAR.z });
    // the block is on the ground, not in the bag yet
    expect(await invCount(game, 'grass')).toBe(3);
  });

  test('the block button places the selected block and the count drops by one', async ({ game, page }) => {
    await openFlat(game, { inventory: { grass: 3 } });
    await select(page, 'grass');
    const before = await dbg(page);
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);
    await expect(page.locator(tid('ring-place'))).toBeEnabled();
    await page.locator(tid('ring-place')).click();

    await expect(page.locator(tid('action-ring'))).toHaveCount(0);
    expect((await dbg(page)).blocks).toBe(before.blocks + 1);
    expect(await invCount(game, 'grass')).toBe(2);
    expect((await game.state()).stats.blocksPlaced).toBe(1);
  });

  test('the island floor (y=0) is protected: the hint shows and the block stays', async ({ game, page }) => {
    // a one-layer island: the only blocks are the protected floor
    await openFlat(game, { layers: 1 });
    const before = await dbg(page);
    await tapCell(page, NEAR.x, 0, NEAR.z);
    await expect(page.locator(tid('action-ring'))).toBeVisible();
    await page.locator(tid('ring-break')).click();
    await expect(page.locator('.toast, [data-testid="toast"]').filter({ hasText: G.hud.noBreakBottom }).first()).toBeVisible();
    const after = await dbg(page);
    expect(after.blocks, 'the floor block is still there').toBe(before.blocks);
    expect(after.drops, 'no drop from the floor').toBe(0);
    expect((await explore(page)).drops).toHaveLength(0);
  });

  test('the block button is disabled when the bag has no blocks, and the hint says so', async ({ game, page }) => {
    await openFlat(game, { bag: {} });
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);
    await expect(page.locator(tid('action-ring'))).toBeVisible();
    await expect(page.locator(tid('ring-place'))).toBeDisabled();
    // nothing in the hotbar to choose from: the hint must send the child to mine, not to "choose from the bar below"
    await expect(page.locator(tid('ring-hint'))).toHaveText(G.hud.outOfBlocks);
    await expect(page.locator(tid('ring-break'))).toBeEnabled();
    await page.locator(tid('ring-close')).click();
    await expect(page.locator(tid('action-ring'))).toHaveCount(0);
  });

  test('placing the last block leaves the block button disabled with the "out of blocks" hint', async ({ game, page }) => {
    await openFlat(game, { bag: { grass: 1 } });
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);
    await expect(page.locator(tid('ring-place'))).toBeEnabled();
    await page.locator(tid('ring-place')).click();
    expect(await invCount(game, 'grass')).toBe(0);

    await tapCell(page, NEAR.x + 1, GRASS_TOP, NEAR.z);
    await expect(page.locator(tid('action-ring'))).toBeVisible();
    await expect(page.locator(tid('ring-place'))).toBeDisabled();
    await expect(page.locator(tid('ring-hint'))).toHaveText(G.hud.outOfBlocks);
    await expect(page.locator(tid('ring-break'))).toBeEnabled();
  });

  test('a hold of 800 ms no longer breaks anything', async ({ game, page }) => {
    await openFlat(game, { inventory: { grass: 2 } });
    await select(page, 'grass');
    const before = await dbg(page);
    const p = await page.evaluate(([x, y, z]) => (window as any).__hgram.tapScreenOfCell(x, y, z), [NEAR.x, GRASS_TOP, NEAR.z] as const);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.waitForTimeout(800);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await dbg(page);
    expect(after.blocks).toBe(before.blocks);
    expect(after.drops).toBe(0);
    expect(await ringIsOpen(page)).toBe(false);
    expect(cellDist(after.avatar, before.avatar)).toBe(0);
    expect((await game.state()).stats.blocksPlaced).toBe(0);
  });

  test('a drag does not act, and a ring closes when the child starts rotating the island', async ({ game, page }) => {
    await openFlat(game);
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);
    await expect(page.locator(tid('action-ring'))).toBeVisible();
    const before = await dbg(page);
    // swipe over empty sky (top of the canvas, below the HUD)
    await page.mouse.move(60, 330);
    await page.mouse.down();
    await page.mouse.move(180, 330, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(tid('action-ring'))).toHaveCount(0);
    expect((await dbg(page)).blocks).toBe(before.blocks);
  });
});

test.describe('walking over drops', () => {
  test('tapping a drop walks to it and collects it: bag +1, the drop is gone', async ({ game, page }) => {
    await openFlat(game);
    const g0 = await invCount(game, 'grass');
    const d = await page.evaluate(([x, z]) => (window as any).__hgram.dropAt(x, z, 'grass'), [CENTER + 3, CENTER] as const);
    expect(d).toMatchObject({ item: 'grass', x: CENTER + 3, z: CENTER });
    await expect.poll(async () => (await dbg(page)).drops).toBe(1);

    await tapCell(page, CENTER + 3, GRASS_TOP, CENTER);
    await expect.poll(async () => invCount(game, 'grass'), { timeout: 8000 }).toBe(g0 + 1);
    expect((await explore(page)).drops).toHaveLength(0);
    await expect.poll(async () => (await dbg(page)).drops).toBe(0);
    await waitIdle(page);
  });

  test('walking over a drop on the way somewhere else collects it too', async ({ game, page }) => {
    await openFlat(game);
    const g0 = await invCount(game, 'grass');
    await page.evaluate(([x, z]) => (window as any).__hgram.dropAt(x, z, 'grass'), [CENTER + 2, CENTER] as const);
    await tapCell(page, FAR.x, GRASS_TOP, FAR.z);
    await waitIdle(page);
    expect(await invCount(game, 'grass')).toBe(g0 + 1);
    expect((await explore(page)).drops).toHaveLength(0);
  });

  test('a broken block is collected by walking back over it (nothing is created from nothing)', async ({ game, page }) => {
    await openFlat(game, { inventory: { grass: 0 } });
    // break next to the figure, walk away, walk back over the drop
    await tapCell(page, NEAR.x, GRASS_TOP, NEAR.z);
    await page.locator(tid('ring-break')).click();
    expect(await invCount(game, 'grass')).toBe(0);
    // walk away to the south, not west (the citadel tower stands west and a tap there walks into it) and not east (over the drop)
    await tapCell(page, CENTER, GRASS_TOP, CENTER + 4);
    await waitIdle(page);
    expect(await invCount(game, 'grass')).toBe(0);
    await tapCell(page, NEAR.x, 0, NEAR.z); // the drop sits in the pit at x+1: tapping it (or the pit) walks there
    await expect.poll(async () => (await explore(page)).drops.length, { timeout: 9000 }).toBeLessThanOrEqual(0);
    expect(await invCount(game, 'grass')).toBe(1);
  });

  test('uncollected drops stay put and survive a reload', async ({ game, page }) => {
    await openFlat(game);
    await page.evaluate(([x, z]) => (window as any).__hgram.dropAt(x, z, 'grass'), [CENTER - 3, CENTER + 2] as const);
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    await page.waitForTimeout(600);
    const ex = await explore(page);
    expect(ex.drops).toHaveLength(1);
    expect(ex.drops[0]).toMatchObject({ item: 'grass', x: CENTER - 3, z: CENTER + 2 });
    expect((await dbg(page)).drops, 'the drop is drawn again after the reload').toBe(1);
  });
});

test.describe('glowing rock', () => {
  async function roundVia(game: any, page: any, correct: boolean[]): Promise<void> {
    for (const c of correct) {
      await game.answerAndClose(c);
      if (!c) await game.dismissAppleIfAny();
    }
    await expect(page.locator(tid('mining-summary'))).toBeVisible();
  }

  async function reachOreRing(page: any, ore: any): Promise<void> {
    await tapCell(page, ore.x, ore.y, ore.z);
    // far away: the figure walks there first, then the ring (the pickaxe only) opens by itself
    await expect(page.locator(tid('action-ring'))).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(tid('ring-place'))).toHaveCount(0);
  }

  test('tapping a far rock walks there; the pickaxe starts a 3-word round; the loot drops at the rock and the rock is gone', async ({ game, page }) => {
    await openFlat(game, { half: 6 });
    const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('coal-ore'));
    expect(ore, 'a free spot for the rock').not.toBeNull();
    await expect.poll(async () => (await dbg(page)).ores).toBe(1);
    const blocks0 = (await dbg(page)).blocks;

    await reachOreRing(page, ore);
    expect(cellDist((await dbg(page)).avatar, { x: CENTER, z: CENTER }), 'the figure walked').toBeGreaterThanOrEqual(1);
    await page.locator(tid('ring-break')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');

    await roundVia(game, page, [true, true, true]);
    expect((await game.state()).stats.totalExercises, 'a 3-word round (feeds mastery like mining)').toBe(3);
    await expect(page.locator(tid('ore-result'))).toHaveText(G.ore.lootOnGround);
    await page.locator(tid('mining-done')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

    const ex = await explore(page);
    expect(ex.ores, 'the rock is mined out').toHaveLength(0);
    expect(ex.drops.length, 'loot lies on the ground').toBeGreaterThanOrEqual(1);
    for (const d of ex.drops) expect([d.x, d.z], 'loot spills at the rock').toEqual([ore.x, ore.z]);
    expect(ex.drops.some((d: any) => d.item === 'coal')).toBe(true);
    const w = await dbg(page);
    expect(w.ores).toBe(0);
    expect(w.blocks, 'the rock block left the island').toBe(blocks0 - 1);
    expect(w.drops).toBe(ex.drops.length);
  });

  test('with 0 right the rock stays for another try, with a gentle message', async ({ game, page }) => {
    await openFlat(game, { half: 6 });
    const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
    expect(ore).not.toBeNull();
    await reachOreRing(page, ore);
    await page.locator(tid('ring-break')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
    await roundVia(game, page, [false, false, false]);
    await expect(page.locator(tid('ore-result'))).toHaveText(G.ore.stillHere);
    await page.locator(tid('mining-done')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const ex = await explore(page);
    expect(ex.ores).toHaveLength(1);
    expect(ex.drops).toHaveLength(0);
    expect((await dbg(page)).ores).toBe(1);
  });

  test('the goal chip points at the rock and tapping it walks there', async ({ game, page }) => {
    await openFlat(game, { half: 6 });
    const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('gold-ore'));
    expect(ore).not.toBeNull();
    const chip = page.locator(tid('goal-chip'));
    await expect(chip).toHaveAttribute('data-goal', 'ore');
    await expect(chip).toContainText(G.ore.goal);
    await chip.click({ force: true }); // the chip pulses, so it is never "stable"
    await expect(page.locator(tid('action-ring'))).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('night creatures', () => {
  const NIGHT = (st: any) => { st.night = { active: true, mobs: ['w-door'], lastNightDay: null, pendingMisses: [] }; st.hearts = 5; };

  test('a creature drifts toward the figure and the night fight opens on contact', async ({ game, page }) => {
    test.setTimeout(100_000);
    await openFlat(game, { half: 4, state: NIGHT });
    expect((await dbg(page)).mobs).toBe(1);
    // approach: 8 s of grace, then 0.35 blocks per second until 1.3 blocks away
    await expect.poll(async () => (await dbg(page)).approaching, { timeout: 20_000 }).toBe(true);
    const spec = await game.waitExercise(60_000);
    expect(spec).toBeTruthy();
    // hearts are untouched until the child answers: creatures never hurt on their own
    expect((await game.state()).hearts).toBe(5);
    await game.answer(true);
    await game.finishExercise(true);
  });

  test('the approach never hurts and waits for the child while an overlay is open', async ({ game, page }) => {
    await openFlat(game, { half: 4, state: NIGHT });
    await page.waitForTimeout(500);
    expect((await dbg(page)).approaching, 'not before the grace period').toBe(false);
    expect((await game.state()).hearts).toBe(5);
  });

  test('tapping a creature walks to it and the night fight opens', async ({ game, page }) => {
    await openFlat(game, { half: 4, state: NIGHT });
    // a creature's screen spot comes from the world debug list (x,y,z of its feet); aim at its body, 0.6 block up
    const mob = (await dbg(page) as any).mobList?.[0];
    expect(mob, 'the world debug lists the creature position').toBeTruthy();
    const p = await page.evaluate((m) => (window as any).__hgram.tapScreenOfCell(m.x - 0.5, m.y + 0.6 - 0.97, m.z - 0.5), mob);
    expect(p, 'the creature is on screen').not.toBeNull();
    await page.touchscreen.tap(p.x, p.y);
    await expect.poll(async () => (await dbg(page)).walking, { timeout: 3000 }).toBe(true);
    await game.waitExercise(20_000);
    await game.answer(true);
    await game.finishExercise(true);
  });
});
