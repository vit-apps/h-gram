/**
 * E2 parent-math: the parents' view of the math island (gate -> home -> math progress) and the timer switch.
 *
 * A parent opens this to see: which islands the child has been to and how far, how each skill is going, and the
 * 2..9 multiplication table as a heat map. The page is read-only and must be right while an island is PARKED
 * (the child stands on the other island), because that is the common case: the parent opens it from the word island.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, tid, horizontalOverflow, latinLeaks, type Game } from './fixtures';
import { passGate, knownProgress } from './helpers';
import { biomeLevelIds } from './math-helpers';
import { MATH_BIOME_IDS } from '../../src/data/defaults';
import { BIOME_NAMES } from '../../src/i18n/he-game';
import { MATH_COMMON } from '../../src/i18n/math/common';
import { MATH_PARENT } from '../../src/i18n/math/parent';

const OUT = 'test-results/screens';

const prog = (o: Partial<Record<string, number>>) => ({
  ...knownProgress(2, Date.now()), ...o,
});

/** A child who has practised facts and a few levels: one of every heat-map colour, in the grid and in the strip. */
async function seedMathProgress(game: Game): Promise<void> {
  const now = Date.now();
  const progress = {
    'f-3x7': prog({ level: 2, box: 2, seen: 5, correct: 5 }),                                  // learned
    'f-2x5': prog({ level: 1, box: 1, seen: 2, correct: 2 }),                                  // in progress
    'f-4x6': prog({ level: 0, box: 0, seen: 3, correct: 1, wrong: 2, streak: 0 }),             // recent miss (a wrong last answer)
    'f-10x4': prog({ level: 2, box: 2, seen: 4, correct: 4 }),                                 // learned, in the strip
    'f-10x7': prog({ level: 0, box: 0, seen: 2, correct: 0, wrong: 2, streak: 0 }),            // recent miss, in the strip
    'f-5x5': prog({ level: 1, box: 1, seen: 3, correct: 3 }),                                  // in progress, but a miss waits for tonight
    'm-add.1': prog({ level: 2, box: 2, seen: 5, correct: 5 }),                                // learned
    'm-add.2': prog({ level: 1, box: 1, seen: 2, correct: 2 }),                                // learning
  };
  await game.page.evaluate(([p, t]) => {
    const hg = (window as any).__hgram;
    hg.setState({ progress: { ...hg.state().progress, ...(p as object) } });
    void t;
  }, [progress, now] as const);
}

/** Visit the math island once, leave a waiting miss there, and come back to the word island (math is parked). */
async function parkMathWithMiss(game: Game): Promise<void> {
  await game.switchIsland('math');
  await game.setState((st) => { st.night.pendingMisses = ['f-5x5']; });
  await game.switchIsland('word');
}

async function openParentMath(game: Game): Promise<void> {
  await passGate(game);
  await game.page.locator(tid('home-math')).tap();
  await expect(game.page.locator('#ui')).toHaveAttribute('data-screen', 'parent-math');
}

