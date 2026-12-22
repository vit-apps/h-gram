/**
 * The builder's daily order (E1; gameplay §6.4): the math island's villager. Once per local day, after a math round
 * today, while no math night is active; two rounds of 4 (the fact in slot 3), untimed, hearts at stake; +1 emerald
 * and 2 of the biome's signature block, once per day.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { mathRef } from './math-helpers';
import { todayKey } from '../../src/core/state';

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

/** The cheap way to "a math round today": one level and one fact answered, the island counted a round. */
async function aRoundToday(game: Game): Promise<void> {
  await game.openMath(mathRef('m-add.1', { step: 'guided', seed: 31 }));
  expect(await game.answer(true)).toBe(true);
  await game.mathOutcome();
  await game.overlayGone();
  await game.openMath(mathRef('f-2x5', { step: 'fact-choose', seed: 32 }));
  expect(await game.answer(true)).toBe(true);
  await game.mathOutcome();
  await game.overlayGone();
  await game.setState((s) => { s.explore.miningRoundsDone = 1; });
}

/** One whole exercise of the order through the hook; returns its spec and the context. */
async function orderStep(game: Game, right = true): Promise<{ spec: any; context: string | null; fuse: unknown }> {
  const spec = await game.waitExercise();
  const context = await game.page.locator(tid('exercise')).getAttribute('data-context');
  const fuse = await game.fuse();
  expect(await game.answer(right)).toBe(true);
  await game.finishExercise(right);
  return { spec, context, fuse };
}

