/**
 * Island switching (E1, Review Focus #2). The child changes dimension on the map: two taps, a portal, and the
 * other island. Shared things stay (hearts, XP, bag, skins, achievements, streak, settings); the island's own things
 * do not mix (world, biomes, night, explore). A word-island function that runs while the child is on the math island
 * (prune on world mount, a parent-list edit, the world-save debounce firing late) must not lose math creatures.
 */
import { test, expect, tid, trackErrors } from './fixtures';
import type { Page } from '@playwright/test';
import { createListViaUi, passGate } from './helpers';
import { dbg, screenOf, select } from './world-helpers';

const SHARED = ['hearts', 'xp', 'skins', 'achievements', 'profile', 'settings', 'timers', 'heartPoints', 'progress'] as const;
const CHEST = { 'number-stone': 6, terracotta: 4, wood: 2, torch: 1 };

/** A top-surface cell near the figure, read from the saved world bytes (any island). */
async function surfaceNearFigure(page: Page): Promise<{ x: number; y: number; z: number }> {
  return page.evaluate(() => {
    const st = (window as any).__hgram.state();
    const [sx, sy, sz] = st.world.size as [number, number, number];
    const bytes = Uint8Array.from(atob(st.world.blocks), (c) => c.charCodeAt(0));
    const fx = Math.floor(st.world.avatar.x);
    const fz = Math.floor(st.world.avatar.z);
    const top = (x: number, z: number): number => {
      for (let y = sy - 1; y >= 0; y--) if (bytes[x + z * sx + y * sx * sz]) return y;
      return -1;
    };
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, 2]] as const) {
      const x = fx + dx;
      const z = fz + dz;
      const y = top(x, z);
      if (y >= 1) return { x, y, z };
    }
    throw new Error('no surface cell next to the figure');
  });
}

/** Place the selected block next to the figure with REAL taps (cell → ring → place). Returns after the ring closed. */
async function placeOneBlock(page: Page, block: string): Promise<void> {
  const cell = await surfaceNearFigure(page);
  await select(page, block);
  const p = await screenOf(page, cell.x, cell.y, cell.z);
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator(tid('action-ring'))).toBeVisible();
  await expect(page.locator(tid('ring-place'))).toBeEnabled();
  await page.locator(tid('ring-place')).tap();
  await expect(page.locator(tid('action-ring'))).toHaveCount(0);
}

const sharedOf = (st: any) => Object.fromEntries(SHARED.map((k) => [k, st[k]]));

