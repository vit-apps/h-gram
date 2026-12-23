import { test, expect, tid, ALL_SCREENS, latinLeaks } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';

test('no-latin: no Latin letters on any screen (text, aria-label, title, alt, placeholder)', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open();
  await seedRichState(game);
  const problems: string[] = [];
  for (const id of ALL_SCREENS) {
    await visitScreen(game, id);
    const leaks = await latinLeaks(page);
    leaks.forEach((l) => problems.push(`${id}: ${l}`));
  }
  expect(problems).toEqual([]);
});

test('no-latin: exercise overlays of every type are Hebrew only', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open();
  await seedRichState(game);
  const problems: string[] = [];
  for (const type of EXERCISE_TYPES) {
    await showExercise(game, type);
    await page.waitForTimeout(300);
    (await latinLeaks(page)).forEach((l) => problems.push(`${type}: ${l}`));
    await game.answer(false);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    (await latinLeaks(page)).forEach((l) => problems.push(`${type}/feedback: ${l}`));
    await page.locator(tid('exercise-continue')).click();
    await game.dismissAppleIfAny();
  }
  expect(problems).toEqual([]);
});

test('no-latin: page title, manifest and the lang/dir attributes', async ({ game, page, request }) => {
  await game.open({ onboarded: false });
  expect(await page.title()).not.toMatch(/[A-Za-z]/);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('he');
  expect(await page.evaluate(() => document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '')).not.toMatch(/[A-Za-z]/);
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  for (const k of ['name', 'short_name', 'description']) expect(String(m[k] ?? ''), `manifest.${k}`).not.toMatch(/[A-Za-z]/);
  expect(m.dir).toBe('rtl');
  expect(m.lang).toMatch(/^he/);
});

/** ADR-0043 states: tutorial chip, action ring (with hint), glowing-rock goal chip, ore round and its summary. */
test('no-latin: tutorial, ring, glowing rock, ore round and summary are Hebrew only', async ({ game, page }) => {
  test.setTimeout(120_000);
  const { openFlat, tapCell, CENTER } = await import('./world-helpers');
  await openFlat(game, { tutorialDone: false, half: 6 });
  const problems: string[] = [];
  const check = async (what: string) => (await latinLeaks(page)).forEach((l) => problems.push(`${what}: ${l}`));
  await check('tutorial');
  await tapCell(page, CENTER + 1, 1, CENTER);
  await expect(page.locator(tid('action-ring'))).toBeVisible();
  await check('ring');
  await page.locator(tid('ring-close')).click();
  const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('gold-ore'));
  await page.waitForTimeout(300);
  await check('goal chip for the rock');
  await tapCell(page, ore.x, ore.y, ore.z);
  await expect(page.locator(tid('action-ring'))).toBeVisible({ timeout: 10_000 });
  await check('ore ring');
  await page.locator(tid('ring-break')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
  await game.waitExercise();
  await check('ore round exercise');
  await game.answer(true);
  await game.overlayGone();
  await game.answerAndClose(true);
  await game.answerAndClose(true);
  await expect(page.locator(tid('mining-summary'))).toBeVisible();
  await check('ore summary');
  expect(problems).toEqual([]);
});

// ───────────── the math island (plan E2): every new screen and every game state ─────────────

import { everyStepCases, stressCases, MATH_GAME_SCREENS, MATH_PARENT_SCREEN } from './math-e2-helpers';
import { MATH, mathRef, biomeLevelIds } from './math-helpers';
import { passGate } from './helpers';

/** Every new block (8), so the inventory, hotbar and recipes list them all. */
const MATH_BLOCKS = ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass'];
const MATH_SKINS = ['digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper'];

async function leaksOf(page: import('@playwright/test').Page, what: string, into: string[]): Promise<void> {
  (await latinLeaks(page)).forEach((l) => into.push(`${what}: ${l}`));
}

async function visit(game: import('./fixtures').Game, id: string, params?: Record<string, string>): Promise<void> {
  await game.page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
  await game.go(id, params);
  await game.page.waitForTimeout(450);
}