test.describe('when the builder has an order', () => {
  test('not before a math round: "first mine a round"; the builder is not on the island yet', async ({ game, page }) => {
    await onMath(game);
    await expect(page.locator(tid('quest-banner'))).toHaveCount(0);
    await game.go('math-order');
    await expect(page.locator(tid('order-none'))).toHaveAttribute('data-why', 'round');
    await expect(page.locator(tid('order-accept'))).toHaveCount(0);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-order-none.png' });
  });

  test('after a real mining round: the 📜 builder appears on the island (and its chip leads to the order)', async ({ game, page }) => {
    await onMath(game);
    // a whole real round, as a child plays it
    await page.locator(tid('btn-mining')).tap();
    for (let i = 0; i < 5; i++) {
      await page.waitForSelector(`${tid('exercise')}:not(.ex-out), ${tid('mining-summary')}`, { timeout: 20_000 });
      if (await page.locator(tid('mining-summary')).count()) break;
      await game.waitExercise();
      expect(await game.answer(true)).toBe(true);
      await game.finishExercise(true);
    }
    await expect(page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
    await page.locator(tid('mining-done')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const banner = page.locator(tid('quest-banner'));
    await expect(banner).toBeVisible();
    await banner.tap({ force: true });
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-order');
    await expect(page.locator(tid('order-ask'))).toBeVisible();
    await expect(page.locator(tid('order-accept'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-order-ask.png' });
  });

  test('a night waiting on the math island, or a child who must rest, comes first', async ({ game, page }) => {
    await onMath(game);
    await aRoundToday(game);
    await game.forceNight(['f-3x4']);
    await game.go('math-order');
    await expect(page.locator(tid('order-none'))).toHaveAttribute('data-why', 'night');
    await game.forceNight([]);
    await game.setState((s) => { s.hearts = 0; });
    await game.go('math-order');
    await expect(page.locator(tid('order-none'))).toHaveAttribute('data-why', 'hearts');
  });

  test('a night on the WORD island does not matter', async ({ game, page }) => {
    await onMath(game);
    await aRoundToday(game);
    await game.switchIsland('word');
    await game.setState((s) => { s.night = { active: true, mobs: ['w-door'], lastNightDay: '2026-01-01', pendingMisses: ['w-door'], fast: [] }; });
    await game.switchIsland('math');
    await game.go('math-order');
    await expect(page.locator(tid('order-accept'))).toBeVisible();
  });
});

test.describe('doing the order', () => {
  test('two rounds of 4 (fact in slot 3), untimed, hearts at stake; +1 emerald and 2 number stones; once per day', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    await aRoundToday(game);
    // three seen levels, so the order has three different level slots and the fact is the breather in the middle
    await game.learnMath(['m-add.2', 'm-add.3']);
    const before = await game.state();
    expect(before.orderDay).toBeNull();
    await game.go('math-order');
    await page.locator(tid('order-accept')).tap();

    const rounds: Awaited<ReturnType<typeof orderStep>>[][] = [[], []];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) rounds[r]!.push(await orderStep(game));
      if (r === 0) {
        await expect(page.locator(tid('order-part'))).toBeVisible();
        await page.locator(tid('order-continue')).tap();
      }
    }
    for (const round of rounds) {
      expect(round.map((s) => s.spec.game === 'fact'), 'the fact is the third of four').toEqual([false, false, true, false]);
      for (const s of round) {
        expect(s.context).toBe('quest');
        expect(s.fuse, 'the order is untimed').toBeNull();
      }
    }
    const facts = rounds.flat().filter((s) => s.spec.game === 'fact').map((s) => s.spec.itemId);
    expect(new Set(facts).size, 'facts are different across the order').toBe(facts.length);

    await expect(page.locator(tid('order-done'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-order-done.png' });
    await page.locator(tid('order-finish')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const st = await game.state();
    expect(st.orderDay).toBe(todayKey(Date.now()));
    expect(st.inventory.emerald ?? 0, '+1 emerald').toBe((before.inventory.emerald ?? 0) + 1);
    expect(st.inventory['number-stone'] ?? 0, '+2 of the quarry signature block, plus the drops of the answers').toBeGreaterThanOrEqual((before.inventory['number-stone'] ?? 0) + 2);
    expect(st.achievements['quest-done'], 'the first quest of any kind').toBeTruthy();
    expect((await game.islandState('word'))!.orderDay, 'the word island has no builder order').toBeNull();
    await expect(page.locator(tid('quest-banner')), 'the builder has nothing more today').toHaveCount(0);

    // a second order the same day: "come back tomorrow", no second emerald
    await game.go('math-order');
    await expect(page.locator(tid('order-none'))).toHaveAttribute('data-why', 'done');
    await expect(page.locator(tid('order-accept'))).toHaveCount(0);
    // not even after a reload
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    await game.go('math-order');
    await expect(page.locator(tid('order-none'))).toHaveAttribute('data-why', 'done');
    expect((await game.state()).inventory.emerald ?? 0).toBe((before.inventory.emerald ?? 0) + 1);
    expect(t.errors).toEqual([]);
  });

  test('the next local day the builder has a new order (and pays again)', async ({ game, page }) => {
    await onMath(game);
    await aRoundToday(game);
    await game.setState((s) => { s.orderDay = '2026-12-20'; });
    await game.go('math-order');
    await expect(page.locator(tid('order-accept'))).toBeVisible();
    const e0 = (await game.state()).inventory.emerald ?? 0;
    await page.locator(tid('order-accept')).tap();
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) await orderStep(game);
      if (r === 0) await page.locator(tid('order-continue')).tap();
    }
    await expect(page.locator(tid('order-done'))).toBeVisible();
    await page.locator(tid('order-finish')).tap();
    const st = await game.state();
    expect(st.inventory.emerald ?? 0).toBe(e0 + 1);
    expect(st.orderDay).toBe(todayKey(Date.now()));
  });

  test('hearts are at stake in the order: a miss costs one and is shown with the answer', async ({ game, page }) => {
    await onMath(game);
    await aRoundToday(game);
    await game.go('math-order');
    await page.locator(tid('order-accept')).tap();
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', /\d/);
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    expect((await game.state()).hearts).toBe(4);
  });

  test('the trade tab of the builder works like the word village (emeralds for blocks)', async ({ game, page }) => {
    await onMath(game);
    await game.go('math-order');
    await page.locator(tid('tab-trade')).tap();
    await expect(page.locator(tid('tab-trade'))).toBeVisible();
    await expect(page.locator('.quest-body')).not.toBeEmpty();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-order-trade.png' });
    await page.locator(tid('tab-order')).tap();
    await expect(page.locator(tid('order-none'))).toBeVisible();
  });
});