test.describe('switching by the map (real taps)', () => {
  test('two taps (island tab → "עוברים לאי"), the portal swirls, then the math island', async ({ game, page }) => {
    const t = trackErrors(page);
    await game.open();
    expect(await game.island()).toBe('word');
    await page.locator(tid('btn-map')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'map');
    // the tabs: the child's island is raised, the other one invites
    await expect(page.locator(tid('island-tab-word'))).toHaveAttribute('data-here', '1');
    await expect(page.locator(tid('island-tab-math'))).toHaveAttribute('data-here', '0');
    await expect(page.locator(tid('switch-island')), 'no switch button for the island we are on').toHaveCount(0);

    await page.locator(tid('island-tab-math')).tap();
    await expect(page.locator(tid('island-tab-math'))).toHaveAttribute('aria-selected', 'true');
    // the math path: three biomes in a line, then the fork
    for (const id of ['quarry', 'canyon', 'valley', 'towers', 'wells']) await expect(page.locator(tid(`biome-${id}`))).toBeVisible();
    await expect(page.locator(tid('biome-fork'))).toBeVisible();
    await expect(page.locator(tid('biome-quarry'))).toHaveClass(/biome-open/);
    await expect(page.locator(tid('biome-canyon'))).toHaveClass(/biome-closed/);
    expect(await game.island(), 'just looking does not switch').toBe('word');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-map-math-tab.png' });

    await page.locator(tid('switch-island')).tap();
    await expect(page.locator(tid('portal'))).toBeVisible({ timeout: 3000 });
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-portal.png' });
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
    await expect(page.locator(tid('portal'))).toHaveCount(0, { timeout: 5000 });
    await page.waitForFunction(() => (window as any).__hgram.world().island === 'math');

    expect(await game.island()).toBe('math');
    const st = await game.state();
    expect(st.currentIsland).toBe('math');
    expect(st.biomes.current).toBe('quarry');
    expect(st.biomes.unlocked).toEqual(['quarry']);
    expect(st.biomes.bossesBeaten).toEqual([]);
    expect(st.parked.word, 'the word island is parked, whole').toBeTruthy();
    expect(st.parked.math).toBeUndefined();
    await expect(page.locator(tid('island-chip'))).toHaveAttribute('data-island', 'math');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-world-math.png' });
    expect(t.errors).toEqual([]);
  });

  test('and back: the same two taps, the word island returns exactly as it was', async ({ game, page }) => {
    await game.open();
    const wordBefore = await game.islandState('word');
    const blocksBefore = (await dbg(page)).blocks;
    await game.switchIsland('math', { viaUi: true });
    await game.switchIsland('word', { viaUi: true });
    expect(await game.island()).toBe('word');
    expect((await dbg(page)).blocks).toBe(blocksBefore);
    const wordAfter = await game.islandState('word');
    expect(wordAfter!.world.blocks, 'the world bytes did not change').toBe(wordBefore!.world.blocks);
    expect(wordAfter!.biomes).toEqual(wordBefore!.biomes);
    expect(wordAfter!.night).toEqual(wordBefore!.night);
    expect((await game.state()).parked.math, 'the math island is parked now').toBeTruthy();
  });

  test('the map shows status dots for the island the child is not on (a boss ready / a night waiting)', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.setState((s) => {
      // a night is waiting on the math island
      s.night = { active: true, mobs: ['f-2x5'], lastNightDay: '2026-01-01', pendingMisses: [], fast: [] };
    });
    await game.switchIsland('word');
    await game.go('map');
    await expect(page.locator(tid('island-dot-math-night'))).toBeVisible();
    await expect(page.locator(tid('island-dot-math-new')), 'the math island has been visited').toHaveCount(0);
  });
});