test('no-latin: every math screen and the island chrome are Hebrew only (both islands)', async ({ game, page }) => {
  test.setTimeout(180_000);
  await game.open();
  await seedRichState(game);
  const problems: string[] = [];
  // the map with both tabs, the "new!" dot before the first visit, and the switch button
  await visit(game, 'map');
  await leaksOf(page, 'map (math never visited)', problems);
  await page.locator(tid('island-tab-math')).tap();
  await expect(page.locator(tid('switch-island'))).toBeVisible();
  await leaksOf(page, 'map, math tab selected', problems);

  // the portal swirl and the first-arrival welcome (chest toast, keypad hint) through the real button
  await page.locator(tid('switch-island')).tap();
  await page.waitForTimeout(250);
  await leaksOf(page, 'portal swirl', problems);
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
  await page.waitForFunction(() => (window as any).__hgram.world().island === 'math', null, { timeout: 15_000 });
  await page.waitForTimeout(800);
  await leaksOf(page, 'math world, welcome', problems);
  await expect(page.locator(tid('island-chip'))).toBeVisible();

  await game.setState((st) => {
    st.hearts = 5; st.xp = 150;
    for (const b of ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass']) st.inventory[b] = 4;
    st.inventory.emerald = 3;
    st.skins = [...new Set([...st.skins, 'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper'])];
    st.achievements['math-all-biomes'] = Date.now();
  });
  await game.learnMath(biomeLevelIds('quarry'));
  const plain = ['world', 'map', 'inventory', 'crafting', 'achievements', 'skins', 'share', 'math-boss', 'math-order', 'recovery'];
  for (const id of plain) {
    await visit(game, id);
    await leaksOf(page, `${id} (math island)`, problems);
  }
  // a glowing rock on the island (the ride itself is a separate test: it starts at once)
  const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
  expect(ore, 'a rock can be placed on the math island').not.toBeNull();
  await game.go('world');
  await page.waitForTimeout(500);
  await leaksOf(page, 'math world with a glowing rock', problems);

  // a math night: badges, the fast fuse icon, names with the fast prefix, the banner
  await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['f-2x5']);
  await game.setState((st) => { for (const id of ['m-add.1', 'f-2x5', 'm-sub.1']) st.progress[id] = { level: 1, box: 1, due: Date.now() + 9e9, streak: 0, seen: 3, correct: 2, wrong: 1, lastSeen: Date.now() }; });
  await visit(game, 'world');
  await leaksOf(page, 'math world at night', problems);
  await visit(game, 'night');
  await expect(page.locator(tid('mob-card'))).toHaveCount(3);
  await leaksOf(page, 'math night list', problems);

  // the parents' math screens, from the parents' area
  await passGate(game);
  await leaksOf(page, 'parent-home (math card)', problems);
  await page.locator(tid('home-math')).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', MATH_PARENT_SCREEN);
  await page.waitForTimeout(450);
  await leaksOf(page, 'parent-math', problems);
  for (const sel of ['skill-cmp-summary', 'skill-fadd-summary', 'skill-mul-summary']) await page.locator(tid(sel)).tap();
  await leaksOf(page, 'parent-math, all skills open', problems);
  await visit(game, 'parent-settings');
  await leaksOf(page, 'parent-settings (timer switch)', problems);
  await visit(game, 'parent-guide');
  await leaksOf(page, 'parent-guide (math section)', problems);

  // back on the word island the new chrome is still Hebrew
  await game.switchIsland('word');
  await page.waitForTimeout(500);
  await leaksOf(page, 'word world after switching back', problems);
  await visit(game, 'map');
  await leaksOf(page, 'map from the word island', problems);
  expect(problems).toEqual([]);
  void MATH_BLOCKS; void MATH_SKINS; void MATH_GAME_SCREENS;
});

