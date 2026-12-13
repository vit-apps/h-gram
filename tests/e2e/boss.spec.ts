import { test, expect, tid, trackErrors } from './fixtures';
import { REGISTRY, knownProgress } from './helpers';

async function masterMeadow(game: any): Promise<void> {
  const ids = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin').map((i) => i.id);
  await game.page.evaluate(([list, now]: [string[], number]) => {
    const hg = (window as any).__hgram;
    const progress: Record<string, unknown> = {};
    for (const id of list) progress[id] = { level: 3, box: 3, due: now + 30 * 86_400_000, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: now };
    hg.setState({ progress });
  }, [ids, Date.now()] as [string[], number]);
  void knownProgress;
}

test('boss: not ready at the start, ready after mastering the meadow, defeating it unlocks the forest', async ({ game, page }) => {
  const t = trackErrors(page);
  await game.open();
  await game.go('boss');
  await expect(page.locator(tid('boss-fight'))).toBeDisabled();
  await expect(page.locator(tid('req-words'))).toHaveAttribute('data-ok', 'false');

  await masterMeadow(game);
  await game.go('world');
  await expect(page.locator(tid('boss-banner'))).toBeVisible();
  await page.locator(tid('boss-banner')).click({ force: true });
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'boss');
  await expect(page.locator(tid('req-words'))).toHaveAttribute('data-ok', 'true');
  await expect(page.locator(tid('req-mobs'))).toHaveAttribute('data-ok', 'true');
  await expect(page.locator(tid('boss-fight'))).toBeEnabled();

  await page.locator(tid('boss-fight')).click();
  // the first one by real taps, then via the hook
  await game.solveByTaps(false);
  await game.overlayGone();
  // the boss has 4 health (BOSS.winAt): it falls on the 4th right answer, the fight ends there
  for (let i = 1; i < 4; i++) await game.answerAndClose(true);
  await expect(page.locator(tid('boss-win'))).toBeVisible();
  await page.locator(tid('boss-done')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

  const st = await game.state();
  expect(st.biomes.bossesBeaten).toContain('meadow');
  expect(st.biomes.unlocked).toContain('forest');
  expect(st.skins.length).toBeGreaterThan(1);
  expect(st.achievements['first-boss']).toBeTruthy();
  expect(t.errors).toEqual([]);
});

test('boss: losing (fewer than 4 of 6) offers a retry and keeps the boss', async ({ game, page }) => {
  await game.open();
  await masterMeadow(game);
  await game.go('boss');
  await page.locator(tid('boss-fight')).click();
  // 4 of 6 are needed, so the third miss makes the fight unwinnable and it ends there (no wasted hearts)
  for (let i = 0; i < 3; i++) await game.answerAndClose(false);
  await expect(page.locator(tid('boss-lose'))).toBeVisible();
  await expect(page.locator(tid('boss-retry'))).toBeVisible();
  const st = await game.state();
  expect(st.biomes.bossesBeaten).not.toContain('meadow');
});
