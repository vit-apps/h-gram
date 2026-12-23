/**
 * The phase-2 biomes (E1-P2; plan §E): beating the valley opens towers, wells and temple; towers opens the farm; wells open
 * the falls; farm + temple open the village. A boss fight in each new biome (by the hook, one by real taps). The awakened
 * valley boss (✨ dot on the map, rematch, +2 emeralds). The setups are saved states (no `math.unlock` hook needed).
 */
import { test, expect, tid, onMath, setBiomes, learnFacts, SHOT } from './p2-setup';
import { biomeLevelIds, FACT_IDS } from './math-helpers';
import { BIOME_NAMES } from '../../src/i18n/he-game';
import { trackErrors, type Game } from './fixtures';
import type { MathBiomeId } from '../../src/core/types';

const GROUP_C = FACT_IDS.filter((id) => /^f-[6-9]x[6-9]$/.test(id));
const FIRST = ['quarry', 'canyon'];

/** Everything the biome's boss asks for. */
async function readyBoss(game: Game, biome: MathBiomeId): Promise<void> {
  await game.learnMath(biomeLevelIds(biome));
  if (biome === 'valley') await learnFacts(game, GROUP_C, 2);
  await game.setState((s) => { s.hearts = 5; s.explore.miningRoundsDone = Math.max(s.explore.miningRoundsDone, 2); });
}

/** Open the boss screen and fight with every exercise answered right (by the hook or by real taps) until the win dialog. */
async function fightToWin(game: Game, how: 'hook' | 'taps'): Promise<void> {
  const page = game.page;
  await game.go('math-boss');
  await expect(page.locator(tid('boss-fight'))).toBeEnabled();
  await page.locator(tid('boss-fight')).tap();
  for (let i = 0; i < 16; i++) {
    const next = page.locator(`${tid('boss-win')}, ${tid('fight-go')}, ${tid('exercise')}:not(.ex-out)`).first();
    await next.waitFor({ timeout: 20_000 });
    if (await page.locator(tid('boss-win')).count()) return;
    if (await page.locator(tid('fight-go')).count()) { await page.locator(tid('fight-go')).tap(); continue; }
    await game.waitExercise();
    if (how === 'taps') await game.tapSolution();
    else expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  }
  await expect(page.locator(tid('boss-win'))).toBeVisible({ timeout: 15_000 });
}

async function beatBy(game: Game, biome: MathBiomeId, how: 'hook' | 'taps' = 'hook'): Promise<void> {
  await readyBoss(game, biome);
  await fightToWin(game, how);
  await expect(game.page.locator(tid('boss-win'))).toBeVisible();
}

const unlocked = async (game: Game) => (await game.state()).biomes.unlocked as string[];
const beaten = async (game: Game) => (await game.state()).biomes.bossesBeaten as string[];

test.describe('the unlock graph', () => {
  test('beating the valley opens the towers, the wells and the temple together', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    await setBiomes(game, [...FIRST, 'valley'], FIRST, 'valley');
    await beatBy(game, 'valley');
    const text = (await page.locator(tid('boss-unlocked')).textContent()) ?? '';
    for (const b of ['towers', 'wells', 'temple'] as const) expect(text, `the win names ${b}`).toContain(BIOME_NAMES[b]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-boss-valley-win.png` });
    await page.locator(tid('boss-done')).tap();
    const u = await unlocked(game);
    for (const b of ['towers', 'wells', 'temple']) expect(u).toContain(b);
    expect(u, 'nothing past those three opens yet').not.toContain('farm');
    expect(u).not.toContain('falls');
    expect(u).not.toContain('village');
    expect(await beaten(game)).toContain('valley');
    expect(t.errors).toEqual([]);
  });

  test('beating the towers opens the farm; beating the wells opens the falls', async ({ game, page }) => {
    await onMath(game);
    const base = [...FIRST, 'valley', 'towers', 'wells', 'temple'];
    await setBiomes(game, base, [...FIRST, 'valley'], 'towers');
    await beatBy(game, 'towers');
    await page.locator(tid('boss-done')).tap();
    expect(await unlocked(game)).toContain('farm');
    expect(await unlocked(game)).not.toContain('falls');
    await game.setState((s) => { s.biomes.current = 'wells'; });
    await beatBy(game, 'wells');
    await page.locator(tid('boss-done')).tap();
    expect(await unlocked(game)).toContain('falls');
    expect(await unlocked(game), 'the village needs the farm AND the temple').not.toContain('village');
  });

  test('the village needs the farm and the temple: one of them is not enough, both open it', async ({ game, page }) => {
    await onMath(game);
    const base = [...FIRST, 'valley', 'towers', 'wells', 'temple', 'farm'];
    await setBiomes(game, base, [...FIRST, 'valley', 'towers'], 'farm');
    await beatBy(game, 'farm', 'taps');
    await page.locator(tid('boss-done')).tap();
    expect(await beaten(game)).toContain('farm');
    expect(await unlocked(game), 'the farm alone does not open the village').not.toContain('village');
    await game.setState((s) => { s.biomes.current = 'temple'; });
    await beatBy(game, 'temple');
    await page.locator(tid('boss-done')).tap();
    expect(await unlocked(game)).toContain('village');
  });
});

test.describe('a boss fight in each new biome', () => {
  for (const biome of ['falls', 'farm', 'temple', 'village'] as const) {
    test(`${biome}: ready with its levels, the fight is won by the hook, the win names the skin and pays once`, async ({ game, page }) => {
      await onMath(game);
      const open = [...FIRST, 'valley', 'towers', 'wells', 'temple', 'farm', 'falls', 'village'];
      // every boss the new one follows is beaten; the one under test is not
      const prior = ['quarry', 'canyon', 'valley', 'towers', 'wells', 'temple', 'farm'].filter((b) => b !== biome);
      await setBiomes(game, open, prior, biome);
      await game.go('math-boss');
      await expect(page.locator(tid('boss-fight')), 'asleep before its levels are learned').toBeDisabled();
      await page.screenshot({ path: `${SHOT}/e1p2-boss-${biome}-asleep.png` });
      await readyBoss(game, biome);
      const before = await game.state();
      await fightToWin(game, 'hook');
      await expect(page.locator(tid('boss-reward'))).toBeVisible();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOT}/e1p2-boss-${biome}-win.png` });
      await page.locator(tid('boss-done')).tap();
      const st = await game.state();
      expect(st.biomes.bossesBeaten).toContain(biome);
      expect((st.inventory.emerald ?? 0) - (before.inventory.emerald ?? 0), 'the first win pays emeralds').toBeGreaterThanOrEqual(2);
      expect(st.skins.length).toBeGreaterThan(before.skins.length);
    });
  }
});

