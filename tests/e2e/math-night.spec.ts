/**
 * Math night (E1; gameplay §6.2, §4.1). Misses on the math island come back as number-badged creatures on the math
 * island's own night; fights are generated math exercises, the same one after a reload; the first night is never
 * timed; a fast creature carries a fuse; the word island has no night because of it.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { mathRef } from './math-helpers';
import type { MathExerciseRef } from '../../src/core/types';

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

/** One real miss through the full play path (mastery, hearts, pending misses). */
async function miss(game: Game, ref: MathExerciseRef): Promise<void> {
  await game.openMath(ref);
  expect(await game.answer(false)).toBe(true);
  await game.page.locator(tid('exercise-continue')).tap();
  await game.dismissAppleIfAny();
  await game.mathOutcome();
  await game.overlayGone();
}

const THREE: MathExerciseRef[] = [
  mathRef('m-add.1', { step: 'guided', seed: 3 }),
  mathRef('f-2x5', { step: 'fact-choose', seed: 4 }),
  mathRef('f-3x4', { step: 'fact-choose', seed: 5 }),
];
const THREE_IDS = ['m-add.1', 'f-2x5', 'f-3x4'];

/** The first night of the math island: three real misses, then the world mounts and the night starts. */
async function firstNight(game: Game): Promise<void> {
  for (const ref of THREE) await miss(game, ref);
  expect((await game.state()).night.pendingMisses.sort()).toEqual([...THREE_IDS].sort());
  expect((await game.state()).night.active).toBe(false);
  await game.go('world');
  await expect(game.page.locator(tid('night-banner'))).toBeVisible();
}

test.describe('the first night comes at 3 misses', () => {
  test('three real misses on the math island start a night with three creatures; the first night is never timed', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    await firstNight(game);
    const st = await game.state();
    expect(st.night.active).toBe(true);
    expect([...st.night.mobs].sort()).toEqual([...THREE_IDS].sort());
    expect(st.night.fast, 'the first night ever has no fast creature').toEqual([]);
    expect(st.night.pendingMisses).toEqual([]);
    expect((await game.world()).night).toBe(true);
    expect((await game.world()).mobs).toBe(3);
    expect((await game.world()).fastMobs).toBe(0);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-night-world.png' });

    // the word island is untouched by it
    const word = await game.islandState('word');
    expect(word!.night).toMatchObject({ active: false, mobs: [], pendingMisses: [] });
    expect(t.errors).toEqual([]);
  });

  test('the night screen shows number badges (a sign for a level, "2×5" for a fact) and no fuse note', async ({ game, page }) => {
    await onMath(game);
    await firstNight(game);
    await page.locator(tid('night-banner')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'night');
    const cards = page.locator(tid('mob-card'));
    await expect(cards).toHaveCount(3);
    const items = await cards.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.item));
    expect([...items].sort()).toEqual([...THREE_IDS].sort());
    const badges = await page.locator(tid('mob-badge')).allTextContents();
    expect(badges.length).toBe(3);
    for (const [i, id] of items.entries()) {
      const want = id === 'm-add.1' ? '+' : id === 'f-2x5' ? '2×5' : '3×4';
      expect(badges[i], `badge of ${id}`).toBe(want);
    }
    await expect(page.locator(tid('mob-badge')).first()).toHaveAttribute('dir', 'ltr');
    for (let i = 0; i < 3; i++) await expect(cards.nth(i)).toHaveAttribute('data-fast', 'false');
    await expect(page.locator(tid('night-fast-note'))).toBeHidden();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-night-list.png' });
  });

  test('fighting: each creature is a generated math exercise of its own item, untimed, solved with real taps; the last one brings the day', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    await firstNight(game);
    await page.locator(tid('night-banner')).tap();
    const invBefore = Object.values((await game.state()).inventory as Record<string, number>).reduce((a, b) => a + b, 0);
    for (let left = 3; left > 0; left--) {
      const item = await page.locator(tid('mob-card')).first().getAttribute('data-item');
      await page.locator(tid('mob-fight-0')).tap();
      const spec = await game.waitExercise();
      expect(spec.game, 'a math exercise, not a word').toBeTruthy();
      expect(spec.itemId).toBe(item);
      await expect(page.locator(tid('exercise'))).toHaveAttribute('data-context', 'mob');
      expect(await game.fuse(), 'a normal creature has no fuse').toBeNull();
      await expect(page.locator(tid('fast-mob-badge'))).toHaveCount(0);
      await game.tapSolution();
      await game.mathOutcome().catch(() => undefined);
      await game.overlayGone();
      if (left > 1) await expect(page.locator(tid('mob-card'))).toHaveCount(left - 1);
    }
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const st = await game.state();
    expect(st.night.active).toBe(false);
    expect(st.night.mobs).toEqual([]);
    expect(Object.values(st.inventory as Record<string, number>).reduce((a, b) => a + b, 0), 'creatures drop loot').toBeGreaterThan(invBefore);
    await expect.poll(async () => (await game.world()).mobs).toBe(0);
    expect(t.errors).toEqual([]);
  });

  test('a wrong answer against a creature costs a heart and the creature stays', async ({ game, page }) => {
    await onMath(game);
    await firstNight(game);
    await game.setState((s) => { s.hearts = 5; });
    await page.locator(tid('night-banner')).tap();
    await page.locator(tid('mob-fight-0')).tap();
    await game.waitExercise();
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    const st = await game.state();
    expect(st.hearts).toBe(4);
    expect(st.night.mobs).toHaveLength(3);
    await expect(page.locator(tid('mob-card'))).toHaveCount(3);
  });
});

