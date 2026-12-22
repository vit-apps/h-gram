/**
 * Math boss (E1; gameplay §1.3, §1.4, §3.4, §4). Ready when every level of the biome is learned (and, in the valley,
 * 6 of 10 group-C facts); 2 timed warm-up facts (hearts not at stake, a spark each) and 6 timed exercises, 4 right wins.
 * A win opens the next biome (the valley boss opens BOTH towers and wells), pays the skin, 2 emeralds and an apple once.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { FACT_IDS, biomeLevelIds } from './math-helpers';
import { BIOME_NAMES } from '../../src/i18n/he-game';

const GROUP_C = FACT_IDS.filter((id) => /^f-[6-9]x[6-9]$/.test(id));

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

/** Everything the biome's boss asks for (and nothing else). */
const levelsOf = (...biomes: Parameters<typeof biomeLevelIds>[0][]): string[] => biomes.flatMap((b) => biomeLevelIds(b));

interface Step { spec: any; context: string | null; fuse: Awaited<ReturnType<Game['fuse']>> }

/** Wait for the next exercise of the fight, record what it looks like, answer it through the hook, and close it. */
async function step(game: Game, right: boolean): Promise<Step> {
  const spec = await game.waitExercise();
  const context = await game.page.locator(tid('exercise')).getAttribute('data-context');
  const fuse = await game.fuse();
  expect(await game.answer(right)).toBe(true);
  await game.finishExercise(right);
  return { spec, context, fuse };
}

/** Enter the boss screen and press "fight". */
async function startFight(game: Game): Promise<void> {
  await game.go('math-boss');
  await expect(game.page.locator(tid('boss-fight'))).toBeEnabled();
  await game.page.locator(tid('boss-fight')).tap();
}

test.describe('readiness (§1.3)', () => {
  test('quarry: not ready at the start; ready when its four levels are learned; the world shows the boss', async ({ game, page }) => {
    await onMath(game);
    await game.go('math-boss');
    await expect(page.locator(tid('boss-fight'))).toBeDisabled();
    await expect(page.locator(tid('req-words'))).toHaveAttribute('data-ok', 'false');
    await expect(page.locator(tid('req-mobs'))).toHaveAttribute('data-ok', 'true');
    await expect(page.locator(tid('req-hearts'))).toHaveAttribute('data-ok', 'true');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-asleep.png' });

    // three of four levels are not enough
    await game.learnMath(levelsOf('quarry').slice(0, 3));
    await game.go('math-boss');
    await expect(page.locator(tid('boss-fight'))).toBeDisabled();
    await game.learnMath(levelsOf('quarry'));
    await game.go('world');
    await expect(page.locator(tid('boss-banner'))).toBeVisible();
    // the banner pulses, so Playwright never sees it "stable": the same forced tap as the word boss spec
    await page.locator(tid('boss-banner')).tap({ force: true });
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-boss');
    await expect(page.locator(tid('req-words'))).toHaveAttribute('data-ok', 'true');
    await expect(page.locator(tid('boss-fight'))).toBeEnabled();
    await expect(page.locator(tid('boss-warmup-note'))).toBeVisible();
    await expect(page.locator(tid('boss-fuse-hint')), 'timers are on by default').toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-ready.png' });
  });

  test('a learned level needs two right answers behind it; a night waiting on this island or fewer than 3 hearts blocks it', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await game.setState((s) => { s.progress['m-add.4'].correct = 1; });
    await game.go('math-boss');
    await expect(page.locator(tid('req-words'))).toHaveAttribute('data-ok', 'false');
    await game.learnMath(levelsOf('quarry'));
    await game.setState((s) => { s.hearts = 2; });
    await game.go('math-boss');
    await expect(page.locator(tid('req-hearts'))).toHaveAttribute('data-ok', 'false');
    await expect(page.locator(tid('boss-fight'))).toBeDisabled();
    await game.setState((s) => { s.hearts = 5; });
    await game.forceNight(['f-2x5']);
    await game.go('math-boss');
    await expect(page.locator(tid('req-mobs'))).toHaveAttribute('data-ok', 'false');
    await expect(page.locator(tid('boss-fight'))).toBeDisabled();
  });

  test('a word-island night does not block the math boss', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await game.switchIsland('word');
    await game.setState((s) => { s.night = { active: true, mobs: ['w-door'], lastNightDay: '2026-01-01', pendingMisses: ['w-door'], fast: [] }; });
    await game.switchIsland('math');
    await game.go('math-boss');
    await expect(page.locator(tid('req-mobs'))).toHaveAttribute('data-ok', 'true');
    await expect(page.locator(tid('boss-fight'))).toBeEnabled();
  });

  test('the valley is the facts biome: it also needs 6 of the 10 group-C facts', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => { s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon'] }; });
    await game.learnMath(levelsOf('valley'));
    await game.learnMath(GROUP_C.slice(0, 5));
    await game.go('math-boss');
    await expect(page.locator(tid('boss-fight')), '5 of 6 facts').toBeDisabled();
    await game.learnMath(GROUP_C.slice(0, 6));
    await game.go('math-boss');
    await expect(page.locator(tid('boss-fight'))).toBeEnabled();
  });
});