test('no-latin: every game at every step is Hebrew only (question, a wrong tap, the miss, the fuse)', async ({ game, page }) => {
  test.setTimeout(420_000);
  await game.open({ fakeclock: true });
  await game.switchIsland('math');
  const problems: string[] = [];
  const cases = [...everyStepCases(), ...stressCases()];
  expect(cases.length).toBeGreaterThan(40);
  for (const c of cases) {
    await game.setState((st) => { st.hearts = 5; });
    const timed = c.name.length % 2 === 0; // half of them on a fuse (boss), half untimed (mining)
    await game.openMath(c.ref, timed ? { context: 'boss', timed: true } : {});
    await page.waitForTimeout(300);
    await leaksOf(page, `${c.name} [${timed ? 'timed' : 'untimed'}]`, problems);
    // a help (🔦) where the game has one
    const help = page.locator(`${tid('exercise')}:not(.ex-out) [data-testid^="col-help"],${tid('exercise')}:not(.ex-out) ${tid('tower-help')},${tid('exercise')}:not(.ex-out) ${tid('well-help')}`).first();
    if (await help.count() && await help.isVisible()) {
      await help.tap();
      await page.waitForTimeout(250);
      await leaksOf(page, `${c.name} [help open]`, problems);
    }
    // one wrong tap (the shake) and then the miss
    await game.tapWrong();
    await page.waitForTimeout(250);
    await leaksOf(page, `${c.name} [wrong tap]`, problems);
    await game.answer(false);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`)).toBeVisible();
    await page.waitForTimeout(250);
    await leaksOf(page, `${c.name} [miss]`, problems);
    await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
    await game.overlayGone();
    await game.dismissAppleIfAny();
  }
  expect(problems).toEqual([]);
});

test('no-latin: the timeout, the spark, the nudge and the warm-up states are Hebrew only', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open({ fakeclock: true });
  await game.switchIsland('math');
  const problems: string[] = [];
  // a timeout in a boss exercise
  await game.openMath(mathRef('m-add.2', { step: 'plain', seed: 3 }), { context: 'boss', timed: true });
  await game.waitFuse();
  await leaksOf(page, 'fuse burning', problems);
  await game.advanceClock(40_000, { step: 10_000 });
  await leaksOf(page, 'fuse low', problems);
  await game.expireFuse();
  await expect(page.locator(tid('timeout-note'))).toBeVisible();
  await leaksOf(page, 'timeout feedback', problems);
  await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
  await game.overlayGone();
  await game.dismissAppleIfAny();

  // the hearts-free warm-up chip
  await game.openMath(mathRef('f-2x5', { step: 'fact-type', seed: 3 }), { context: 'warmup', timed: true });
  await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
  await leaksOf(page, 'warm-up fact', problems);
  await game.answer(true);
  await game.overlayGone();

  // the nudge: the right value, written as an improper fraction where a mixed number is asked
  const mixed = MATH.catalog().items.filter((i) => i.kind === 'math-level' && i.skill === 'fadd').map((i) => i.id);
  let spec: any = null;
  let ref: any = null;
  for (const id of mixed) {
    for (let seed = 1; seed <= 80 && !spec; seed++) {
      const r = mathRef(id as any, { step: 'plain', seed });
      const sp: any = MATH.generate(r);
      if (sp.form === 'mixed' && sp.sum.n > sp.sum.d && String(sp.sum.n).length <= 2) { spec = sp; ref = r; }
    }
  }
  expect(spec, 'a mixed-number well exists').not.toBeNull();
  const heartsBefore = (await game.state()).hearts;
  await game.openMath(ref);
  const fieldTaps = ['0', ...String(spec.sum.n), ...String(spec.sum.d)];
  for (const d of fieldTaps) await page.locator(tid(`mkey-${d}`)).tap();
  await page.locator(`${tid('mkey-ok')}:not([disabled])`).tap();
  await expect(page.locator(tid('math-nudge')), 'an improper fraction where a mixed number is asked is a nudge').toBeVisible();
  await leaksOf(page, 'nudge', problems);
  expect(await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`).count(), 'a nudge does not end the exercise').toBe(0);
  expect((await game.state()).hearts, 'a nudge costs nothing').toBe(heartsBefore);
  await game.answer(true);
  await game.overlayGone();
  expect(problems).toEqual([]);
});

test('no-latin: the boss screens and dialogs of the math island (ready, warm-up, sparks, win, lose)', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open({ fakeclock: true });
  await game.switchIsland('math');
  await game.learnMath(biomeLevelIds('quarry'));
  await game.setState((st) => { st.hearts = 5; });
  const problems: string[] = [];
  await visit(game, 'math-boss');
  await leaksOf(page, 'math-boss ready', problems);
  await page.locator(tid('boss-fight')).tap();
  await game.waitExercise();
  await leaksOf(page, 'boss warm-up 1', problems);
  await game.answer(true);
  await game.overlayGone();
  await game.waitExercise();
  await game.answer(false);
  await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
  await game.overlayGone();
  await expect(page.locator(tid('warmup-done'))).toBeVisible();
  await leaksOf(page, 'warm-up summary with sparks', problems);
  await page.locator(tid('fight-go')).tap();
  // win: four right of six
  for (let i = 0; i < 4; i++) {
    await game.waitExercise();
    if (i === 0) await leaksOf(page, 'boss fight exercise', problems);
    await game.answer(true);
    await game.overlayGone();
  }
  await expect(page.locator(tid('boss-win'))).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(600);
  await leaksOf(page, 'boss win dialog (unlocked biome, skin)', problems);
  await page.locator(tid('boss-done')).tap();
  expect(problems).toEqual([]);
});