test.describe('what is shared and what is separate', () => {
  test('hearts, XP, bag, skins, achievements, streak and settings are the same on both islands', async ({ game }) => {
    await game.open();
    await game.setState((s) => {
      s.hearts = 4;
      s.xp = 137;
      s.inventory = { ...s.inventory, wood: 11, emerald: 3, apple: 2 };
      s.skins = ['classic', 'explorer'];
      s.achievements = { 'first-block': 1700000000000 };
      s.stats.streakDays = 5;
      s.stats.totalCorrect = 12;
      s.settings = { ...s.settings, sfxVolume: 0.4, speechRate: 0.7 };
      s.heartPoints = 6;
    });
    const before = await game.state();

    await game.switchIsland('math');
    const onMath = await game.state();
    expect(sharedOf(onMath)).toEqual(sharedOf(before));
    expect(onMath.stats).toEqual(before.stats);
    // the bag is the same bag, plus the one-time welcome chest
    for (const [id, n] of Object.entries(before.inventory) as [string, number][]) {
      expect(onMath.inventory[id] ?? 0, id).toBe(n + ((CHEST as Record<string, number>)[id] ?? 0));
    }
    for (const [id, n] of Object.entries(CHEST)) expect(onMath.inventory[id], id).toBe((before.inventory[id] ?? 0) + n);

    // a change made on the math island is visible on the word island
    await game.setState((s) => { s.hearts = 3; s.xp += 10; s.skins = [...s.skins, 'digit-miner']; s.inventory.emerald = 5; });
    await game.switchIsland('word');
    const back = await game.state();
    expect(back.hearts).toBe(3);
    expect(back.xp).toBe(147);
    expect(back.skins).toContain('digit-miner');
    expect(back.inventory.emerald).toBe(5);
    expect(back.stats).toEqual(before.stats);
    expect(back.settings).toEqual(before.settings);
  });

  test('world, biomes, night and explore are separate; switching back restores each exactly', async ({ game, page }) => {
    await game.open();
    // give the word island a recognisable state
    await game.setState((s) => {
      s.night = { active: true, mobs: ['w-door'], lastNightDay: '2026-12-01', pendingMisses: ['w-door', 'w-sun'], fast: [] };
      s.biomes.unlocked = ['meadow', 'forest'];
      s.biomes.current = 'forest';
      s.biomes.bossesBeaten = ['meadow'];
      s.explore.miningRoundsDone = 4;
    });
    const wordNight = (await game.state()).night;
    const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
    expect(ore).not.toBeNull();
    const wordBlocks = (await dbg(page)).blocks;

    await game.switchIsland('math');
    const m = await game.state();
    expect(m.night, 'the math island has its own, quiet night').toMatchObject({ active: false, mobs: [], pendingMisses: [] });
    expect(m.biomes).toEqual({ unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] });
    expect(m.explore.miningRoundsDone, 'miningRoundsDone counts per island').toBe(0);
    expect(m.explore.ores.some((o: any) => o.x === ore.x && o.z === ore.z), 'the word island rock is not on the math island').toBe(false);
    expect((await game.world()).ores).toBe(m.explore.ores.length);
    expect((await game.world()).mobs).toBe(0);
    expect((await game.world()).night).toBe(false);
    await expect(page.locator(tid('night-banner')), 'no word night on the math island').toHaveCount(0);
    expect((await dbg(page)).blocks, 'a different world').not.toBe(wordBlocks);
    expect(m.parked.word!.night).toEqual(wordNight);

    // the math island gets its own misses
    await game.setState((s) => { s.night.pendingMisses = ['f-3x4']; s.explore.miningRoundsDone = 2; });
    await game.switchIsland('word');
    const w = await game.state();
    expect(w.night).toEqual(wordNight);
    expect(w.biomes).toMatchObject({ current: 'forest', bossesBeaten: ['meadow'] });
    expect(w.explore.miningRoundsDone).toBe(4);
    // the rock is still here (the island may add its own daily rock when it mounts, so "contains", not "equals")
    expect(w.explore.ores.some((o: any) => o.id === ore.id && o.block === 'iron-ore' && o.x === ore.x && o.z === ore.z)).toBe(true);
    expect((await dbg(page)).blocks).toBeGreaterThanOrEqual(wordBlocks);
    expect((await game.world()).ores).toBe(w.explore.ores.length);
    expect((await game.world()).mobs).toBe(1);
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    // and the math island kept its own
    const math = await game.islandState('math');
    expect(math!.night.pendingMisses).toEqual(['f-3x4']);
    expect(math!.explore.miningRoundsDone).toBe(2);
  });

  test('a block placed on the math island stays there; the word island block count does not change', async ({ game, page }) => {
    const t = trackErrors(page);
    await game.open();
    const wordBlocks = (await dbg(page)).blocks;
    await game.switchIsland('math', { viaUi: true });
    await expect(page.locator(tid('goal-chip'))).toBeVisible();
    const mathBlocks0 = (await dbg(page)).blocks;
    expect((await game.state()).inventory['number-stone']).toBe(6);
    const woodBefore = (await game.state()).inventory.wood;

    await placeOneBlock(page, 'wood');
    expect((await dbg(page)).blocks).toBe(mathBlocks0 + 1);
    expect((await game.state()).inventory.wood).toBe(woodBefore - 1);

    await game.switchIsland('word', { viaUi: true });
    expect((await dbg(page)).blocks, 'the word island count is unchanged').toBe(wordBlocks);

    await game.switchIsland('math', { viaUi: true });
    expect((await dbg(page)).blocks, 'the math island kept the block').toBe(mathBlocks0 + 1);
    expect(t.errors).toEqual([]);
  });

  test('a block placed a moment before the switch is not lost (the world-save debounce)', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    const blocks0 = (await dbg(page)).blocks;
    const cell = await surfaceNearFigure(page);
    await select(page, 'wood');
    const p = await screenOf(page, cell.x, cell.y, cell.z);
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator(tid('ring-place'))).toBeEnabled();
    // place and switch in the same breath: the debounced world save has not fired yet
    await page.evaluate(() => {
      (document.querySelector('[data-testid="ring-place"]') as HTMLElement).click();
      void (window as any).__hgram.switchIsland('word');
    });
    await page.waitForFunction(() => (window as any).__hgram.world().island === 'word', null, { timeout: 15_000 });
    await game.switchIsland('math');
    expect((await dbg(page)).blocks, 'the block survived the late debounce').toBe(blocks0 + 1);
    const saved = await game.islandState('word');
    expect(saved, 'the word island is intact').not.toBeNull();
  });

  test('the welcome chest blocks (number stone, terracotta) can be placed at once: they are in the hotbar', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await expect(page.locator('[data-testid^="hotbar-slot-"][data-block="number-stone"]'), 'number-stone is in the hotbar').toHaveCount(1);
    await expect(page.locator('[data-testid^="hotbar-slot-"][data-block="terracotta"]'), 'terracotta is in the hotbar').toHaveCount(1);
    await placeOneBlock(page, 'number-stone');
    expect((await game.state()).inventory['number-stone']).toBe(5);
  });

  test('the bag lists the math blocks the child owns (number stone, terracotta), so they can be pinned and placed', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.go('inventory');
    await expect(page.locator(tid('bag-number-stone')), 'number-stone is in the bag').toHaveCount(1);
    await expect(page.locator(tid('bag-terracotta')), 'terracotta is in the bag').toHaveCount(1);
    await expect(page.locator(tid('bag-wood'))).toHaveCount(1);
  });

  test('the welcome chest is given once, on the first visit only', async ({ game }) => {
    await game.open();
    const stone0 = (await game.state()).inventory['number-stone'] ?? 0;
    expect(stone0).toBe(0);
    await game.switchIsland('math');
    expect((await game.state()).inventory['number-stone']).toBe(6);
    await game.setState((s) => { s.inventory['number-stone'] = 2; s.inventory.torch = 0; });
    await game.switchIsland('word');
    await game.switchIsland('math');
    await game.switchIsland('word');
    const inv = (await game.state()).inventory;
    expect(inv['number-stone'], 'a second visit adds nothing').toBe(2);
    expect(inv.torch ?? 0).toBe(0);
  });
});

