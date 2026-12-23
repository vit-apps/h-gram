/**
 * Migration (E1, Review Focus #1): a real, months-old v1 save boots as the word island with nothing lost.
 *
 * The record is the T2 fixture (parent lists with recordings, user-built blocks, an active night, a pending event,
 * ground drops and glowing rocks, a heart-regen phase mid-cycle). It is written to IndexedDB before the app boots,
 * so the app's own loadState/upgradeV1 path is what runs. Assertions compare the app's save with what was seeded.
 */
import { test, expect, tid, trackErrors, gameUrl } from './fixtures';
import { V1_AUDIO_IDS, loadV1SaveFixture } from './math-helpers';

const HEART_POINTS_SEEDED = (23 % 5) * 2; // fixture totalCorrect = 23 → 6 points, 4 more to the next heart

test.describe('v1 save → v2', () => {
  test('boots on the word island with every v1 field intact and the world bytes identical', async ({ game, page }) => {
    const t = trackErrors(page);
    const v1 = await game.openWithV1Fixture();
    await page.evaluate(() => (window as any).__hgram.flush());
    const st = await game.state();

    expect(st.version).toBe(3);
    expect(st.currentIsland).toBe('word');
    expect(st.parked).toEqual({});

    // shared and word-island fields, equal to what the child had
    expect(st.profile).toEqual(v1.profile);
    expect(st.hearts).toBe(v1.hearts);
    expect(st.xp).toBe(v1.xp);
    expect(st.inventory).toEqual(v1.inventory);
    expect(st.skins).toEqual(v1.skins);
    expect(st.achievements).toEqual(v1.achievements);
    expect(st.progress).toEqual(v1.progress);
    expect(st.stats).toEqual(v1.stats);
    expect(st.parentLists).toEqual(v1.parentLists);
    expect(st.biomes).toEqual(v1.biomes);
    expect(st.events).toEqual(v1.events);
    expect(st.explore.drops).toEqual(v1.explore.drops);
    expect(st.explore.ores).toEqual(v1.explore.ores);
    expect(st.explore.miningRoundsDone).toBe(v1.explore.miningRoundsDone);
    expect(st.explore.tutorial).toEqual(v1.explore.tutorial);
    expect(st.night.active).toBe(true);
    expect(st.night.mobs).toEqual(v1.night.mobs);
    expect(st.night.pendingMisses).toEqual(v1.night.pendingMisses);
    expect(st.night.lastNightDay).toBe(v1.night.lastNightDay);
    expect(st.night.fast, 'no creature of an old night is made fast afterwards').toEqual([]);

    // the world: same size, same bytes, same figure position
    expect(st.world.size).toEqual(v1.world.size);
    expect(st.world.blocks, 'world bytes are identical').toBe(v1.world.blocks);
    expect(st.world.avatar).toEqual(v1.world.avatar);

    // new v2 fields get their defaults
    expect(st.settings.timers).toBe(true);
    expect(st.settings.sfxVolume).toBe(v1.settings.sfxVolume);
    expect(st.settings.speechRate).toBe(v1.settings.speechRate);
    expect(st.timers).toEqual({});
    expect(st.orderDay).toBeNull();
    expect(st.heartPoints, 'the regen phase of v1 (totalCorrect % 5 × 2) is kept').toBe(HEART_POINTS_SEEDED);

    // the math island does not exist until the child goes there
    expect(await game.islandState('math')).toBeNull();
    expect(t.errors).toEqual([]);
  });

  test('the world screen shows the old night and the child sees the word island', async ({ game, page }) => {
    await game.openWithV1Fixture();
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    expect((await game.world()).island).toBe('word');
    expect((await game.world()).mobs).toBe(3);
    expect(await game.island()).toBe('word');
    // the island chip names the forest (the biome the child was in), not a math biome
    await expect(page.locator(tid('island-chip'))).toHaveAttribute('data-island', 'word');
  });

  test('a backup-v1 copy of the original record is kept once, and a second load never overwrites it', async ({ game, page }) => {
    const v1 = await game.openWithV1Fixture();
    await page.evaluate(() => (window as any).__hgram.flush());
    const keys = await game.idbKeys();
    expect(keys).toContain('backup-v1');
    expect(keys.filter((k) => k.startsWith('corrupt-')), 'a healthy v1 save is not "corrupt"').toEqual([]);
    const backup = (await game.idbGet('backup-v1')) as any;
    expect(backup.version).toBe(1);
    expect(backup).toEqual(v1);
    const main = (await game.idbGet('main')) as any;
    expect(main.version, 'the live record is v3 after the first write').toBe(3);

    // play a little (the live record changes), reload twice: the backup stays the original v1 record
    await game.setState((s) => { s.xp += 5; });
    await page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen();
    await game.reopen();
    expect(await game.idbGet('backup-v1')).toEqual(v1);
    expect(((await game.idbGet('main')) as any).version).toBe(3);
    expect((await game.state()).xp).toBe(v1.xp + 5);
  });

  test('the recordings of the parent lists are still there and the lists are intact', async ({ game, page }) => {
    const v1 = await game.openWithV1Fixture();
    const audio = await game.idbKeys('audio');
    for (const id of V1_AUDIO_IDS) expect(audio, id).toContain(id);
    expect((await game.state()).parentLists).toEqual(v1.parentLists);
    // the parent's items are part of the word island's content
    expect(await page.evaluate(() => (window as any).__hgram.content())).toBeGreaterThan(800);
  });

  test('the map offers the new island with a "new" dot, and the other island is not created by looking', async ({ game, page }) => {
    await game.openWithV1Fixture();
    await game.go('map');
    await expect(page.locator(tid('island-tab-word'))).toHaveAttribute('data-here', '1');
    await expect(page.locator(tid('island-tab-math'))).toHaveAttribute('data-here', '0');
    const dot = page.locator(tid('island-dot-math-new'));
    await expect(dot).toBeVisible();
    await expect(dot).toContainText('חדש');
    // previewing the math tab does not create the island or switch to it
    await page.locator(tid('island-tab-math')).tap();
    await expect(page.locator(tid('switch-island'))).toBeVisible();
    expect(await game.island()).toBe('word');
    expect(await game.islandState('math')).toBeNull();
  });

  test('the next heart comes at the same answer as before (the regen phase survives)', async ({ game, page }) => {
    // v1: a heart on every 5th correct answer; the fixture is at 23, so the 25th (two more) gives the heart
    await game.openWithV1Fixture({
      mutate: (r) => {
        r.hearts = 3;
        r.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [] };
      },
    });
    expect((await game.state()).hearts).toBe(3);
    expect((await game.state()).heartPoints).toBe(HEART_POINTS_SEEDED);
    await page.locator(tid('btn-mining')).tap();
    await game.answerAndClose(true);
    expect((await game.state()).hearts, 'the 24th correct answer: no heart yet').toBe(3);
    await game.answerAndClose(true);
    const st = await game.state();
    expect(st.stats.totalCorrect).toBe(25);
    expect(st.hearts, 'the 25th correct answer gives the heart, as in v1').toBe(4);
    expect(st.heartPoints).toBeLessThan(10);
  });

  test('the old save keeps playing: the word island still mines, and its exercises are words', async ({ game, page }) => {
    const t = trackErrors(page);
    await game.openWithV1Fixture({ mutate: (r) => { r.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [] }; } });
    await page.locator(tid('btn-mining')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
    const spec = await game.waitExercise();
    expect(spec.game, 'a word exercise has a type, not a math game').toBeUndefined();
    expect(spec.type).toBeTruthy();
    expect(t.errors).toEqual([]);
  });
});