test.describe('parent-math: heat map', () => {
  test('every state has its colour, symmetric cells share one fact, the x10 anchors live only in the strip', async ({ game, page }) => {
    await game.open();
    await seedMathProgress(game);
    await parkMathWithMiss(game);
    await openParentMath(game);
    const cell = (id: string) => page.locator(tid(id));

    for (const id of ['heat-3-7', 'heat-7-3']) await expect(cell(id), id).toHaveAttribute('data-state', 'learned');
    for (const id of ['heat-2-5', 'heat-5-2']) await expect(cell(id), id).toHaveAttribute('data-state', 'in-progress');
    for (const id of ['heat-4-6', 'heat-6-4']) await expect(cell(id), id).toHaveAttribute('data-state', 'recent-miss');
    for (const id of ['heat-8-9', 'heat-9-8', 'heat-2-2']) await expect(cell(id), id).toHaveAttribute('data-state', 'unseen');
    // a fact that is only "in progress" but has a miss waiting for tonight on the PARKED math island shows the miss
    await expect(cell('heat-5-5')).toHaveAttribute('data-state', 'recent-miss');
    await expect(cell('heat-3-7')).toHaveAttribute('data-fact', 'f-3x7');
    await expect(cell('heat-7-3')).toHaveAttribute('data-fact', 'f-3x7');

    // the x10 strip
    await expect(cell('heat-x10-4')).toHaveAttribute('data-state', 'learned');
    await expect(cell('heat-x10-7')).toHaveAttribute('data-state', 'recent-miss');
    await expect(cell('heat-x10-2')).toHaveAttribute('data-state', 'unseen');
    await expect(page.locator(`${tid('heat-strip')} .pm-cell`)).toHaveCount(9);
    await expect(page.locator(`${tid('heat-grid')} .pm-cell`)).toHaveCount(64);
    await expect(page.locator(`${tid('heat-grid')} [data-fact^="f-10x"]`), 'no anchor inside the 2..9 grid').toHaveCount(0);
    await expect(page.locator(`${tid('heat-strip')} [data-fact^="f-10x"]`), '10x2 .. 10x10').toHaveCount(9);

    // colour is never the only signal: every state has a glyph or a Hebrew label, and the legend explains all four
    await expect(cell('heat-3-7')).toHaveText('✓');
    await expect(cell('heat-4-6')).toHaveText('✗');
    for (const st of ['learned', 'in-progress', 'recent-miss', 'unseen']) await expect(page.locator(tid(`legend-${st}`))).toBeVisible();
    for (const label of await page.locator(`${tid('heat-grid')} .pm-cell`).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))) {
      expect(label).toMatch(/[֐-׿]/);
      expect(label).not.toMatch(/[A-Za-z]/);
    }

    // the "practise these" list: each fact once, written left to right
    await expect(page.locator(tid('practice-f-4x6'))).toBeVisible();
    await expect(page.locator(tid('practice-f-5x5'))).toBeVisible();
    await expect(page.locator(tid('practice-f-10x7'))).toBeVisible();
    await expect(page.locator(tid('practice-f-3x7'))).toHaveCount(0);
    expect(await page.locator(`${tid('practice-f-4x6')} .pm-ltr`).evaluate((e) => getComputedStyle(e).direction)).toBe('ltr');
    await expect(page.locator(`${tid('practice-f-4x6')} .pm-ltr`)).toHaveText('4×6');
  });

  test('the grid reads left to right like a notebook: column heads 2..9 ascend in x, rows ascend in y', async ({ game, page }) => {
    await game.open();
    await openParentMath(game);
    expect(await page.locator(tid('heat-grid')).evaluate((e) => getComputedStyle(e).direction)).toBe('ltr');
    const xs = await page.evaluate(() => ['heat-2-2', 'heat-2-3', 'heat-2-4', 'heat-2-9'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().left));
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    const ys = await page.evaluate(() => ['heat-2-2', 'heat-3-2', 'heat-9-2'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  test('a brand-new child: everything unseen, nothing to practise, only the first fact group is open', async ({ game, page }) => {
    await game.open();
    await openParentMath(game);
    await expect(page.locator(`${tid('heat-grid')} [data-state="unseen"]`)).toHaveCount(64);
    await expect(page.locator(tid('heat-practice-empty'))).toBeVisible();
    await expect(page.locator(tid('group-A'))).toBeVisible();
    await expect(page.locator(tid('group-B'))).toHaveCount(0);
    await expect(page.locator(tid('group-C'))).toHaveCount(0);
  });

  test('a new fact group appears when its biome is unlocked', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.setState((st) => { st.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] }; });
    await game.switchIsland('word');
    await openParentMath(game);
    await expect(page.locator(tid('group-A'))).toBeVisible();
    await expect(page.locator(tid('group-B')), 'the 3 and 4 tables open with the canyon').toBeVisible();
    await expect(page.locator(tid('group-C'))).toHaveCount(0);
  });
});