test.describe('persistence of the current island', () => {
  test('a reload reopens the math island; after switching back, a reload reopens the word island', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.setState((s) => { s.biomes.current = 'quarry'; s.night.pendingMisses = ['m-add.1']; });
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    expect(await game.island()).toBe('math');
    expect((await game.world()).island).toBe('math');
    expect((await game.state()).night.pendingMisses).toEqual(['m-add.1']);
    await expect(page.locator(tid('island-chip'))).toHaveAttribute('data-island', 'math');

    await game.switchIsland('word');
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    expect(await game.island()).toBe('word');
    expect((await game.world()).island).toBe('word');
    expect((await game.islandState('math'))!.night.pendingMisses).toEqual(['m-add.1']);
  });
});

test.describe('a word-island function that runs while the child is on the math island', () => {
  test('the night screen and the world mount prune with both islands\' items: math creatures stay', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.forceNight(['f-3x4', 'm-add.2', 'f-7x8'], ['f-7x8']);
    expect((await game.state()).night.mobs).toEqual(['f-3x4', 'm-add.2', 'f-7x8']);
    await game.go('night'); // pruneNightNow on build
    await expect(page.locator(tid('mob-card'))).toHaveCount(3);
    await game.go('world'); // prune on world mount
    await game.go('night');
    await expect(page.locator(tid('mob-card'))).toHaveCount(3);
    const st = await game.state();
    expect(st.night.mobs).toEqual(['f-3x4', 'm-add.2', 'f-7x8']);
    expect(st.night.fast).toEqual(['f-7x8']);
  });

  test('editing a parent list (create, then switch it off) does not remove math creatures or misses', async ({ game, page }) => {
    test.setTimeout(90_000);
    await game.open();
    await game.switchIsland('math');
    await game.setState((s) => { s.night.pendingMisses = ['m-sub.1']; });
    await game.forceNight(['f-2x5', 'm-add.1']);

    await createListViaUi(game, 'רשימה', 'שולחן\nכיסא\nספר');
    const afterCreate = await game.state();
    expect(afterCreate.parentLists.length).toBe(1);
    expect(afterCreate.night.mobs, 'math creatures survive a word list edit').toEqual(['f-2x5', 'm-add.1']);
    expect(afterCreate.night.pendingMisses).toEqual(['m-sub.1']);
    expect(afterCreate.currentIsland).toBe('math');

    // delete the list's items from the content pool: switch the list off
    await game.setState((s) => { s.parentLists[0].active = false; });
    await game.go('night');
    await expect(page.locator(tid('mob-card'))).toHaveCount(2);
    await game.go('world');
    const st = await game.state();
    expect(st.night.mobs).toEqual(['f-2x5', 'm-add.1']);
    expect(st.night.pendingMisses).toEqual(['m-sub.1']);
  });

  test('a night waiting on the OTHER island is not touched by anything the child does here', async ({ game, page }) => {
    await game.open();
    await game.setState((s) => { s.night = { active: true, mobs: ['w-door'], lastNightDay: '2026-12-01', pendingMisses: ['w-door'], fast: [] }; });
    await game.switchIsland('math');
    // play a little on the math island: a round of three, a mastered level, the parents' area opened
    await game.learnMath(['m-add.1'], 2);
    await passGate(game);
    await game.go('world');
    const word = await game.islandState('word');
    expect(word!.night).toEqual({ active: true, mobs: ['w-door'], lastNightDay: '2026-12-01', pendingMisses: ['w-door'], fast: [] });
    await game.switchIsland('word');
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    expect((await game.state()).night.mobs).toEqual(['w-door']);
  });
});