test('no-latin: a math mining round, its summary, the minecart ride and its loot are Hebrew only', async ({ game, page }) => {
  test.setTimeout(150_000);
  await game.open();
  await game.switchIsland('math');
  await game.setState((st) => { st.hearts = 5; });
  const problems: string[] = [];
  await page.locator(tid('btn-mining')).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
  for (let i = 0; i < 5; i++) {
    const spec = await game.waitExercise();
    await page.waitForTimeout(250);
    await leaksOf(page, `round exercise ${i + 1} (${spec.game})`, problems);
    await game.answer(true);
    await game.overlayGone();
    await page.waitForTimeout(150);
    if (i < 4) await leaksOf(page, `round tracker after ${i + 1}`, problems);
  }
  await expect(page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await leaksOf(page, 'math round summary (perfect)', problems);
  await page.locator(tid('mining-done')).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

  // the ride on a glowing rock
  const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
  await game.go('math-ride', { ore: String(ore.id) });
  for (let i = 0; i < 6; i++) {
    await game.waitExercise();
    await page.waitForTimeout(250);
    if (i % 2 === 0) await leaksOf(page, `ride fact ${i + 1}`, problems);
    await game.answer(i !== 3);
    if (i === 3) await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
    await game.overlayGone();
    await game.dismissAppleIfAny();
  }
  await expect(page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await leaksOf(page, 'ride summary and loot', problems);
  expect(problems).toEqual([]);
});

// ───────────── phase 2 (E2-P2): every new screen and game form is Hebrew only ─────────────

import { P2_SCREENS, P2_GAME_LEVELS, P2_EXTENDED_LEVELS } from './p2-helpers';
import type { MathItemId as P2ItemId } from '../../src/core/types';

test('no-latin (phase 2): the citadel hub, every station at every tier, the table and jump screens are Hebrew only', async ({ game, page }) => {
  test.setTimeout(240_000);
  await game.open();
  await seedRichState(game);
  await game.setState((st) => {
    st.hearts = 5;
    st.citadel.keys = 3;
    st.citadel.opened = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
    st.citadel.stars = { bridge: [3, 2, 1], duel: [3, 3, 0], arena: [1, 0, 0] };
    st.citadel.arenaBest = 420;
    st.citadel.seals = { a: ['bridge', 'duel', 'forge'] };
  });
  const problems: string[] = [];
  await visit(game, P2_SCREENS.citadel);
  await leaksOf(page, 'citadel hub', problems);
  for (const s of ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']) {
    for (const tier of ['stone', 'iron', 'diamond']) {
      await game.setState((st) => { st.hearts = 5; st.citadel.keys = 3; });
      await visit(game, P2_SCREENS.station, { station: s, tier });
      await leaksOf(page, `citadel-station ${s}/${tier}`, problems);
    }
  }
  await visit(game, 'citadel-station', { station: 'nope', tier: 'stone' });
  await leaksOf(page, 'citadel-station (unknown)', problems);
  await game.switchIsland('math');
  await game.setState((st) => {
    st.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells', 'farm', 'temple', 'falls'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley', 'towers', 'wells'] };
  });
  await visit(game, P2_SCREENS.table);
  await leaksOf(page, 'math-table (fresh)', problems);
  await visit(game, P2_SCREENS.jump, { biome: 'towers' });
  await leaksOf(page, 'math-jump', problems);
  expect(problems).toEqual([]);
});

test('no-latin (phase 2): every new math level at every step (question, wrong tap, miss) is Hebrew only', async ({ game, page }) => {
  test.setTimeout(480_000);
  await game.open({ fakeclock: true });
  await game.switchIsland('math');
  const problems: string[] = [];
  const ids = [...new Set([...Object.values(P2_GAME_LEVELS).flat(), ...Object.values(P2_EXTENDED_LEVELS).flat()])] as unknown as P2ItemId[];
  expect(ids.length, 'the phase-2 levels are listed').toBeGreaterThan(20);
  for (const id of ids) {
    for (const step of ['guided', 'solo'] as const) {
      let ref;
      try { ref = mathRef(id, { step, seed: 5 }); MATH.generate(ref); } catch (e) { problems.push(`${id}/${step}: generator throws (${String(e).slice(0, 80)})`); continue; }
      await game.setState((st) => { st.hearts = 5; });
      await game.openMath(ref);
      await page.waitForTimeout(250);
      await leaksOf(page, `${id}/${step} question`, problems);
      if (await game.tapWrong()) { await page.waitForTimeout(250); await leaksOf(page, `${id}/${step} wrong tap`, problems); }
      if (!(await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`).count())) await game.answer(false);
      await expect(page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`)).toBeVisible();
      await page.waitForTimeout(250);
      await leaksOf(page, `${id}/${step} miss`, problems);
      await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
      await game.overlayGone();
      await game.dismissAppleIfAny();
    }
  }
  expect(problems).toEqual([]);
});

test('no-latin (phase 2): the manifest and page title stay Hebrew (the new names included)', async ({ game, page, request }) => {
  await game.open({ onboarded: false });
  expect(await page.title()).not.toMatch(/[A-Za-z]/);
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(JSON.stringify(m.shortcuts ?? []), 'manifest shortcuts').not.toMatch(/[A-Za-z]{2,}/);
});