test.describe('saves the app must not touch', () => {
  test('a save from a NEWER version is refused with the retry screen and is never overwritten', async ({ game, page }) => {
    const record = await loadV1SaveFixture(page, { mutate: (r) => { r.version = 4; r.futureField = { keep: 'me' }; } });
    await page.goto(gameUrl('/', { seed: 7 }));
    await expect(page.locator(tid('load-retry'))).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(tid('load-fresh'))).toBeVisible();
    // nothing was written over the child's record
    const main = (await game.idbGet('main')) as any;
    expect(main.version).toBe(4);
    expect(main.futureField).toEqual({ keep: 'me' });
    expect(main.xp).toBe(record.xp);
    expect(await game.idbKeys()).not.toContain('backup-v1');
    // and the game did not start: no hooks, no world screen
    expect(await page.evaluate(() => !!(window as any).__hgram)).toBe(false);
  });

  test('a v2 save with two islands survives a reload and reopens on the island the child left', async ({ game, page }) => {
    await game.open();
    await game.switchIsland('math');
    await game.setState((s) => { s.xp = 321; });
    await page.evaluate(() => (window as any).__hgram.flush());
    expect(((await game.idbGet('main')) as any).version).toBe(3);
    await game.reopen();
    expect(await game.island()).toBe('math');
    expect((await game.state()).xp).toBe(321);
    expect(await game.islandState('word')).not.toBeNull();
    expect((await game.state()).parked.math, 'the current island is never also parked').toBeUndefined();
  });
});