test.describe('night on each island', () => {
  test('switching is allowed during a night: each island\'s night waits on its island', async ({ game, page }) => {
    await game.open();
    await game.setState((s) => { s.night = { active: true, mobs: ['w-door'], lastNightDay: '2026-12-01', pendingMisses: ['w-door'], fast: [] }; });
    await game.go('world');
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    await game.switchIsland('math', { viaUi: true });
    await expect(page.locator(tid('night-banner'))).toHaveCount(0);
    await game.forceNight(['f-4x4']);
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    expect((await game.world()).mobs).toBe(1);
    await game.switchIsland('word', { viaUi: true });
    expect((await game.world()).mobs, 'the word creature, not the math one').toBe(1);
    expect((await game.state()).night.mobs).toEqual(['w-door']);
    expect((await game.islandState('math'))!.night.mobs).toEqual(['f-4x4']);
  });

  test('a map you can open on the math island also shows the way back', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await page.locator(tid('island-chip')).tap(); // the chip next to the biome name opens the map
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'map');
    await expect(page.locator(tid('island-tab-math'))).toHaveAttribute('data-here', '1');
    await page.locator(tid('island-tab-word')).tap();
    await page.locator(tid('switch-island')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
    await page.waitForFunction(() => (window as any).__hgram.world().island === 'word');
  });
});

test('the two worlds look different (palette per island): screenshots for the review', async ({ game, page }) => {
  await game.open();
  await page.waitForTimeout(800);
  await page.waitForTimeout(600); // let the fade-in finish
  await page.screenshot({ path: 'test-results/screens/e1-island-word.png' });
  await game.switchIsland('math');
  await page.waitForTimeout(1200);
  await page.waitForTimeout(600); // let the fade-in finish
  await page.screenshot({ path: 'test-results/screens/e1-island-math.png' });
  const a = (await game.world()) as Record<string, unknown>;
  expect(a.island).toBe('math');
  const bad: string[] = await page.evaluate(() => {
    const out: string[] = [];
    const ui = document.getElementById('ui')!;
    ui.querySelectorAll('*').forEach((el) => { if (/[A-Za-z]/.test(el.textContent && el.children.length === 0 ? el.textContent : '')) out.push(el.tagName); });
    return out;
  });
  expect(bad, 'no Latin text on the math island world screen').toEqual([]);
});