test.describe('parent-math: the two islands', () => {
  test('before the first visit the math island is "not visited yet" and shows no progress lines', async ({ game, page }) => {
    await game.open();
    await openParentMath(game);
    await expect(page.locator(tid('island-word'))).toHaveAttribute('data-visited', 'true');
    await expect(page.locator(tid('island-word-here'))).toBeVisible();
    await expect(page.locator(tid('island-math'))).toHaveAttribute('data-visited', 'false');
    await expect(page.locator(tid('island-math-unvisited'))).toBeVisible();
    await expect(page.locator(tid('island-math-here'))).toHaveCount(0);
    await expect(page.locator(tid('island-math-bosses'))).toHaveCount(0);
    await expect(page.locator(tid('island-math-biome'))).toHaveCount(0);
    expect(await game.islandState('math'), 'viewing the page does not create the island').toBeNull();
  });

  test('figures come from the right island while it is parked, and swap when the child moves', async ({ game, page }) => {
    await game.open();
    // word island: the first boss is beaten, the child is in the forest
    await game.setState((st) => { st.biomes = { unlocked: ['meadow', 'forest'], current: 'forest', bossesBeaten: ['meadow'] }; });
    // math island: quarry beaten, in the canyon with two of its five levels learned
    await game.switchIsland('math');
    await game.setState((st) => { st.biomes = { unlocked: ['quarry', 'canyon'], current: 'canyon', bossesBeaten: ['quarry'] }; });
    const canyon = biomeLevelIds('canyon');
    await game.learnMath(canyon.slice(0, 2));

    // 1) the child is on the math island: the WORD island is parked
    await openParentMath(game);
    await expect(page.locator(tid('island-math-here'))).toBeVisible();
    await expect(page.locator(tid('island-word-here'))).toHaveCount(0);
    await expect(page.locator(tid('island-math-biome'))).toContainText(BIOME_NAMES.canyon);
    await expect(page.locator(tid('island-word-biome')), 'the parked word island still reports ITS biome').toContainText(BIOME_NAMES.forest);
    await expect(page.locator(tid('island-word-bosses'))).toHaveText(MATH_PARENT.islands.bosses(1, 6));
    await expect(page.locator(tid('island-math-bosses'))).toHaveText(MATH_PARENT.islands.bosses(1, MATH_BIOME_IDS.length));
    const mathMeter = page.locator(`${tid('island-math-boss')} [role="progressbar"]`);
    await expect(mathMeter).toHaveAttribute('aria-valuenow', '2');
    await expect(mathMeter).toHaveAttribute('aria-valuemax', String(canyon.length));

    // 2) the child is on the word island: the MATH island is parked and its figures must not change
    await game.go('parent-home');
    await game.go('world');
    await game.switchIsland('word');
    await openParentMath(game);
    await expect(page.locator(tid('island-word-here'))).toBeVisible();
    await expect(page.locator(tid('island-math-here'))).toHaveCount(0);
    await expect(page.locator(tid('island-math-biome')), 'the parked math island still reports ITS biome').toContainText(BIOME_NAMES.canyon);
    await expect(page.locator(tid('island-word-biome'))).toContainText(BIOME_NAMES.forest);
    const parkedMeter = page.locator(`${tid('island-math-boss')} [role="progressbar"]`);
    await expect(parkedMeter, 'the math boss meter is computed for the math island, not for the word one').toHaveAttribute('aria-valuemax', String(canyon.length));
    await expect(parkedMeter).toHaveAttribute('aria-valuenow', '2');
    await expect(page.locator(tid('island-word-boss'))).toBeVisible();
  });

  test('a beaten boss is said so instead of showing a meter', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.setState((st) => { st.biomes = { unlocked: ['quarry', 'canyon'], current: 'quarry', bossesBeaten: ['quarry'] }; });
    await game.switchIsland('word');
    await openParentMath(game);
    await expect(page.locator(tid('island-math-boss-beaten'))).toBeVisible();
    await expect(page.locator(tid('island-math-boss'))).toHaveCount(0);
  });
});

test.describe('parent-math: skills', () => {
  test('per skill the highest learned level, and per level the status', async ({ game, page }) => {
    await game.open();
    await seedMathProgress(game);
    await openParentMath(game);
    await expect(page.locator(tid('skill-add-title'))).toHaveText(MATH_COMMON.skillProgress('add', 'add.1'));
    await expect(page.locator(tid('skill-sub-title')), 'nothing learned yet').toHaveText(MATH_COMMON.skillProgress('sub', null));
    await expect(page.locator(tid('level-add.1'))).toHaveAttribute('data-status', 'learned');
    await expect(page.locator(tid('level-add.2'))).toHaveAttribute('data-status', 'learning');
    await expect(page.locator(tid('level-add.3'))).toHaveAttribute('data-status', 'unseen');
    // a started skill is open, an untouched one is folded
    expect(await page.locator(tid('skill-add')).evaluate((e) => (e as HTMLDetailsElement).open)).toBe(true);
    expect(await page.locator(tid('skill-cmp')).evaluate((e) => (e as HTMLDetailsElement).open)).toBe(false);
    // all five skills are listed
    for (const s of ['add', 'sub', 'mul', 'cmp', 'fadd']) await expect(page.locator(tid(`skill-${s}`))).toBeVisible();
    // a summary can be opened with a real tap
    await page.locator(tid('skill-cmp-summary')).tap();
    expect(await page.locator(tid('skill-cmp')).evaluate((e) => (e as HTMLDetailsElement).open)).toBe(true);
    await expect(page.locator(tid('level-cmp.1'))).toBeVisible();
  });
});

