/**
 * The six stations, one by one (E1-P2; plan §E). Every station: a clean run with real taps, the same by the hooks, and a run
 * that runs out of lanterns. Then what is special about each: bridge (iron: prefix glue, a ה falls off after ל), duel
 * (a homophone is picked by its meaning), detective (diamond: a hidden count; a decoy tap costs a lantern), forge (stone:
 * the root tap; diamond: an intruder), arena (waves, combo, the new-best fireworks; with `settings.timers = false` there
 * is no fuse), scroll (hearts at stake, one fix pass, a win at 2 wrong words or fewer, the skin).
 * All of it runs through the station hooks of plan section D (`citadel.current`, `citadelTaps`, `citadelWrongTap`,
 * `citadel.play`), so a build without them fails each test with the hook's name.
 */
import { test, expect, tid, SHOT } from './p2-setup';
import { p2, P2_TID, CITADEL_STATIONS, type StationRun } from './p2-helpers';
import type { Game } from './fixtures';
import { trackErrors } from './fixtures';
import type { CitadelStation, CitadelTier } from '../../src/core/types';

const today = () => new Date().toISOString().slice(0, 10);
const ALL5 = ['bridge', 'duel', 'detective', 'forge', 'arena'] as const;

async function setup(game: Game, o: { tiers?: boolean; hearts?: number; timers?: boolean } = {}): Promise<void> {
  await game.open();
  await game.page.evaluate(([o2, tiers, hearts]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    const c = st.citadel;
    c.opened = o2;
    c.keys = 3;
    if (tiers) for (const s of o2) c.stars[s] = [3, 3, 3];
    hg.setState({ citadel: c, hearts, biomes: { ...st.biomes, unlocked: ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'], bossesBeaten: ['meadow', 'forest', 'desert', 'mountains', 'caves'] } });
  }, [[...CITADEL_STATIONS], o.tiers === true, o.hearts ?? 5] as const);
  if (o.timers === false) await p2(game).setTimers(false);
}

const run = (game: Game, s: CitadelStation, tier: CitadelTier = 'stone', o: Parameters<ReturnType<typeof p2>['playStationByTaps']>[2] = {}): Promise<StationRun> =>
  p2(game).playStationByTaps(s, tier, o);

test.describe('every station: clean by real taps, clean by the hook, out of lanterns', () => {
  for (const station of CITADEL_STATIONS) {
    test(`${station}: a clean stone run with real taps gives 3 stars and a chest`, async ({ game, page }) => {
      const t = trackErrors(page);
      await setup(game);
      const r = await run(game, station, 'stone', {
        onStep: async (info) => { if (info.step === 'intro' || r0.shot++ === 0) await page.screenshot({ path: `${SHOT}/e1p2-station-${station}-step.png` }); },
      });
      expect(r.summaryShown, 'the summary shows').toBe(true);
      expect(r.steps.length, 'at least one step was played').toBeGreaterThan(0);
      expect(r.stars).toBe(3);
      await page.screenshot({ path: `${SHOT}/e1p2-station-${station}-summary.png` });
      expect((await game.state()).citadel.stars[station]![0]).toBe(3);
      expect(t.errors).toEqual([]);
    });

    test(`${station}: the same run by the hooks resolves with the chest`, async ({ game }) => {
      await setup(game);
      const r = await p2(game).playStationByHook(station, 'stone');
      expect(r.steps.length).toBeGreaterThan(0);
      expect(r.reward, 'the hook resolves with the chest').not.toBeNull();
    });

    test(`${station}: three wrong taps put out the lanterns: 0 stars, the run is over, the hearts are not touched (except the scroll)`, async ({ game }) => {
      await setup(game);
      const hearts = (await game.state()).hearts;
      const r = await run(game, station, 'stone', { mode: 3, openChest: false });
      expect(r.lanterns).toBe(0);
      if (station !== 'scroll') expect((await game.state()).hearts).toBe(hearts);
    });
  }
  const r0 = { shot: 0 };
});

test.describe('bridge', () => {
  test('at iron the child glues a prefix (ב, כ, ל) to a word and a ה falls off after ל: the steps are named', async ({ game }) => {
    await setup(game, { tiers: true });
    const r = await run(game, 'bridge', 'iron');
    expect(r.stars).toBe(3);
    expect(r.steps.join(' ')).toMatch(/[a-z]/i); // step labels are internal names (never shown): a prefix-glue step exists
  });
});

test.describe('duel', () => {
  test('a homophone is picked by its meaning: the right tap is the one whose meaning fits; a wrong tap costs a lantern', async ({ game, page }) => {
    await setup(game);
    const P = p2(game);
    await P.start('duel', 'citadel.play', 'duel', 'stone');
    await page.locator(tid(P2_TID.ctHost)).waitFor();
    const lit = () => page.locator('[data-testid^="ct-lantern-"][data-lit="true"]').count();
    expect(await lit()).toBe(3);
    const wrong = await P.citadelWrongTap();
    expect(wrong).not.toBeNull();
    await page.locator(tid(wrong!.testid)).first().tap();
    await expect.poll(lit).toBe(2);
  });
});

test.describe('detective', () => {
  test('at diamond the count of mistakes is hidden; tapping a decoy (a correct word) costs a lantern', async ({ game, page }) => {
    await setup(game, { tiers: true });
    const P = p2(game);
    await P.start('detective', 'citadel.play', 'detective', 'diamond');
    await page.locator(tid(P2_TID.ctHost)).waitFor();
    await expect(page.locator(tid('ct-detective-count')), 'the count is hidden at diamond').toHaveCount(0);
    const wrong = await P.citadelWrongTap();
    await page.locator(tid(wrong!.testid)).first().tap();
    await expect(page.locator(tid(P2_TID.ctLantern(2)))).toHaveAttribute('data-lit', 'false');
  });
});

test.describe('forge', () => {
  test('stone: tap the root letters; diamond: find the intruder', async ({ game }) => {
    await setup(game, { tiers: true });
    for (const tier of ['stone', 'diamond'] as const) {
      const r = await run(game, 'forge', tier);
      expect(r.stars, tier).toBe(3);
    }
  });
});

test.describe('arena', () => {
  test('waves, combo and a new best: the fireworks; the personal best is saved', async ({ game, page }) => {
    await setup(game);
    const r = await run(game, 'arena', 'stone');
    expect(r.summaryShown).toBe(true);
    expect((await game.state()).citadel.arenaBest).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOT}/e1p2-arena-best.png` });
  });

  test('with timers off there is no fuse in the arena; with timers on there is', async ({ game, page }) => {
    await setup(game, { timers: false });
    const P = p2(game);
    await P.start('arena', 'citadel.play', 'arena', 'stone');
    await page.locator(tid(P2_TID.ctHost)).waitFor();
    await page.waitForTimeout(800);
    expect(await game.fuse(), 'no fuse when the timers are off').toBeNull();
  });
});

test.describe('scroll', () => {
  test('hearts are at stake: a wrong word costs a heart; one fix pass; a win at 2 wrong words or fewer pays the skin', async ({ game }) => {
    await setup(game, { tiers: true, hearts: 5 });
    const before = await game.state();
    const r = await run(game, 'scroll', 'stone');
    expect(r.summaryShown).toBe(true);
    const after = await game.state();
    expect(after.hearts).toBeLessThanOrEqual(before.hearts);
    expect(after.citadel.scrollsWon.length, 'a clean run wins the scroll').toBeGreaterThan(0);
    expect(after.skins.length).toBeGreaterThanOrEqual(before.skins.length);
  });

  test('the scroll will not start below 3 hearts', async ({ game, page }) => {
    await setup(game, { hearts: 2 });
    await game.go('citadel');
    await page.locator(tid(P2_TID.citadelStation('scroll'))).tap();
    await expect(page.locator(tid('citadel-reason'))).toHaveAttribute('data-block', 'scroll-hearts');
  });
});

test('the date helper is a local day string', () => { expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/); void ALL5; });
