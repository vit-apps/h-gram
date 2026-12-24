/**
 * Math mining rounds (E1; gameplay §2, §3): 5 exercises per round (4 level slots + a fact; the valley 3 + 2), the
 * fact in the middle once the island has more than one level, drops from the math biome's table, XP, the perfect
 * round, the first glowing rock, `miningRoundsDone` per island, the golden apple (recovery one level easier),
 * and the heart points rule (a fact is 1 point, any other right answer 2; a heart per 10 points).
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { biomeLevelIds, mathRef } from './math-helpers';
import type { Page } from '@playwright/test';

const QUARRY_DROPS = new Set(['number-stone', 'terracotta', 'wood', 'stone', 'coal', 'iron', 'gold', 'diamond', 'apple', 'golden-apple', 'emerald']);

async function onMath(game: Game, o: { viaUi?: boolean } = {}): Promise<void> {
  await game.open();
  await game.switchIsland('math', { viaUi: o.viaUi });
}

interface RoundOpts {
  /** per exercise: true = answer right, false = answer wrong; default all right */
  answers?: boolean[];
  /** use real taps for the first n exercises (default 0) */
  tapFirst?: number;
}

/** Play one math round from the world screen to the summary. Returns the specs in the order they came. */
async function playRound(game: Game, o: RoundOpts = {}): Promise<any[]> {
  const page = game.page;
  await page.locator(tid('btn-mining')).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
  const specs: any[] = [];
  for (let i = 0; i < 5; i++) {
    await page.waitForSelector(`${tid('exercise')}:not(.ex-out), ${tid('mining-summary')}`, { timeout: 20_000 });
    if (await page.locator(tid('mining-summary')).count()) break;
    const spec = await game.waitExercise();
    specs.push(spec);
    expect(await game.fuse(), 'mining is never timed').toBeNull();
    const right = o.answers?.[i] ?? true;
    if (i < (o.tapFirst ?? 0)) {
      if (right) await game.tapSolution(); else await game.tapUntilMiss();
    } else {
      expect(await game.answer(right)).toBe(true);
    }
    await game.finishExercise(right);
    if (!right) await game.dismissAppleIfAny();
  }
  await expect(page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
  return specs;
}

const invTotal = (st: any): number => Object.values(st.inventory as Record<string, number>).reduce((a, b) => a + b, 0);

test.describe('the first round on a new island (§7.6)', () => {
  test('arrival by the map: the finger points at the ones column; the round is 5 exercises of add.1 guided and facts', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game, { viaUi: true });
    await page.locator(tid('btn-mining')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
    const first = await game.waitExercise();
    expect(first.itemId).toBe('m-add.1');
    expect(first.step).toBe('guided');
    const hint = page.locator(tid('digit-hint'));
    await expect(hint, 'the pulsing finger on the ones column, once').toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-first-exercise.png' });
    await game.tapSolution({ upTo: 1 });
    await expect(hint, 'gone after the first digit').toHaveCount(0);
    await game.tapSolution();
    await game.finishExercise(true).catch(() => undefined);
    expect(t.errors).toEqual([]);
  });

  test('five exercises, only add.1 (≤ 3 copies, each its own seed) and unique facts; all right is a perfect round with drops', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const before = await game.state();
    const specs = await playRound(game, { tapFirst: 1 });
    expect(specs).toHaveLength(5);
    const levels = specs.filter((s) => s.game !== 'fact');
    const facts = specs.filter((s) => s.game === 'fact');
    expect(levels.length + facts.length).toBe(5);
    expect(facts.length).toBeGreaterThanOrEqual(1);
    for (const s of levels) expect(s.itemId).toBe('m-add.1');
    expect(levels.length, 'at most 3 copies of one level').toBeLessThanOrEqual(3);
    expect(new Set(levels.map((s) => s.seed)).size, 'each copy is a fresh exercise').toBe(levels.length);
    expect(new Set(facts.map((s) => s.itemId)).size, 'facts are unique in a round').toBe(facts.length);
    for (const f of facts) expect(f.step, 'a new fact starts as three choices').toBe('fact-choose');
    for (const f of facts) expect(f.itemId).toMatch(/^f-(2|5|10)x|^f-\d+x(2|5)$/); // group A first: the 2, 5 and 10 tables

    await expect(page.locator(tid('mining-score'))).toContainText('5');
    await expect(page.locator(tid('mining-summary'))).toContainText('מושלם');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-round-summary.png' });
    const after = await game.state();
    expect(after.stats.totalExercises).toBe(before.stats.totalExercises + 5);
    expect(after.stats.totalCorrect).toBe(before.stats.totalCorrect + 5);
    expect(after.xp).toBeGreaterThan(before.xp);
    expect(invTotal(after)).toBeGreaterThan(invTotal(before));
    expect(after.achievements['perfect-round'], 'a perfect round, on the math island too').toBeTruthy();
    // the drops are the math island's materials, not the word island's meadow blocks
    for (const [id, n] of Object.entries(after.inventory) as [string, number][]) {
      const gained = n - (before.inventory[id] ?? 0);
      if (gained > 0) expect(QUARRY_DROPS.has(id), `unexpected drop ${id}`).toBe(true);
    }
    expect(Object.keys(after.progress).every((id) => /^[mf]-/.test(id)), 'only math items on the math island').toBe(true);
    expect(after.progress['m-add.1']!.seen).toBe(levels.length);
    expect(t.errors).toEqual([]);
  });

  test('the round counts on the math island only, a glowing rock appears, and the boss starts to wake', async ({ game, page }) => {
    await onMath(game);
    await playRound(game);
    // the summary dialog first, then the island
    await expect(page.locator(tid('boss-meter'))).toBeVisible();
    await expect(page.locator(tid('boss-meter-label'))).toBeVisible();
    // a clean quick add.1 is fast-tracked to "learned": 3 of the 4 quarry levels are left
    await expect(page.locator(tid('boss-meter'))).toHaveAttribute('data-missing', '3');
    await page.locator(tid('mining-done')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const st = await game.state();
    expect(st.explore.miningRoundsDone).toBe(1);
    expect((await game.islandState('word'))!.explore.miningRoundsDone, 'the word island did not count it').toBe(0);
    expect(st.explore.ores.length, 'the first glowing rock is guaranteed after the first round').toBeGreaterThanOrEqual(1);
    await expect(page.locator(tid('goal-chip'))).toHaveAttribute('data-goal', 'ore');
  });
});

