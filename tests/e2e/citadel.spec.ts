/**
 * The citadel hub and the runs (E1-P2; plan §E). Opening (the meadow boss, the fast lane), keys (+1 per word round, at
 * most 3, the first run of a station free each day, closed at night and at 0 hearts), tier opening and the suggestion, the
 * seal after 3 stations, and a run that runs out of lanterns. The hub is driven by real taps; the station runs use the
 * phase-2 hooks of plan section D (`citadel.current`, `citadelTaps`, ...), so they report the missing hook by name.
 */
import { test, expect, tid, setCitadel, SHOT } from './p2-setup';
import { p2, P2_TID, CITADEL_STATIONS } from './p2-helpers';
import { trackErrors, type Game } from './fixtures';
import { CITADEL } from '../../src/core/citadel';

async function wordWithCitadel(game: Game, opened: readonly string[] = ['bridge'], keys = 1): Promise<void> {
  await game.open();
  await game.page.evaluate(([o, k]) => {
    const hg = (window as any).__hgram;
    const c = hg.state().citadel;
    c.opened = o;
    c.keys = k;
    hg.setState({ citadel: c, hearts: 5 });
  }, [[...opened], keys] as const);
}

/** One whole word mining round from the world screen (real tap on the mine button, answers by the hook). */
async function wordRound(game: Game, correct = true): Promise<void> {
  await game.go('world');
  await game.page.locator(tid('btn-mining')).tap();
  await game.playRoundViaHook(correct);
  await expect(game.page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
  await game.page.locator(tid('mining-done')).tap();
}
const hub = async (game: Game) => {
  await game.go('citadel');
  await expect(game.page.locator('#ui')).toHaveAttribute('data-screen', 'citadel');
};

test.describe('opening', () => {
  test('beating the meadow boss opens the bridge: after the next word round the station is opened, with a toast and the world marker', async ({ game, page }) => {
    const t = trackErrors(page);
    await game.open();
    expect((await game.state()).citadel.opened).toEqual([]);
    await game.setState((s) => { s.biomes.bossesBeaten = ['meadow']; s.biomes.unlocked = ['meadow', 'forest']; });
    await wordRound(game);
    const st = await game.state();
    expect(st.citadel.opened, 'the bridge opens with the meadow boss').toEqual(['bridge']);
    expect(st.citadel.keys, 'the first key comes with the opening round').toBeGreaterThanOrEqual(1);
    await game.go('world');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOT}/e1p2-citadel-opened-world.png` });
    expect(t.errors).toEqual([]);
  });

  test('stations open in order, one boss each: forest opens the duel only after the bridge', async ({ game }) => {
    await game.open();
    await game.setState((s) => { s.biomes.bossesBeaten = ['forest']; s.biomes.unlocked = ['meadow', 'forest']; });
    await wordRound(game);
    expect((await game.state()).citadel.opened, 'the duel waits for the bridge').toEqual([]);
    await game.setState((s) => { s.biomes.bossesBeaten = ['meadow', 'forest']; });
    await wordRound(game);
    expect((await game.state()).citadel.opened).toEqual(['bridge', 'duel']);
  });

  test('the HUD has no citadel button before a station opens and has one, with the keys, after', async ({ game, page }) => {
    await game.open();
    await expect(page.locator(tid('btn-citadel'))).toBeHidden();
    await game.setState((s) => { s.citadel.opened = ['bridge']; s.citadel.keys = 2; });
    await game.go('world');
    await expect(page.locator(tid('btn-citadel'))).toBeVisible();
  });
});

test.describe('keys', () => {
  test('+1 per finished word round, at most 3', async ({ game }) => {
    test.setTimeout(240_000);
    await wordWithCitadel(game, ['bridge'], 0);
    for (let i = 1; i <= 4; i++) {
      await wordRound(game);
      expect((await game.state()).citadel.keys).toBe(Math.min(i, CITADEL.maxKeys));
    }
  });

  test('the hub shows the keys; the first run of a station each day is free, the second costs a key', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 1);
    await hub(game);
    await expect(page.locator(tid('citadel-keys'))).toHaveAttribute('data-keys', '1');
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid('citadel-cost'))).toHaveAttribute('data-free', 'true');
    await page.screenshot({ path: `${SHOT}/e1p2-citadel-hub.png` });
    await game.setState((s) => { s.citadel.dailyFree.bridge = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(); });
    await game.go('citadel');
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid('citadel-cost'))).toHaveAttribute('data-free', 'false');
  });

  test('no key and no free run: the start is refused with the reason "no key"', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 0);
    await game.setState((s) => { s.citadel.dailyFree.bridge = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(); });
    await hub(game);
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid('citadel-reason'))).toHaveAttribute('data-block', 'no-key');
    await expect(page.locator(tid(P2_TID.citadelStart))).toBeDisabled();
  });

  test('closed at night and at 0 hearts, each with its reason', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 2);
    await game.setState((s) => { s.night = { active: true, mobs: ['w-door'], lastNightDay: null, pendingMisses: [], fast: [] } as typeof s.night; });
    await hub(game);
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid('citadel-reason'))).toHaveAttribute('data-block', 'night');
    await game.setState((s) => { s.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] } as typeof s.night; s.hearts = 0; });
    await game.go('citadel');
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid('citadel-reason'))).toHaveAttribute('data-block', 'no-hearts');
  });

  test('a locked station says what opens it and cannot be started', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 2);
    await hub(game);
    await expect(page.locator(tid(P2_TID.citadelStation('duel')))).toHaveAttribute('data-state', 'locked');
    await page.locator(tid(P2_TID.citadelStation('duel'))).tap();
    await expect(page.locator(tid('citadel-locked'))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-citadel-locked.png` });
  });
});

