import { mkdirSync } from 'node:fs';
import { test, expect, tid, latinLeaks, horizontalOverflow, trackErrors, type Game } from './fixtures';
import { dayNumber } from '../../src/core/events';
import { REGISTRY, knownProgress } from './helpers';
import { addOffer, inv, openEvent, pageToday, puzzleFor, seedKnownWords, solveCrosswordByTaps, takeChest } from './events-helpers';

/**
 * ADR-0042 scheduling: one daily event after the first full round of the day (rotating secret word,
 * word wheel, crossword); a map after every boss win; hidden during night or rest; never mid-round.
 */
const OUT = 'test-results/screens';
const KIND_NAME: Record<string, string> = { crossword: 'מפת אוצר', 'secret-word': 'המנעול הסודי', 'letter-chest': 'הסוחר הנודד' };
const MARKER: Record<string, string> = { crossword: 'map', 'secret-word': 'chest', 'letter-chest': 'trader' };

async function dailyKindToday(game: Game): Promise<string> {
  const rotation = ['secret-word', 'letter-chest', 'crossword'];
  const now = await game.page.evaluate(() => Date.now());
  return rotation[dayNumber(now) % 3]!;
}

/** One mining round through the hook; stops on the summary dialog. */
async function playRound(game: Game, correct = true): Promise<void> {
  const p = game.page;
  await p.locator(tid('btn-mining')).click();
  await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'mining');
  for (let i = 0; i < 5; i++) {
    await game.waitExercise();
    await game.answer(correct);
    await game.finishExercise(correct);
    if (!correct) await game.dismissAppleIfAny();
  }
  await expect(p.locator(tid('mining-summary'))).toBeVisible({ timeout: 15_000 });
}