test.describe('later rounds (§2.1, §2.2)', () => {
  test('with a learned level behind it: one new level, the fact sits in the middle (slot 3), nothing is timed', async ({ game }) => {
    await onMath(game);
    await game.learnMath(['m-add.1']);
    const specs = await playRound(game);
    expect(specs[2].game, 'the fact is the breather in the middle').toBe('fact');
    for (const i of [0, 1, 3, 4]) expect(specs[i].game, `slot ${i + 1}`).toBe('column');
    const ids = specs.filter((s) => s.game !== 'fact').map((s) => s.itemId);
    expect(new Set(ids).size, 'at most one new level per round on top of the review').toBeLessThanOrEqual(2);
    expect(ids).toContain('m-add.2'); // the next level: its predecessor is learned
    expect(ids.every((id) => id === 'm-add.1' || id === 'm-add.2')).toBe(true);
    // easiest first
    const firstNew = ids.indexOf('m-add.2');
    expect(ids.slice(0, firstNew).every((id) => id === 'm-add.1')).toBe(true);
  });

  test('the valley is the facts biome: 3 level slots + 2 facts', async ({ game }) => {
    await onMath(game);
    await game.setState((s) => { s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'valley', bossesBeaten: ['quarry', 'canyon'] }; });
    await game.learnMath([...biomeLevelIds('quarry'), ...biomeLevelIds('canyon'), 'm-add.5']);
    const specs = await playRound(game);
    expect(specs.filter((s) => s.game === 'fact')).toHaveLength(2);
    expect(specs.filter((s) => s.game !== 'fact')).toHaveLength(3);
    for (const s of specs.filter((x) => x.game !== 'fact')) expect(s.itemId).toBe('m-add.6');
  });

  test('a night waiting on the math island: its creatures are left out of the round', async ({ game }) => {
    await onMath(game);
    await game.learnMath(['m-add.1']);
    await game.forceNight(['f-2x5', 'f-5x7']);
    // the night banner is up, but mining is still possible: the creatures' facts are not asked
    const specs = await playRound(game);
    for (const s of specs.filter((x) => x.game === 'fact')) expect(['f-2x5', 'f-5x7']).not.toContain(s.itemId);
  });
});