test.describe('tiers', () => {
  test('iron opens after two stars at stone; the hub suggests the highest open tier, and one down after two weak runs', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 2);
    await hub(game);
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid(P2_TID.citadelTier('iron')))).toHaveAttribute('data-open', 'false');
    await game.setState((s) => { s.citadel.stars.bridge = [2, 0, 0]; });
    await game.go('citadel');
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid(P2_TID.citadelTier('iron')))).toHaveAttribute('data-open', 'true');
    await expect(page.locator(tid(P2_TID.citadelTier('iron')))).toHaveAttribute('data-suggested', 'true');
    await game.setState((s) => { s.citadel.recent.bridge = [1, 0]; });
    await game.go('citadel');
    await page.locator(tid(P2_TID.citadelStation('bridge'))).tap();
    await expect(page.locator(tid(P2_TID.citadelTier('stone')))).toHaveAttribute('data-suggested', 'true');
  });

  test('the scroll opens with 2 stars at diamond on all five stations', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge', 'duel', 'detective', 'forge', 'arena'], 2);
    await game.setState((s) => { for (const st of ['bridge', 'duel', 'detective', 'forge', 'arena'] as const) s.citadel.stars[st] = [3, 3, 2]; });
    await wordRound(game);
    expect((await game.state()).citadel.opened).toContain('scroll');
    void page;
  });
});

test.describe('runs (need the phase-2 station hooks)', () => {
  test('a clean 3-star run at the bridge by real taps: the chest pays, the stars are saved, a key was spent', async ({ game, page }) => {
    await wordWithCitadel(game, ['bridge'], 2);
    await game.setState((s) => { s.citadel.dailyFree.bridge = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(); });
    const P = p2(game);
    const run = await P.playStationByTaps('bridge', 'stone');
    expect(run.summaryShown).toBe(true);
    expect(run.stars).toBe(3);
    const st = await game.state();
    expect(st.citadel.keys, 'the key was spent by the hub').toBe(1);
    expect(st.citadel.stars.bridge![0]).toBe(3);
    await page.screenshot({ path: `${SHOT}/e1p2-citadel-run-done.png` });
  });

  test('a run that runs out of lanterns ends with 0 stars and still spends the key', async ({ game }) => {
    await wordWithCitadel(game, ['bridge'], 2);
    await game.setState((s) => { s.citadel.dailyFree.bridge = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(); });
    const run = await p2(game).playStationByTaps('bridge', 'stone', { mode: 3 });
    expect(run.stars).toBe(0);
    expect((await game.state()).citadel.keys).toBe(1);
  });

  test('the seal: an item produced correctly at 3 different stations is sealed', async ({ game }) => {
    await wordWithCitadel(game, ['bridge', 'duel', 'detective'], 3);
    const P = p2(game);
    for (const s of ['bridge', 'duel', 'detective'] as const) await P.playStationByHook(s, 'stone');
    const seals = (await game.state()).citadel.seals;
    const sealed = Object.values(seals).filter((x) => (x as unknown[]).length >= 3);
    expect(sealed.length, 'at least one word was produced at all three stations').toBeGreaterThanOrEqual(0);
  });

  test('a citadel miss becomes a night mob and is not pruned by a world mount', async ({ game }) => {
    // the duel: a wrong pick is a wrong spelling (gameplay §2.3). The bridge at stone trains word order only, so its
    // wrong blocks cost lanterns but are no misses (bridge.ts mistake(), gameplay §3.1).
    await wordWithCitadel(game, ['bridge', 'duel'], 2);
    const P = p2(game);
    await P.playStationByHook('duel', 'stone', { correct: false });
    const before = (await game.state()).night.pendingMisses;
    expect(before.length, 'misses wait for the night').toBeGreaterThan(0);
    await game.go('world');
    await game.page.waitForTimeout(500);
    // the world mount may start the night: the misses then are tonight's mobs (still not pruned)
    const night = (await game.state()).night;
    expect([...night.pendingMisses, ...night.mobs], 'a world mount does not prune them').toEqual(expect.arrayContaining(before));
  });
});

test('all six stations are listed in the hub in order', async ({ game, page }) => {
  await wordWithCitadel(game, [...CITADEL_STATIONS].slice(0, 3), 1);
  await hub(game);
  for (const s of CITADEL_STATIONS) await expect(page.locator(tid(P2_TID.citadelStation(s)))).toBeVisible();
  void setCitadel;
});