test.describe('the fight of the quarry boss', () => {
  test('2 warm-up facts (hearts not at stake) then 6 timed exercises, easy → hard; the 4th right answer wins', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    const before = await game.state();
    await startFight(game);

    // warm-ups: two facts in the minecart, each with a fuse, no hearts at stake
    const warm: Step[] = [];
    for (let i = 0; i < 2; i++) {
      await page.waitForSelector(`${tid('exercise')}:not(.ex-out)`);
      await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
      warm.push(await step(game, true));
    }
    for (const w of warm) {
      expect(w.context).toBe('warmup');
      expect(w.spec.game).toBe('fact');
      expect(w.fuse, 'warm-ups are timed').not.toBeNull();
      expect(w.fuse!.key).toBe('fact');
      expect(w.fuse!.limitMs).toBeGreaterThanOrEqual(20_000);
    }
    await expect(page.locator(tid('warmup-done'))).toBeVisible();
    await expect(page.locator(tid('warmup-sparks'))).toHaveAttribute('data-sparks', '2');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-warmup-done.png' });
    await page.locator(tid('fight-go')).tap();

    // the fight: the plan of §1.4, never easier than plain, every exercise with a fuse
    const fight: Step[] = [];
    for (let i = 0; i < 4; i++) fight.push(await step(game, true));
    expect(fight.map((s) => s.context)).toEqual(['boss', 'boss', 'boss', 'boss']);
    expect(fight.map((s) => (s.spec.game === 'fact' ? 'fact' : s.spec.itemId))).toEqual(['m-add.1', 'm-add.2', 'fact', 'm-add.3']);
    for (const s of fight) {
      expect(s.fuse, 'every boss exercise is timed').not.toBeNull();
      expect(s.spec.step, 'never easier than plain').not.toBe('guided');
      expect(s.spec.step).not.toBe('fact-choose');
    }
    expect(fight[0]!.fuse!.key).toBe('vertical-add');
    expect(fight[0]!.fuse!.limitMs).toBeGreaterThanOrEqual(45_000);

    // 4 right of the first 4: the boss falls, the fight ends there
    await expect(page.locator(tid('boss-win'))).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(tid('boss-unlocked'))).toContainText(BIOME_NAMES.canyon);
    await expect(page.locator(tid('boss-reward'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-win.png' });
    await page.locator(tid('boss-done')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

    const st = await game.state();
    expect(st.biomes.bossesBeaten).toContain('quarry');
    expect(st.biomes.unlocked).toEqual(['quarry', 'canyon']);
    expect(st.biomes.current).toBe('canyon');
    expect(st.skins).toContain('digit-miner');
    expect(st.inventory.emerald ?? 0, '+2 emeralds').toBe((before.inventory.emerald ?? 0) + 2);
    expect(st.inventory.apple ?? 0, '+1 apple').toBe((before.inventory.apple ?? 0) + 1);
    expect(st.achievements['first-boss']).toBeTruthy();
    expect(st.hearts, 'warm-ups and wins cost no heart').toBe(5);
    expect((await game.world()).blocks, 'the next world appears on the island').toBeGreaterThan(0);
    // the word island's boss state is its own
    expect((await game.islandState('word'))!.biomes.bossesBeaten).toEqual([]);
    expect(t.errors).toEqual([]);
  });

  test('the map shows the canyon open and the next boss waiting', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await startFight(game);
    for (let i = 0; i < 2; i++) await step(game, true);
    await page.locator(tid('fight-go')).tap();
    for (let i = 0; i < 4; i++) await step(game, true);
    await page.locator(tid('boss-done')).tap();
    await game.go('map');
    await expect(page.locator(tid('biome-quarry'))).toContainText('🏆');
    await expect(page.locator(tid('biome-canyon'))).toHaveClass(/biome-open/);
    await expect(page.locator(tid('biome-canyon'))).toHaveClass(/biome-current/);
    await expect(page.locator(tid('biome-valley'))).toHaveClass(/biome-closed/);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-map-after-quarry.png' });
  });
});

test.describe('sparks, misses and losing (§1.4)', () => {
  test('two sparks absorb the heart loss of two fight mistakes; the third mistake costs a heart; 3 misses end the fight', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await startFight(game);
    for (let i = 0; i < 2; i++) await step(game, true);
    await expect(page.locator(tid('warmup-sparks'))).toHaveAttribute('data-sparks', '2');
    await page.locator(tid('fight-go')).tap();

    // miss 1 and 2: a spark takes the loss
    for (let i = 0; i < 2; i++) {
      await game.waitExercise();
      expect(await game.answer(false)).toBe(true);
      await expect(page.locator(tid('spark-note'))).toBeVisible();
      await expect(page.locator(tid('heart-lost-note'))).toHaveCount(0);
      await page.locator(tid('exercise-continue')).tap();
      await game.overlayGone();
      expect((await game.state()).hearts, `after miss ${i + 1}`).toBe(5);
    }
    // the mistakes still count: they are tonight's creatures
    expect((await game.state()).night.pendingMisses.length).toBe(2);
    // miss 3: no spark left, a heart is lost, and 3 misses mean 4 of 6 can no longer be reached
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await expect(page.locator(tid('boss-lose'))).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(tid('boss-retry'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-lose.png' });
    const st = await game.state();
    expect(st.hearts).toBe(4);
    expect(st.biomes.bossesBeaten).not.toContain('quarry');
    expect(st.skins).not.toContain('digit-miner');
  });

  test('a warm-up miss costs no heart (it comes back at night) and earns no spark', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await startFight(game);
    const first = await step(game, false);
    expect(first.context).toBe('warmup');
    expect((await game.state()).hearts, 'warm-ups never cost a heart').toBe(5);
    await step(game, true);
    await expect(page.locator(tid('warmup-sparks'))).toHaveAttribute('data-sparks', '1');
    expect((await game.state()).night.pendingMisses, 'the missed fact comes back at night').toContain(first.spec.itemId);
    // the fight: one spark protects one mistake only
    await page.locator(tid('fight-go')).tap();
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('spark-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.overlayGone();
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.overlayGone();
    expect((await game.state()).hearts).toBe(4);
  });

  test('losing keeps everything earned; with 3 hearts or more the boss can be tried again at once', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(levelsOf('quarry'));
    await game.setState((s) => { s.hearts = 5; });
    await startFight(game);
    // two wrong warm-ups: no sparks
    for (let i = 0; i < 2; i++) await step(game, false);
    await expect(page.locator(tid('warmup-sparks'))).toHaveAttribute('data-sparks', '0');
    await page.locator(tid('fight-go')).tap();
    // 3 misses lose the fight; hearts 5 → 2
    for (let i = 0; i < 3; i++) {
      await game.waitExercise();
      expect(await game.answer(false)).toBe(true);
      await page.locator(tid('exercise-continue')).tap();
      await game.overlayGone();
    }
    await expect(page.locator(tid('boss-lose'))).toBeVisible({ timeout: 10_000 });
    expect((await game.state()).hearts).toBe(2);
    await page.locator(tid('boss-retry')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-boss');
    // 2 hearts: not yet; the reason is shown
    await expect(page.locator(tid('boss-fight'))).toBeDisabled();
    await expect(page.locator(tid('req-hearts'))).toHaveAttribute('data-ok', 'false');
    // the three misses lowered those levels (a wrong answer costs mastery, as on the word island): the child has to
    // practise them again. Once they are learned again and the hearts are back at 3, the boss can be tried at once.
    await expect(page.locator(tid('req-words')), 'the missed levels are no longer learned').toHaveAttribute('data-ok', 'false');
    await game.setState((s) => { s.hearts = 3; s.night = { ...s.night, active: false, mobs: [], fast: [] }; });
    await game.learnMath(levelsOf('quarry'));
    await game.go('math-boss');
    await expect(page.locator(tid('req-hearts'))).toHaveAttribute('data-ok', 'true');
    await expect(page.locator(tid('boss-fight'))).toBeEnabled();
  });
});

test.describe('the fork: the valley boss opens both towers and wells (§1.1)', () => {
  test('winning the valley boss unlocks BOTH new worlds; the map shows the fork with both open', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => { s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon'] }; });
    await game.learnMath([...levelsOf('valley'), ...GROUP_C.slice(0, 6)]);
    await startFight(game);
    for (let i = 0; i < 2; i++) await step(game, true);
    await page.locator(tid('fight-go')).tap();
    const fight: Step[] = [];
    for (let i = 0; i < 4; i++) fight.push(await step(game, true));
    // the valley fight mixes facts of group C with the valley levels
    expect(fight.map((s) => (s.spec.game === 'fact' ? 'fact' : s.spec.itemId))).toEqual(['fact', 'm-sub.5', 'fact', 'm-add.6']);
    for (const s of fight) expect(s.fuse).not.toBeNull();
    await expect(page.locator(tid('boss-win'))).toBeVisible({ timeout: 15_000 });
    const unlocked = page.locator(tid('boss-unlocked'));
    await expect(unlocked).toContainText(BIOME_NAMES.towers);
    await expect(unlocked).toContainText(BIOME_NAMES.wells);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-boss-win-fork.png' });
    await page.locator(tid('boss-done')).tap();
    const st = await game.state();
    expect(st.biomes.unlocked).toEqual(expect.arrayContaining(['quarry', 'canyon', 'valley', 'towers', 'wells']));
    expect(st.biomes.current, 'the child is moved to the first new world').toBe('towers');
    expect(st.skins).toContain('rail-rider');
    expect(st.achievements['math-all-biomes'], 'not yet: the two forks are still to beat').toBeUndefined();

    await game.go('map');
    await expect(page.locator(tid('biome-fork'))).toBeVisible();
    await expect(page.locator(tid('biome-towers'))).toHaveClass(/biome-open/);
    await expect(page.locator(tid('biome-wells'))).toHaveClass(/biome-open/);
    await expect(page.locator(tid('biome-towers'))).toHaveClass(/biome-current/);
    // switching to the other fork is a tap
    await page.locator(tid('biome-wells')).tap();
    expect((await game.state()).biomes.current).toBe('wells');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-map-fork.png' });
  });

  test('beating both ends of the fork earns "math-all-biomes"', async ({ game, page }) => {
    await onMath(game);
    // towers beaten already; the child stands in the wells
    await game.setState((s) => {
      s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'wells', bossesBeaten: ['quarry', 'canyon', 'valley', 'towers'] };
    });
    expect((await game.state()).achievements['math-all-biomes']).toBeUndefined();
    await game.learnMath(levelsOf('wells'));
    await startFight(game);
    for (let i = 0; i < 2; i++) await step(game, true);
    await page.locator(tid('fight-go')).tap();
    const fight: Step[] = [];
    for (let i = 0; i < 4; i++) fight.push(await step(game, true));
    expect(fight.map((s) => s.spec.itemId)).toEqual(['m-cmp.2', 'm-cmp.3', 'm-fadd.1', 'm-cmp.4']);
    expect(fight.map((s) => s.fuse?.key)).toEqual(['frac-compare', 'frac-compare', 'frac-add', 'frac-compare']);
    await expect(page.locator(tid('boss-win'))).toBeVisible({ timeout: 15_000 });
    await page.locator(tid('boss-done')).tap();
    const st = await game.state();
    expect(st.biomes.bossesBeaten).toEqual(expect.arrayContaining(['towers', 'wells']));
    expect(st.achievements['math-all-biomes']).toBeTruthy();
    expect(st.skins).toContain('well-keeper');
  });
});