test.describe('misses and the golden apple', () => {
  test('a miss costs one heart and goes to the math night; at 3 hearts the apple is offered and the recovery is one level easier', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(['m-add.1', 'm-add.2']);
    await game.setState((s) => { s.hearts = 4; });
    await page.locator(tid('btn-mining')).tap();
    const spec = await game.waitExercise();
    const level = spec.game === 'fact' ? null : spec.itemId;
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', /\d/);
    expect((await game.state()).hearts).toBe(3);
    const xpBefore = (await game.state()).xp;
    await page.locator(tid('exercise-continue')).tap();
    await expect(page.locator(tid('apple-dialog'))).toBeVisible();
    await page.locator(tid('apple-accept')).tap();
    // the recovery exercise: easy, never timed, no hearts at stake, a heart comes back when it is right
    const rec = await game.waitExercise();
    await expect(page.locator(tid('exercise'))).toHaveAttribute('data-context', 'recovery');
    await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
    expect(await game.fuse()).toBeNull();
    if (rec.game === 'fact') expect(rec.step).toBe('fact-choose');
    else { expect(rec.step).toBe('guided'); expect(rec.variant).toBe('recovery'); }
    expect(rec.itemId).toBe(spec.itemId);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    const st = await game.state();
    expect(st.hearts, 'the apple gave the heart back').toBe(4);
    expect(st.xp, 'recovery gives no XP').toBe(xpBefore);
    expect(st.night.pendingMisses, 'the miss still comes back at night').toContain(spec.itemId);
    void level;
  });

  test('declining the apple keeps the heart lost; two misses in one round never offer it twice', async ({ game, page }) => {
    await onMath(game);
    await game.learnMath(['m-add.1', 'm-add.2']);
    await game.setState((s) => { s.hearts = 4; });
    await page.locator(tid('btn-mining')).tap();
    await game.waitExercise();
    await game.answer(false);
    await game.finishExercise(false);
    await expect(page.locator(tid('apple-dialog'))).toBeVisible();
    await page.locator(tid('apple-decline')).tap();
    await game.waitExercise();
    await game.answer(false);
    await game.finishExercise(false);
    await expect(page.locator(tid('apple-dialog')), 'once per round').toHaveCount(0, { timeout: 2500 });
    expect((await game.state()).hearts).toBe(2);
  });

  test('no hearts left: the mining button leads to the rest screen, not to a round', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => { s.hearts = 0; });
    await game.go('world');
    await page.locator(tid('btn-mining')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'recovery');
  });
});

test.describe('heart points: a fact is 1 point, any other right answer 2, a heart per 10 (§3.3)', () => {
  test('five quick facts do not refill a heart; three level answers on top do', async ({ game }) => {
    await onMath(game);
    await game.setState((s) => { s.hearts = 2; s.heartPoints = 0; });
    for (let i = 0; i < 5; i++) {
      await game.openMath(mathRef('f-2x5', { step: 'fact-choose', seed: 100 + i }));
      expect(await game.answer(true)).toBe(true);
      await game.mathOutcome();
      await game.overlayGone();
    }
    let st = await game.state();
    expect(st.heartPoints).toBe(5);
    expect(st.hearts, 'five facts = 5 points, not a heart').toBe(2);
    for (let i = 0; i < 3; i++) {
      await game.openMath(mathRef('m-add.1', { step: 'guided', seed: 200 + i }));
      expect(await game.answer(true)).toBe(true);
      await game.mathOutcome();
      await game.overlayGone();
      st = await game.state();
      if (i < 2) expect(st.hearts).toBe(2);
    }
    st = await game.state();
    expect(st.hearts, '11 points: one heart').toBe(3);
    expect(st.heartPoints).toBe(1);
  });
});

test.describe('layout of the round (360×640)', () => {
  test('the round screen with its pips fits and has no Latin letters', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await onMath(game);
    await page.locator(tid('btn-mining')).tap();
    await game.waitExercise();
    // the screen under an open exercise is hidden on purpose (styles.css, one layer at a time); the overlay's own
    // progress line shows the round
    await expect(page.locator(tid('round-pips'))).toBeAttached();
    await expect(page.locator(tid('exercise-progress'))).toBeVisible();
    const leaks = await latin(page);
    expect(leaks).toEqual([]);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  });
});

async function latin(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll('#ui *, #overlay *').forEach((el) => {
      for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
        const v = el.getAttribute(a);
        if (v && /[A-Za-z]/.test(v)) out.push(`${a}: ${v}`);
      }
      for (const n of Array.from(el.childNodes)) if (n.nodeType === 3 && /[A-Za-z]/.test(n.textContent ?? '')) out.push(`text: ${n.textContent}`);
    });
    return out;
  });
}