test.describe('the same exercise after a reload (a creature is a fixed exercise, §6.2)', () => {
  test('a creature shows the very same exercise before and after a reload', async ({ game, page }) => {
    await onMath(game);
    await firstNight(game);
    await page.locator(tid('night-banner')).tap();
    const item = (await page.locator(tid('mob-card')).first().getAttribute('data-item'))!;
    await page.locator(tid('mob-fight-0')).tap();
    const before = await game.waitExercise();
    expect(before.itemId).toBe(item);
    expect(await game.answer(false)).toBe(true); // the creature stays
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    await page.evaluate(() => (window as any).__hgram.flush());

    await game.reopen();
    expect(await game.island()).toBe('math');
    await game.go('night');
    const card = page.locator(`${tid('mob-card')}[data-item="${item}"]`);
    await expect(card).toHaveCount(1);
    const idx = await page.locator(tid('mob-card')).evaluateAll((els, id) => els.findIndex((e) => (e as HTMLElement).dataset.item === id), item);
    await page.locator(tid(`mob-fight-${idx}`)).tap();
    const after = await game.waitExercise();
    expect(after).toEqual(before);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  });
});

test.describe('fast creatures (§4.1): a fuse on some creatures, from the second night', () => {
  test('a fast creature is marked, burns a fuse and a normal one does not; the word island is not involved', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => { s.night.lastNightDay = '2026-01-01'; });
    await game.learnMath(['m-add.1', 'm-add.2', 'f-2x5', 'f-3x4']);
    await game.forceNight(['f-2x5', 'f-3x4', 'm-add.2'], ['f-2x5']);
    expect((await game.world()).fastMobs).toBe(1);
    expect((await game.world()).mobs).toBe(3);
    await game.go('night');
    await expect(page.locator(tid('night-fast-note'))).toBeVisible();
    await expect(page.locator(`${tid('mob-card')}[data-fast="true"]`)).toHaveCount(1);
    await expect(page.locator(`${tid('mob-card')}[data-item="f-2x5"] ${tid('mob-fast')}`)).toHaveCount(1);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-night-fast-list.png' });

    // the fast one: a fuse, the 🧨 in the fight header
    const fastIdx = await page.locator(tid('mob-card')).evaluateAll((els) => els.findIndex((e) => (e as HTMLElement).dataset.fast === 'true'));
    await page.locator(tid(`mob-fight-${fastIdx}`)).tap();
    await game.waitExercise();
    const fuse = await game.waitFuse();
    expect(fuse.key).toBe('fact');
    expect(fuse.limitMs, 'a generous first limit (20 s for a fact)').toBeGreaterThanOrEqual(20_000);
    expect(fuse.paused || fuse.expired).toBe(false);
    await expect(page.locator(tid('fast-mob-badge'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-fast-mob-fight.png' });
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await expect(page.locator(tid('mob-card'))).toHaveCount(2);

    // a normal one: no fuse
    await page.locator(tid('mob-fight-0')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('fast-mob-badge'))).toHaveCount(0);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  });

  test('a night on the word island is separate: the math creatures wait there, no word creature appears on the math island', async ({ game, page }) => {
    await onMath(game);
    await game.forceNight(['f-2x5']);
    await game.switchIsland('word');
    await expect(page.locator(tid('night-banner'))).toHaveCount(0);
    expect((await game.world()).mobs).toBe(0);
    await game.switchIsland('math');
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    expect((await game.world()).mobs).toBe(1);
  });
});