test.describe('the awakened valley boss', () => {
  test('a beaten valley that grew new levels carries a ✨ dot on the map; the rematch pays 2 emeralds and no second skin', async ({ game, page }) => {
    await onMath(game);
    await setBiomes(game, [...FIRST, 'valley', 'towers', 'wells', 'temple'], [...FIRST, 'valley'], 'valley');
    await game.setState((s) => { s.mathGates.awakened = ['valley']; s.mathGates.rematchWon = []; s.explore.miningRoundsDone = 3; });
    await game.go('map');
    const dot = page.locator(tid('awake-valley'));
    await expect(dot, 'the ✨ dot on the valley').toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOT}/e1p2-map-awake-dot.png` });
    // the rematch: the new levels of the valley, learned, then the fight
    const { newLevels } = await import('../../src/core/math-gates');
    const { MATH } = await import('./math-helpers');
    await game.learnMath(newLevels(MATH.catalog(), 'valley').map((l) => `m-${l}`));
    await game.learnMath(biomeLevelIds('valley'));
    await learnFacts(game, GROUP_C, 2);
    await game.setState((s) => { s.hearts = 5; });
    const before = await game.state();
    await game.go('math-boss', { rematch: 'valley' });
    await expect(page.locator(tid('boss-fight'))).toBeEnabled();
    await page.locator(tid('boss-fight')).tap();
    for (let i = 0; i < 16; i++) {
      await page.locator(`${tid('rematch-win')}, ${tid('fight-go')}, ${tid('exercise')}:not(.ex-out)`).first().waitFor({ timeout: 20_000 });
      if (await page.locator(tid('rematch-win')).count()) break;
      if (await page.locator(tid('fight-go')).count()) { await page.locator(tid('fight-go')).tap(); continue; }
      await game.waitExercise();
      await game.answer(true);
      await game.finishExercise(true);
    }
    await expect(page.locator(tid('rematch-win'))).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(tid('rematch-win-reward'))).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-rematch-win.png` });
    await page.locator(tid('boss-done')).tap();
    const st = await game.state();
    expect((st.inventory.emerald ?? 0) - (before.inventory.emerald ?? 0), '+2 emeralds').toBe(2);
    expect(st.skins.length, 'no second skin').toBe(before.skins.length);
    expect(st.mathGates.rematchWon).toContain('valley');
    expect(st.mathGates.awakened).not.toContain('valley');
  });

  test('a phase-1 save whose valley is beaten wakes the boss up by itself (the v2 fixture)', async ({ game, page }) => {
    await game.openWithV2Fixture();
    await game.switchIsland('math');
    await page.waitForTimeout(500);
    const st = await game.state();
    expect(st.biomes.bossesBeaten).toContain('valley');
    expect(st.mathGates.awakened, 'the valley grew new levels while the child was away').toContain('valley');
  });
});