test.describe('daily event', () => {
  test('a new player with few known words gets no event after a round', async ({ game, page }) => {
    await game.open();
    await playRound(game);
    await page.locator(tid('mining-done')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    expect((await game.state()).events.pending).toEqual([]);
    await expect(page.locator(tid('event-banner'))).toHaveCount(0);
  });

  test('no banner before the round; the event appears after the first full round, rotating by day, never mid-round', async ({ game, page }) => {
    const t = trackErrors(page);
    mkdirSync(OUT, { recursive: true });
    await game.open();
    await seedKnownWords(game);
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toHaveCount(0);
    expect((await game.state()).events.pending).toEqual([]);

    await playRound(game);
    // the offer comes after the summary of the round, not in the middle of it
    expect((await game.state()).events.pending, 'still nothing while the summary is open').toEqual([]);
    await page.locator(tid('mining-done')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

    const st = await game.state();
    expect(st.events.pending).toHaveLength(1);
    const offer = st.events.pending[0];
    expect(offer.source).toBe('daily');
    expect(offer.kind).toBe(await dailyKindToday(game));
    expect(st.events.lastDailyDay).toBe(await pageToday(page));

    const banner = page.locator(tid('event-banner'));
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-event', offer.kind);
    await expect(banner).toContainText(KIND_NAME[offer.kind]!);
    await expect(banner).toHaveAttribute('aria-label', 'אירוע מיוחד מחכה לכם');
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/event-world-banner.png` });
    expect(await latinLeaks(page)).toEqual([]);
    expect((await horizontalOverflow(page)).overflow).toBe(false);
    // the 3D marker in the world matches the kind
    const dbg = await page.evaluate(() => (window as any).__hgram.world());
    expect(dbg.event?.kind, 'world marker').toBe(MARKER[offer.kind]);

    // the banner is a real tap that opens the event
    await banner.click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'event');
    await expect(page.locator(tid('event-host'))).toBeVisible();
    await page.goBack().catch(() => undefined);
    await game.go('world');

    // a second round the same day never offers a second event
    await playRound(game);
    await page.locator(tid('mining-done')).click();
    expect((await game.state()).events.pending).toHaveLength(1);
    expect(t.errors).toEqual([]);
  });

  test('the rotation follows the local day: secret word, word wheel, crossword', async ({ game, page }) => {
    await game.open();
    await seedKnownWords(game);
    // fake "today": the page clock is moved by whole days (the offset survives a reload in sessionStorage)
    await page.addInitScript(() => {
      const RealDate = Date;
      const off = () => Number(sessionStorage.getItem('dayOffset') ?? '0') * 86_400_000;
      class FakeDate extends RealDate {
        constructor(...a: any[]) { if (a.length === 0) super(RealDate.now() + off()); else super(...(a as [any])); }
        static override now() { return RealDate.now() + off(); }
      }
      (window as any).Date = FakeDate;
    });
    const seen: string[] = [];
    for (let d = 0; d < 3; d++) {
      await page.evaluate((o) => sessionStorage.setItem('dayOffset', String(o)), d);
      await game.reopen();
      await game.setState((st) => { st.profile = { ...st.profile, name: 'דנה', onboarded: true }; });
      await game.go('world');
      await seedKnownWords(game);
      await page.evaluate(() => { (window as any).__hgram.setState({ events: { lastDailyDay: null, pending: [], done: {} } }); });
      await playRound(game);
      await page.locator(tid('mining-done')).click();
      const st = await game.state();
      expect(st.events.pending).toHaveLength(1);
      const now = await page.evaluate(() => Date.now());
      expect(st.events.pending[0].kind).toBe(['secret-word', 'letter-chest', 'crossword'][dayNumber(now) % 3]);
      seen.push(st.events.pending[0].kind);
    }
    expect(new Set(seen).size, `three consecutive days give three different games: ${seen.join(',')}`).toBe(3);
  });

  test('an event waits while hearts are 0 (rest) or the night is on, and comes back after', async ({ game, page }) => {
    await game.open();
    await seedKnownWords(game);
    await addOffer(game, 'letter-chest', 'daily', 99);
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toBeVisible();

    // rest: hearts 0
    await game.setState((st) => { st.hearts = 0; });
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toHaveCount(0);
    await expect(page.locator(tid('rest-banner'))).toBeVisible();
    expect((await game.state()).events.pending, 'the offer is kept').toHaveLength(1);
    expect((await page.evaluate(() => (window as any).__hgram.world())).event?.visible ?? false).toBe(false);
    await page.screenshot({ path: `${OUT}/event-world-rest.png` });

    // night
    await game.setState((st) => { st.hearts = 5; st.night = { active: true, mobs: ['w-door', 'w-bed', 'w-torch'], lastNightDay: null, pendingMisses: [] }; });
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toHaveCount(0);
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    expect((await game.state()).events.pending).toHaveLength(1);

    // morning
    await game.setState((st) => { st.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [] }; });
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toBeVisible();
  });

  test('a daily offer from yesterday is gone, a boss map never expires', async ({ game, page }) => {
    await game.open();
    await seedKnownWords(game);
    await addOffer(game, 'secret-word', 'daily', 5, '2020-01-01');
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toHaveCount(0);
    await addOffer(game, 'crossword', 'boss', 6, '2020-01-01');
    await game.go('world');
    await expect(page.locator(tid('event-banner'))).toHaveAttribute('data-event', 'crossword');
    // opening the stale daily offer by hand falls back to the map
    await game.go('event', { source: 'daily', index: '0' });
    await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', 'crossword');
  });

  test('opening an event that is not there says so in Hebrew and goes home', async ({ game, page }) => {
    await game.open();
    await page.evaluate(() => (window as any).__hgram.go('event'));
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 10_000 });
    await expect(page.locator('.toast').first()).toContainText('האירוע הזה כבר לא מחכה');
  });
});

test.describe('boss map', () => {
  test('every boss win drops a bonus treasure map with one extra rare', async ({ game, page }) => {
    test.setTimeout(120_000);
    await game.open();
    const ids = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin').map((i) => i.id);
    await page.evaluate(([list, now]: [string[], number]) => {
      const hg = (window as any).__hgram;
      const progress: Record<string, unknown> = {};
      for (const id of list) progress[id] = { level: 3, box: 3, due: now + 30 * 86_400_000, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: now };
      hg.setState({ progress });
    }, [ids, Date.now()] as [string[], number]);
    await game.go('boss');
    await page.locator(tid('boss-fight')).click();
    for (let i = 0; i < 4; i++) await game.answerAndClose(true);
    await expect(page.locator(tid('boss-win'))).toBeVisible();
    await expect(page.locator(tid('boss-map')), 'the win screen announces the map').toContainText('מצאתם מפת אוצר');
    await page.screenshot({ path: `${OUT}/event-boss-win-map.png` });
    await page.locator(tid('boss-done')).click();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const st = await game.state();
    expect(st.events.pending).toHaveLength(1);
    expect(st.events.pending[0].kind).toBe('crossword');
    expect(st.events.pending[0].source).toBe('boss');
    // it is shown on the world after the boss, and it is a map
    await expect(page.locator(tid('event-banner'))).toHaveAttribute('data-event', 'crossword');
    await page.screenshot({ path: `${OUT}/event-world-boss-map.png` });
    const before = st;
    await page.locator(tid('event-banner')).click();
    await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', 'crossword');
    const offer = st.events.pending[0];
    const puzzle: any = await puzzleFor(game, offer);
    expect(puzzle.kind).toBe('crossword');
    await solveCrosswordByTaps(game, puzzle.crossword.entries);
    await takeChest(game);
    const after = await game.state();
    // clean map: emerald + apple + a rare; the boss adds one more rare (gold with 2 biomes unlocked)
    expect(inv(after, 'emerald') - inv(before, 'emerald')).toBe(1);
    const rareGain = ['iron', 'gold', 'diamond'].reduce((sum, r) => sum + inv(after, r) - inv(before, r), 0);
    expect(rareGain, 'clean-solve rare + boss rare').toBeGreaterThanOrEqual(2);
    expect(after.events.pending).toEqual([]);
    expect(after.hearts).toBe(before.hearts);
  });
});

test.describe('test hooks for events', () => {
  test('__hgram.events / startEvent / solveEvent drive the real UI completion path', async ({ game, page }) => {
    test.setTimeout(120_000);
    await game.open();
    await seedKnownWords(game);
    const has = await page.evaluate(() => {
      const hg = (window as any).__hgram;
      return { events: typeof hg.events, startEvent: typeof hg.startEvent, solveEvent: typeof hg.solveEvent };
    });
    expect(has, 'the lead adds these hooks (ADR-0042 "lead tasks")').toEqual({ events: 'function', startEvent: 'function', solveEvent: 'function' });

    for (const kind of ['crossword', 'secret-word', 'letter-chest'] as const) {
      const before = await game.state();
      await page.evaluate(([k]) => (window as any).__hgram.startEvent(k), [kind] as const);
      await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'event');
      await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', kind);
      await expect.poll(() => page.evaluate(() => (window as any).__hgram.solveEvent('clean'))).toBeTruthy();
      await takeChest(game);
      const after = await game.state();
      expect(inv(after, 'emerald') - inv(before, 'emerald'), `${kind}: emerald`).toBe(1);
      expect(inv(after, 'apple') - inv(before, 'apple'), `${kind}: apple`).toBe(1);
      expect(after.events.done[kind]).toBe(1);
      expect(after.events.pending).toEqual([]);
      expect(after.hearts).toBe(5);
    }
  });

  test('solveEvent with-miss and fail: help counts as a miss, finishing always opens a chest', async ({ game, page }) => {
    test.setTimeout(120_000);
    await game.open();
    await seedKnownWords(game);
    for (const [kind, mode] of [['crossword', 'with-miss'], ['letter-chest', 'fail'], ['secret-word', 'fail']] as const) {
      await game.setState((st) => { st.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [] }; });
      const before = await game.state();
      await page.evaluate(([k]) => (window as any).__hgram.startEvent(k), [kind] as const);
      await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', kind);
      await expect.poll(() => page.evaluate(([m]) => (window as any).__hgram.solveEvent(m), [mode] as const)).toBeTruthy();
      await expect(page.locator(tid('event-chest-open'))).toBeVisible({ timeout: 20_000 });
      await page.locator(tid('event-chest-open')).click();
      await expect(page.locator(tid('event-chest-help'))).toBeVisible();
      await page.locator(tid('event-chest-done')).click();
      await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
      const after = await game.state();
      expect(after.night.pendingMisses.length + after.night.mobs.length, `${kind}/${mode}: something comes back at night`).toBeGreaterThan(0);
      if (kind === 'secret-word') expect(inv(after, 'emerald'), 'even an unsolved secret word gives the emerald (ADR-0042)').toBe(inv(before, 'emerald') + 1);
      else expect(inv(after, 'emerald') - inv(before, 'emerald')).toBe(1);
      expect(after.hearts, 'hearts are never at stake').toBe(5);
    }
  });
});

void knownProgress; void openEvent;

// A full 1.7 h run once lost 14 min of wall clock to host sleep mid-test (passes alone). One retry absorbs that.
test.describe('parents guide', () => {
  test.describe.configure({ retries: 1 });

test('parents guide explains the special events and stays Hebrew only', async ({ game, page }) => {
  await game.open();
  await game.go('parent-guide');
  const text = (await page.locator('#ui').innerText());
  expect(text).toContain('אירועים מיוחדים');
  expect(text).toContain('מפת אוצר');
  expect(text).toContain('לבבות אף פעם לא נלקחים');
  expect(await latinLeaks(page)).toEqual([]);
});
});