test.describe('parent-math: the page itself', () => {
  test('the card is on the parents home, and back returns there', async ({ game, page }) => {
    await game.open();
    await passGate(game);
    await expect(page.locator(tid('home-math'))).toBeVisible();
    await page.locator(tid('home-math')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-math');
    await page.locator(tid('math-back')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-home');
  });

  test('it only reads: opening it changes nothing in the save', async ({ game }) => {
    await game.open();
    await seedMathProgress(game);
    await parkMathWithMiss(game);
    const pick = (s: any) => JSON.stringify({ progress: s.progress, settings: s.settings, hearts: s.hearts, xp: s.xp, inventory: s.inventory, biomes: s.biomes, night: s.night, parked: s.parked, timers: s.timers });
    const before = pick(await game.state());
    await openParentMath(game);
    await game.page.waitForTimeout(500);
    expect(pick(await game.state())).toBe(before);
  });

  for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
    test(`fits ${vp.width}x${vp.height}: RTL page, no sideways scroll, Hebrew only, screenshot`, async ({ game, page }) => {
      await page.setViewportSize(vp);
      await game.open();
      await seedMathProgress(game);
      await parkMathWithMiss(game);
      await openParentMath(game);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction)).toBe('rtl');
      const o = await horizontalOverflow(page);
      expect(o.overflow, `sideways scroll ${o.culprits.join(' | ')}`).toBe(false);
      expect(o.culprits).toEqual([]);
      expect(await latinLeaks(page)).toEqual([]);
      // the heat grid keeps its cells readable: at least 30 px at 360 wide
      const w = await page.locator(tid('heat-3-7')).evaluate((e) => e.getBoundingClientRect().width);
      expect(w).toBeGreaterThanOrEqual(30);
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/parent-math@${vp.width}.png` });
      // the heat map and the islands are further down: shoot those parts too
      await page.locator(tid('math-heatmap')).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/parent-math-heatmap@${vp.width}.png` });
      await page.locator(tid('heat-practice')).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/parent-math-practice@${vp.width}.png` });
    });
  }
});

test.describe('parent settings: the timer switch', () => {
  test('it is on by default, switches off with a tap, and persists across a reload', async ({ game, page }) => {
    await game.open();
    expect((await game.state()).settings.timers).toBe(true);
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-settings');
    const sw = page.locator(tid('setting-timers'));
    await expect(sw).toHaveAttribute('role', 'switch');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    const label = await sw.getAttribute('aria-label');
    expect(label).toMatch(/[֐-׿]/);
    expect(label).not.toMatch(/[A-Za-z]/);
    const box = (await sw.boundingBox())!;
    expect(box.height, 'a tap target a parent can hit').toBeGreaterThanOrEqual(40);

    const stateBefore = await page.locator(tid('setting-timers-state')).innerText();
    await sw.tap();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(await page.locator(tid('setting-timers-state')).innerText(), 'the label changes with the switch').not.toBe(stateBefore);
    expect((await game.state()).settings.timers).toBe(false);

    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    expect((await game.state()).settings.timers, 'a reload keeps it off').toBe(false);
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    await expect(page.locator(tid('setting-timers'))).toHaveAttribute('aria-checked', 'false');

    await page.locator(tid('setting-timers')).tap();
    await expect(page.locator(tid('setting-timers'))).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    expect((await game.state()).settings.timers).toBe(true);
  });

  test('the switch is shared by both islands and survives an island switch', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    await page.locator(tid('setting-timers')).tap();
    expect((await game.state()).settings.timers).toBe(false);
    await game.go('world');
    await game.switchIsland('word');
    expect((await game.state()).settings.timers, 'a shared setting').toBe(false);
    await game.switchIsland('math');
    expect((await game.state()).settings.timers).toBe(false);
  });

  test('the settings page fits 360x640 with the switch visible and nothing sideways', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await game.open();
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    await expect(page.locator(tid('setting-timers'))).toBeVisible();
    const o = await horizontalOverflow(page);
    expect(o.overflow).toBe(false);
    expect(await latinLeaks(page)).toEqual([]);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${OUT}/parent-settings-timers@360.png` });
  });
});
