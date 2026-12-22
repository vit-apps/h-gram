/**
 * Crafting on the math island (E1; gameplay §3.5, ADR-0050): the same recipes and costs, but the challenge is ONE
 * multiplication fact at its own level, untimed, instead of writing the recipe word. The cost is paid only on a right
 * answer. Recipe unlocks follow the WORD island's biomes wherever the child is.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { G } from '../../src/i18n/he-game';

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

const toast = (game: Game, text: string) => game.page.locator('.toast, [data-testid="toast"]').filter({ hasText: text }).first();

test.describe('one fact buys a recipe', () => {
  test('the craft button on the math island opens the same recipes; planks cost 1 wood (the welcome chest gave 2)', async ({ game, page }) => {
    await onMath(game);
    await page.locator(tid('btn-crafting')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'crafting');
    const planks = page.locator(tid('recipe-planks'));
    await expect(planks).toBeVisible();
    await expect(planks).toHaveAttribute('data-craftable', 'true');
    // the hint talks about a fact, not about a word
    await expect(page.locator('.lead')).not.toHaveText(G.crafting.hint);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-craft-list.png' });
  });

  test('right answer: the cost is paid, the planks arrive, and the child goes back to the island with the "place it" hint', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const before = await game.state();
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    const spec = await game.waitExercise();
    expect(spec.game, 'a multiplication fact').toBe('fact');
    expect(spec.itemId).toMatch(/^f-\d+x\d+$/);
    await expect(page.locator(tid('exercise'))).toHaveAttribute('data-context', 'crafting');
    expect(await game.fuse(), 'crafting is untimed').toBeNull();
    await game.tapSolution();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
    const st = await game.state();
    expect(st.inventory.wood).toBe((before.inventory.wood ?? 0) - 1);
    expect(st.inventory.planks ?? 0).toBe((before.inventory.planks ?? 0) + 4);
    expect(st.progress[spec.itemId]).toMatchObject({ seen: 1, correct: 1 });
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    await expect(page.locator(tid('place-hint'))).toBeVisible();
    expect(await game.island()).toBe('math');
    expect(t.errors).toEqual([]);
  });

  test('wrong answer: nothing is paid, nothing is made, the child can try again', async ({ game, page }) => {
    await onMath(game);
    const before = await game.state();
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    await expect(toast(game, G.crafting.fail)).toBeVisible();
    const st = await game.state();
    expect(st.inventory.wood).toBe(before.inventory.wood);
    expect(st.inventory.planks ?? 0).toBe(before.inventory.planks ?? 0);
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'crafting');
    await expect(page.locator(tid('recipe-planks'))).toHaveAttribute('data-craftable', 'true');
    // the second try works
    await page.locator(tid('recipe-planks')).tap();
    await game.waitExercise();
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    expect((await game.state()).inventory.planks).toBe(4);
  });

  test('the fact is the child\'s own: a due fact comes first', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => {
      s.progress['f-5x5'] = { level: 0, box: 0, due: Date.now() - 60_000, streak: 0, seen: 3, correct: 1, wrong: 2, lastSeen: Date.now() - 3_600_000 };
    });
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    const spec = await game.waitExercise();
    expect(spec.itemId).toBe('f-5x5');
    expect(spec.step, 'at its own level (not yet learned: three choices)').toBe('fact-choose');
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  });

  test('a recipe the child cannot afford does not start an exercise', async ({ game, page }) => {
    await onMath(game);
    await game.go('crafting');
    await expect(page.locator(tid('recipe-door'))).toHaveAttribute('data-craftable', 'false');
    await page.locator(tid('recipe-door')).tap();
    await expect(page.locator(tid('exercise'))).toHaveCount(0);
    await expect(toast(game, G.crafting.missing)).toBeVisible();
  });
});

test.describe('recipes belong to the word island\'s progress (ADR-0050)', () => {
  test('the math island does not unlock word recipes by itself', async ({ game, page }) => {
    await onMath(game);
    await game.go('crafting');
    await expect(page.locator(tid('recipe-chest'))).toHaveCount(0);
    await expect(page.locator(tid('recipes-locked'))).toBeVisible();
    const lockedMath = Number(await page.locator(tid('recipes-locked')).getAttribute('data-count'));
    expect(lockedMath).toBeGreaterThan(0);
    await game.switchIsland('word');
    await game.go('crafting');
    expect(Number(await page.locator(tid('recipes-locked')).getAttribute('data-count')), 'the same locked recipes on both islands').toBe(lockedMath);
  });

  test('a forest unlocked on the word island opens the forest recipes on the math island too', async ({ game, page }) => {
    await game.open();
    await game.setState((s) => { s.biomes.unlocked = ['meadow', 'forest']; s.biomes.bossesBeaten = ['meadow']; });
    await game.switchIsland('math');
    await game.go('crafting');
    await expect(page.locator(tid('recipe-chest'))).toBeVisible();
    await expect(page.locator(tid('recipe-bookshelf'))).toBeVisible();
  });

  test('and back on the word island crafting still asks for the recipe word (not a fact)', async ({ game, page }) => {
    await game.open();
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    const spec = await game.waitExercise();
    expect(spec.game, 'a word exercise').toBeUndefined();
    expect(['hear-tiles', 'hear-type']).toContain(spec.type);
    await expect(page.locator(tid('exercise'))).toHaveAttribute('data-context', 'crafting');
  });
});
