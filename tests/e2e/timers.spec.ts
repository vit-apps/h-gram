/**
 * E2 timers (ADR-0047, gameplay §4): the fuse on bosses, boss warm-ups and fast night creatures, on BOTH islands,
 * driven with the manual game clock (?fakeclock=1) so a 45 s fuse runs out in milliseconds.
 *
 * What a child or parent would notice if it broke (plan Review Focus #4):
 *  - a timeout is one regular miss: exactly one heart, the answer is shown, the item comes back at night
 *  - the fuse never burns while the page is hidden or during the 0.6 s wrong-digit shake
 *  - the first night is never timed, a normal creature is never timed, mining/recovery/quest/crafting/events never
 *  - the limit never drops below the key's floor (+2 s comfort), and it relaxes after a timeout or a timed miss
 *  - the parents' switch turns every fuse and every "fast" creature off
 */
import type { Page } from '@playwright/test';
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { REGISTRY, passGate, createListViaUi } from './helpers';
import { addOffer, openEvent, seedKnownWords } from './events-helpers';
import { biomeLevelIds, mathRef, MATH } from './math-helpers';
import { floorMs, initialLimitMs, limitBaseMs } from '../../src/core/timer';
import type { MathExerciseSpec } from '../../src/core/types';

// ───────────── helpers ─────────────

const FAKE = { fakeclock: true } as const;
const OPEN_MATH_FUSE = { context: 'boss', timed: true } as const;

/** Every built-in meadow item known at level 3: the word boss is ready (as screens.spec does). */
async function readyWordBoss(game: Game): Promise<void> {
  const now = Date.now();
  const progress: Record<string, unknown> = {};
  for (const it of REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin')) {
    progress[it.id] = { level: 3, box: 3, due: now + 3e9, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: now };
  }
  await game.page.evaluate(([p]) => { (window as any).__hgram.setState({ progress: p, hearts: 5 }); }, [progress] as const);
}

/** Seed one key of the adaptation state. */
async function seedTimer(game: Game, key: string, t: { factor: number; ratios?: number[]; timeoutsInRow?: number }): Promise<void> {
  await game.page.evaluate(([k, v]) => {
    const hg = (window as any).__hgram;
    hg.setState({ timers: { ...hg.state().timers, [k as string]: v } });
  }, [key, { ratios: [], timeoutsInRow: 0, ...t }] as const);
}

/** The fuse of a hear-type exercise is held until the first playback ends: wait until it burns. */
async function waitBurning(game: Game): Promise<void> {
  await game.waitFuse();
  await expect.poll(async () => (await game.fuse())?.paused, { timeout: 10_000 }).toBe(false);
}

/** The overlay that is on screen now (the one before it may still be fading out for 200 ms). */
const live = (page: Page, id: string) => page.locator(`${tid('exercise')}:not(.ex-out) ${tid(id)}`);

async function hearts(game: Game): Promise<number> {
  return (await game.state()).hearts;
}

/** The page reports itself hidden (a call, the app switcher, another tab) and fires visibilitychange. */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((hide) => {
    if (hide) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    } else {
      delete (document as any).visibilityState;
      delete (document as any).hidden;
    }
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

/** The spec of a ref with the generous fresh limit (what a first-time fuse must show). */
const specOf = (itemId: string, step: string, seed: number): MathExerciseSpec =>
  MATH.generate(mathRef(itemId as any, { step: step as any, seed }));

// ───────────── math: a timeout is one regular miss ─────────────

test.describe('math island: timeouts (fake clock)', () => {
  // A full 1.7 h run once lost 14 min of wall clock to host sleep mid-test (passes 3/3 alone). One retry absorbs that.
  test.describe.configure({ retries: 1 });
  test.beforeEach(async ({ game }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.setState((st) => { st.hearts = 5; });
  });

  test('a boss exercise burns a fuse; a timeout costs exactly one heart, shows the answer, and the miss comes back at night', async ({ game, page }) => {
    const errs = trackErrors(page);
    const ref = mathRef('m-add.2', { step: 'plain', seed: 3 });
    const spec = specOf('m-add.2', 'plain', 3);
    await game.openMath(ref, OPEN_MATH_FUSE);
    const fuse = await game.waitFuse();
    expect(fuse.key).toBe('vertical-add');
    // a fresh key gets the full generous limit: the initial limit of the spec, never under the 45 s minimum
    expect(fuse.limitMs).toBe(initialLimitMs(spec));
    expect(fuse.limitMs).toBeGreaterThanOrEqual(45_000);
    expect(fuse.expired).toBe(false);
    expect(fuse.paused).toBe(false);
    await expect(page.locator(tid('exercise-fuse'))).toBeVisible();
    // no countdown number anywhere near the fuse (it is a picture)
    expect(await page.locator(tid('exercise-fuse')).innerText()).not.toMatch(/\d/);

    await game.advanceClock(fuse.limitMs - 1000, { step: 1000 });
    expect((await game.fuse())!.expired).toBe(false);
    expect(await hearts(game)).toBe(5);
    await game.advanceClock(1001, { step: 1001 });

    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    expect(await page.locator(tid('exercise-expected')).getAttribute('data-expected')).toContain(String((spec as any).answer));
    expect(await hearts(game)).toBe(4);
    await game.finishExercise(false);
    expect(await hearts(game)).toBe(4); // still exactly one

    const out = await game.mathOutcome();
    expect(out.timedOut).toBe(true);
    expect(out.correct).toBe(false);
    expect(out.timeMs).toBe(fuse.limitMs);
    const st = await game.state();
    expect(st.night.pendingMisses, 'the miss waits for tonight on the math island').toContain('m-add.2');
    expect(st.progress['m-add.2'].wrong).toBe(1);
    expect(errs.errors).toEqual([]);
  });

  test('a timeout relaxes the key (x1.3); two in a row put it back to the generous start', async ({ game, page }) => {
    await seedTimer(game, 'vertical-add', { factor: 2, ratios: [1, 1, 1, 1, 1] });
    const spec = specOf('m-add.1', 'plain', 3);
    const expectLimit = (factor: number) => Math.round(Math.min(initialLimitMs(spec), Math.max(floorMs('vertical-add'), factor * limitBaseMs(spec))));

    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    const f1 = await game.waitFuse();
    expect(f1.limitMs, 'factor 2.0 shortens the fuse').toBe(expectLimit(2));
    expect(f1.limitMs).toBeLessThan(initialLimitMs(spec));
    expect(await game.expireFuse()).toBe(true);
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await game.finishExercise(false);
    let t = (await game.timers())['vertical-add']!;
    expect(t.factor).toBeCloseTo(2.6, 5);
    expect(t.timeoutsInRow).toBe(1);

    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    const f2 = await game.waitFuse();
    expect(f2.limitMs, 'the next fuse is longer').toBe(expectLimit(2.6));
    expect(f2.limitMs).toBeGreaterThan(f1.limitMs);
    expect(await game.expireFuse()).toBe(true);
    await game.finishExercise(false);
    t = (await game.timers())['vertical-add']!;
    expect(t.factor).toBe(3);
    expect(t.timeoutsInRow).toBe(2);
    expect(await hearts(game)).toBe(3);
  });

  test('a wrong answer in a timed fight (not a timeout) relaxes x1.1 and does not count as a timeout', async ({ game, page }) => {
    await seedTimer(game, 'vertical-add', { factor: 2, ratios: [1, 1, 1, 1, 1] });
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    await game.waitFuse();
    await game.tapUntilMiss();
    await expect(page.locator(tid('timeout-note'))).toHaveCount(0);
    await game.finishExercise(false);
    const out = await game.mathOutcome();
    expect(out.timedOut).toBe(false);
    expect(out.correct).toBe(false);
    const t = (await game.timers())['vertical-add']!;
    expect(t.factor).toBeCloseTo(2.2, 5);
    expect(t.timeoutsInRow).toBe(0);
    expect(await hearts(game)).toBe(4);
  });

  test('a correct timed answer adds a sample, resets the timeout streak and shrinks the fuse slowly after 5 samples', async ({ game }) => {
    await seedTimer(game, 'vertical-add', { factor: 3, ratios: [0.5, 0.5, 0.5, 0.5], timeoutsInRow: 1 });
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    await game.waitFuse();
    await game.advanceClock(4000, { step: 1000 });
    await game.tapSolution();
    await game.overlayGone();
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    expect(out.timeMs).toBeGreaterThanOrEqual(4000);
    const t = (await game.timers())['vertical-add']!;
    expect(t.ratios).toHaveLength(5);
    expect(t.timeoutsInRow).toBe(0);
    expect(t.factor, '5 samples exist: one slow step of x0.95, never a jump').toBeCloseTo(2.85, 5);
    expect(await hearts(game)).toBe(5);
  });

  test('before 5 samples the limit does not shrink', async ({ game }) => {
    await seedTimer(game, 'vertical-add', { factor: 3, ratios: [0.5, 0.5, 0.5] });
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    await game.waitFuse();
    await game.tapSolution();
    await game.overlayGone();
    const t = (await game.timers())['vertical-add']!;
    expect(t.ratios).toHaveLength(4);
    expect(t.factor).toBe(3);
  });

  test('an untimed mining answer still teaches the timer (a sample), but never starts a fuse', async ({ game }) => {
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context: 'mining', timed: true });
    expect(await game.fuse()).toBeNull();
    await game.advanceClock(5000, { step: 1000 });
    await game.tapSolution();
    await game.overlayGone();
    const t = (await game.timers())['vertical-add']!;
    expect(t.ratios).toHaveLength(1);
    expect(t.factor).toBe(3);
  });

  test('recovery (golden apple) exercises give no timer sample', async ({ game }) => {
    await game.openMath(mathRef('m-add.2', { step: 'guided', seed: 5, variant: 'recovery' }), { context: 'recovery', timed: true });
    expect(await game.fuse()).toBeNull();
    await game.tapSolution();
    await game.overlayGone();
    expect((await game.timers())['vertical-add']?.ratios ?? []).toHaveLength(0);
  });

  test('the limit never drops below the key floor (+2 s comfort for short floors), for a fact and a vertical sum', async ({ game }) => {
    await seedTimer(game, 'fact', { factor: 0.2, ratios: [0.1, 0.1, 0.1, 0.1, 0.1] });
    await seedTimer(game, 'vertical-add', { factor: 0.2, ratios: [0.1, 0.1, 0.1, 0.1, 0.1] });
    await game.openMath(mathRef('f-3x7', { step: 'fact-type', seed: 2 }), OPEN_MATH_FUSE);
    const fact = await game.waitFuse();
    expect(fact.key).toBe('fact');
    expect(fact.limitMs, 'a fact never gets under 6 s + 2 s comfort').toBeGreaterThanOrEqual(8000);
    await game.answer(true);
    await game.overlayGone();

    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    const add = await game.waitFuse();
    expect(add.limitMs).toBeGreaterThanOrEqual(20_000);
    await game.answer(true);
    await game.overlayGone();
  });

  test('every math key has its own fuse key (fact, column, tower, compare, well)', async ({ game }) => {
    const cases: [string, string, string][] = [
      ['f-3x7', 'fact-type', 'fact'], ['m-add.1', 'plain', 'vertical-add'], ['m-sub.1', 'plain', 'vertical-sub'],
      ['m-mul.1', 'plain', 'vertical-mul'], ['m-cmp.1', 'plain', 'frac-compare'], ['m-fadd.1', 'plain', 'frac-add'],
    ];
    for (const [id, step, key] of cases) {
      await game.openMath(mathRef(id as any, { step: step as any, seed: 3 }), OPEN_MATH_FUSE);
      const f = await game.waitFuse();
      expect(f.key, id).toBe(key);
      expect(f.limitMs, id).toBeGreaterThan(0);
      await game.answer(true);
      await game.overlayGone();
    }
  });

  test('the fuse pauses while the page is hidden and burns on when it is back', async ({ game, page }) => {
    await game.openMath(mathRef('m-add.2', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    await game.waitFuse();
    await game.advanceClock(3000, { step: 500 });
    const before = (await game.fuse())!;
    expect(before.elapsedMs).toBeGreaterThanOrEqual(2900);
    expect(before.paused).toBe(false);

    await setHidden(page, true);
    expect((await game.fuse())!.paused).toBe(true);
    await game.advanceClock(before.limitMs * 2, { step: 5000 }); // a long time in the app switcher
    const hidden = (await game.fuse())!;
    expect(hidden.expired, 'a hidden page never times out').toBe(false);
    expect(hidden.elapsedMs).toBeLessThan(before.elapsedMs + 100);
    expect(await hearts(game)).toBe(5);

    await setHidden(page, false);
    expect((await game.fuse())!.paused).toBe(false);
    await game.advanceClock(2000, { step: 500 });
    const back = (await game.fuse())!;
    expect(back.elapsedMs).toBeGreaterThanOrEqual(hidden.elapsedMs + 1900);
    expect(back.expired).toBe(false);
    await game.answer(true);
    await game.overlayGone();
  });

  test('a wrong digit holds the fuse for 0.6 s (the shake), then it burns on', async ({ game }) => {
    await game.openMath(mathRef('m-add.2', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    await game.waitFuse();
    await game.advanceClock(2000, { step: 500 });
    const tap = await game.tapWrong();
    expect(tap, 'the game offers a wrong tap').not.toBeNull();
    const held = (await game.fuse())!;
    expect(held.paused, 'held right after a wrong digit').toBe(true);

    await game.advanceClock(500, { step: 100 });
    const mid = (await game.fuse())!;
    expect(mid.paused).toBe(true);
    expect(mid.elapsedMs, 'no time passes during the shake').toBeLessThan(held.elapsedMs + 50);

    await game.advanceClock(200, { step: 50 });
    const after = (await game.fuse())!;
    expect(after.paused, 'released after 600 ms').toBe(false);

    await game.advanceClock(1000, { step: 250 });
    const running = (await game.fuse())!;
    expect(running.elapsedMs).toBeGreaterThanOrEqual(after.elapsedMs + 950);
    // one wrong digit is still a correct exercise
    await game.tapSolution({ requery: true });
    await game.overlayGone();
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('a timeout while a hearts-free warm-up costs no heart (hearts are not at stake)', async ({ game, page }) => {
    await game.openMath(mathRef('f-2x5', { step: 'fact-type', seed: 3 }), { context: 'warmup', timed: true });
    const f = await game.waitFuse();
    expect(f.key).toBe('fact');
    await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
    expect(await game.expireFuse()).toBe(true);
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await expect(page.locator(tid('heart-lost-note'))).toHaveCount(0);
    await game.finishExercise(false);
    expect(await hearts(game)).toBe(5);
    expect((await game.mathOutcome()).timedOut).toBe(true);
    // the miss is still recorded: tonight's creature
    expect((await game.state()).night.pendingMisses).toContain('f-2x5');
  });

  test('untimed contexts never get a fuse, even when asked: mining, quest, crafting, recovery', async ({ game }) => {
    for (const context of ['mining', 'quest', 'crafting', 'recovery']) {
      await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context, timed: true });
      expect(await game.fuse(), context).toBeNull();
      await game.answer(true);
      await game.overlayGone();
    }
  });
});

// ───────────── math boss through the real screens ─────────────

test('math boss: warm-up facts and the six exercises are all on a fuse; a spark absorbs one timeout, the next costs a heart', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open(FAKE);
  await game.switchIsland('math');
  await game.learnMath(biomeLevelIds('quarry'));
  await game.setState((st) => { st.hearts = 5; });
  await game.go('math-boss');
  await expect(page.locator(tid('boss-fuse-hint'))).toBeVisible();
  await expect(page.locator(tid('boss-fight'))).toBeEnabled();
  await page.locator(tid('boss-fight')).tap();

  // warm-up 1: a fact on a fuse, no hearts at stake: let it burn out
  const spec1 = await game.waitExercise();
  expect(spec1.game).toBe('fact');
  expect((await game.waitFuse()).key).toBe('fact');
  await expect(page.locator(tid('no-hearts-chip'))).toBeVisible();
  expect(await game.expireFuse()).toBe(true);
  await expect(page.locator(tid('timeout-note'))).toBeVisible();
  await game.finishExercise(false);
  expect(await hearts(game), 'a warm-up timeout costs nothing').toBe(5);

  // warm-up 2: answered with real taps: one spark
  const spec2 = await game.waitExercise();
  expect(spec2.game).toBe('fact');
  await game.waitFuse();
  await game.tapSolution();
  await game.overlayGone();
  await expect(page.locator(tid('warmup-sparks'))).toHaveAttribute('data-sparks', '1');
  await page.locator(tid('fight-go')).tap();

  // fight 1: timed; the spark absorbs the heart of the first timeout
  const f1 = await game.waitExercise();
  expect(f1.game).toBeTruthy();
  expect(await game.waitFuse()).toMatchObject({ expired: false });
  expect(await game.expireFuse()).toBe(true);
  await expect(live(page, 'spark-note')).toBeVisible();
  await expect(live(page, 'heart-lost-note')).toHaveCount(0);
  await live(page, 'exercise-continue').tap();
  expect(await hearts(game), 'the spark took the heart').toBe(5);

  // fight 2: timed; no spark left: exactly one heart
  await game.waitExercise();
  await game.waitFuse();
  expect(await game.expireFuse()).toBe(true);
  await expect(live(page, 'heart-lost-note')).toBeVisible();
  await live(page, 'exercise-continue').tap();
  expect(await hearts(game)).toBe(4);

  // fight 3: every fight exercise has its own fuse
  await game.waitExercise();
  expect((await game.waitFuse()).expired).toBe(false);
});

test('math boss with the timers switched off: no fuse in the warm-ups nor in the fight, no hint on the boss screen', async ({ game, page }) => {
  test.setTimeout(90_000);
  await game.open(FAKE);
  await game.switchIsland('math');
  await game.learnMath(biomeLevelIds('quarry'));
  await game.setState((st) => { st.hearts = 5; st.settings.timers = false; });
  await game.go('math-boss');
  await expect(page.locator(tid('boss-fuse-hint'))).toHaveCount(0);
  await page.locator(tid('boss-fight')).tap();
  await game.waitExercise();
  expect(await game.fuse()).toBeNull();
  await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  await game.answer(true);
  await game.overlayGone();
  await game.waitExercise();
  expect(await game.fuse()).toBeNull();
  await game.answer(true);
  await game.overlayGone();
  await page.locator(tid('fight-go')).tap();
  await game.waitExercise();
  expect(await game.fuse(), 'a boss fight exercise').toBeNull();
  await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
});

// ───────────── the word island ─────────────

test.describe('word island: bosses and fast creatures are timed (the one intended word-island change)', () => {
  test('a word boss exercise burns a fuse; a timeout is a regular miss with exactly one heart', async ({ game, page }) => {
    test.setTimeout(90_000);
    await game.open(FAKE);
    await readyWordBoss(game);
    await game.go('boss');
    await expect(page.locator(tid('boss-fuse-hint'))).toBeVisible();
    await page.locator(tid('boss-fight')).tap();
    const spec = await game.waitExercise();
    expect(spec.type, 'a word exercise').toBeTruthy();
    expect(spec.game).toBeUndefined();
    await waitBurning(game);
    const fuse = (await game.fuse())!;
    expect(fuse.key).toBe(spec.type);
    expect(fuse.limitMs).toBeGreaterThanOrEqual(40_000);
    expect(await hearts(game)).toBe(5);

    expect(await game.expireFuse()).toBe(true);
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    expect(await hearts(game)).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    await game.overlayGone();
    expect(await hearts(game), 'still exactly one heart').toBe(4);
    const t = (await game.timers())[spec.type as 'hear-type'];
    expect(t?.timeoutsInRow).toBe(1);
    // the fight goes on: the next exercise has its own fuse
    await game.waitExercise();
    await game.waitFuse();
  });

  test('a word boss exercise answered in time is a hit, the fuse is stopped and no heart is lost', async ({ game, page }) => {
    test.setTimeout(90_000);
    await game.open(FAKE);
    await readyWordBoss(game);
    await game.go('boss');
    await page.locator(tid('boss-fight')).tap();
    await game.waitExercise();
    await waitBurning(game);
    await game.advanceClock(3000, { step: 500 });
    await game.answer(true);
    await game.overlayGone();
    expect(await hearts(game)).toBe(5);
    // the fight goes on with a new exercise and a new fuse
    await game.waitExercise();
    expect((await game.waitFuse()).elapsedMs).toBe(0);
  });

  test('the fuse of a hear-type exercise starts after the voice (pauses while it plays)', async ({ game, page }) => {
    await game.open(FAKE);
    await readyWordBoss(game);
    // a long word at level 5 asks hear-type
    const word = REGISTRY.all().find((i) => i.source === 'builtin' && i.kind === 'word' && i.text.length === 8)!;
    await game.setState((st) => { st.hearts = 5; });
    await page.evaluate(([id, now]) => {
      const hg = (window as any).__hgram;
      const st = hg.state();
      st.progress[id as string] = { level: 5, box: 2, due: (now as number) + 9e9, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: now };
      hg.setState({ progress: st.progress, night: { active: true, mobs: [id], lastNightDay: '2026-01-01', pendingMisses: [], fast: [id] } });
    }, [word.id, Date.now()] as const);
    await game.go('night');
    await page.locator(tid('mob-fight-0')).tap();
    const spec = await game.waitExercise();
    expect(spec.type).toBe('hear-type');
    await waitBurning(game); // the stub voice ends after ~20 ms: the fuse then burns
    expect((await game.spoken()).length).toBeGreaterThan(0);
    await game.advanceClock(1000, { step: 250 });
    expect((await game.fuse())!.elapsedMs).toBeGreaterThanOrEqual(900);
  });

  test('a fast creature has a fuse, a normal one has none; fast ones are marked in the list and on the island', async ({ game, page }) => {
    await game.open(FAKE);
    await game.setState((st) => { st.hearts = 5; });
    await game.forceNight(['w-door', 'w-bed', 'w-torch'], ['w-door']);
    await game.go('night');
    await expect(page.locator(tid('mob-card'))).toHaveCount(3);
    await expect(page.locator(`${tid('mob-card')}[data-fast="true"]`)).toHaveCount(1);
    await expect(page.locator(`${tid('mob-card')}[data-item="w-door"]`)).toHaveAttribute('data-fast', 'true');
    await expect(page.locator(tid('night-fast-note'))).toBeVisible();
    expect((await game.world()).fastMobs).toBe(1);

    // the normal one first: no fuse at all
    await page.locator(`${tid('mob-card')}[data-item="w-bed"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
    await game.answer(true);
    await game.overlayGone();

    // the fast one: a fuse, and a timeout is a miss that costs one heart and leaves the creature
    await page.locator(`${tid('mob-card')}[data-item="w-door"] [data-testid^="mob-fight-"]`).tap();
    const spec = await game.waitExercise();
    await waitBurning(game);
    expect((await game.fuse())!.key).toBe(spec.type);
    await expect(page.locator(tid('fast-mob-badge'))).toBeVisible();
    expect(await game.expireFuse()).toBe(true);
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    const st = await game.state();
    expect(st.hearts).toBe(4);
    expect(st.night.mobs).toContain('w-door');
    expect(st.night.fast).toContain('w-door');
  });

  test('beating a fast creature drops one more stack and the night keeps `fast` inside `mobs`', async ({ game, page }) => {
    await game.open(FAKE);
    await game.setState((st) => { st.hearts = 5; });
    await game.forceNight(['w-door', 'w-bed'], ['w-door']);
    await game.go('night');
    const before = (await game.state()).inventory;
    const total = (inv: Record<string, number>) => Object.values(inv).reduce((a, b) => a + b, 0);
    await page.locator(`${tid('mob-card')}[data-item="w-door"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    await game.answer(true);
    await game.overlayGone();
    await expect.poll(async () => (await game.state()).night.mobs).toEqual(['w-bed']);
    const st = await game.state();
    expect(st.night.fast).toEqual([]);
    // a fast win pays a mob drop plus the extra common stack: at least 2 items more than before
    expect(total(st.inventory) - total(before)).toBeGreaterThanOrEqual(2);
  });

  test('the first night is never timed: no creature is fast, nothing has a fuse', async ({ game, page }) => {
    await game.open(FAKE);
    const ids = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word').slice(0, 3).map((i) => i.id);
    await game.page.evaluate(([list, now]) => {
      const hg = (window as any).__hgram;
      const progress: Record<string, unknown> = {};
      for (const id of list as string[]) progress[id] = { level: 3, box: 3, due: (now as number) + 9e9, streak: 0, seen: 4, correct: 3, wrong: 1, lastSeen: now };
      hg.setState({ progress, hearts: 5, night: { active: false, mobs: [], lastNightDay: null, pendingMisses: list, fast: [] } });
    }, [ids, Date.now()] as const);
    await game.go('map');
    await game.go('world');
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    const st = await game.state();
    expect(st.night.active).toBe(true);
    expect(st.night.mobs).toHaveLength(3);
    expect(st.night.fast, 'the child meets mobs before the fuse').toEqual([]);
    expect((await game.world()).fastMobs).toBe(0);
    await game.go('night');
    await expect(page.locator(`${tid('mob-card')}[data-fast="true"]`)).toHaveCount(0);
    await page.locator(tid('mob-fight-0')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
  });

  test('a later night (3+ mobs, levels known) marks at least one and at most two fast creatures', async ({ game, page }) => {
    await game.open(FAKE);
    const ids = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin' && i.kind === 'word').slice(0, 5).map((i) => i.id);
    await game.page.evaluate(([list, now]) => {
      const hg = (window as any).__hgram;
      const progress: Record<string, unknown> = {};
      for (const id of list as string[]) progress[id] = { level: 2, box: 2, due: (now as number) + 9e9, streak: 0, seen: 4, correct: 3, wrong: 1, lastSeen: now };
      hg.setState({ progress, hearts: 5, night: { active: false, mobs: [], lastNightDay: '2026-01-01', pendingMisses: list, fast: [] } });
    }, [ids, Date.now()] as const);
    await game.go('map');
    await game.go('world');
    await expect(page.locator(tid('night-banner'))).toBeVisible();
    const st = await game.state();
    expect(st.night.mobs).toHaveLength(5);
    expect(st.night.fast.length).toBeGreaterThanOrEqual(1);
    expect(st.night.fast.length).toBeLessThanOrEqual(2);
    for (const id of st.night.fast) expect(st.night.mobs).toContain(id);
    expect((await game.world()).fastMobs).toBe(st.night.fast.length);
    await game.go('night');
    await expect(page.locator(`${tid('mob-card')}[data-fast="true"]`)).toHaveCount(st.night.fast.length);
  });
});

// ───────────── fast creatures on the math island ─────────────

test.describe('math island: fast creatures', () => {
  test('a fast math creature has a fuse (timeout = one heart, it stays); a normal one has none; the badges are digits and signs', async ({ game, page }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.learnMath(['m-add.1', 'f-2x5', 'm-sub.1'], 1);
    await game.setState((st) => { st.hearts = 5; });
    await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['f-2x5']);
    const w = await game.world();
    expect(w.island).toBe('math');
    expect(w.fastMobs).toBe(1);
    await game.go('night');
    await expect(page.locator(tid('mob-card'))).toHaveCount(3);
    for (const b of await page.locator(tid('mob-badge')).allTextContents()) expect(b).toMatch(/^[0-9×+−<½]+$/);
    await expect(page.locator(`${tid('mob-card')}[data-item="f-2x5"]`)).toHaveAttribute('data-fast', 'true');

    await page.locator(`${tid('mob-card')}[data-item="m-add.1"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.overlayGone();

    await page.locator(`${tid('mob-card')}[data-item="f-2x5"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    const fuse = await game.waitFuse();
    expect(fuse.key).toBe('fact');
    await expect(page.locator(tid('fast-mob-badge'))).toBeVisible();
    expect(await game.expireFuse()).toBe(true);
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.dismissAppleIfAny();
    await game.overlayGone();
    const st = await game.state();
    expect(st.hearts).toBe(4);
    expect(st.night.mobs).toContain('f-2x5');
  });

  test('a fast math creature reloads to the same exercise and the same fast marks', async ({ game }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.learnMath(['m-add.1', 'f-2x5', 'm-sub.1'], 1);
    await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['m-add.1']);
    await game.page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen({ fakeclock: true });
    expect(await game.island()).toBe('math');
    const st = await game.state();
    expect(st.night.fast).toEqual(['m-add.1']);
    expect((await game.world()).fastMobs).toBe(1);
  });
});

// ───────────── the parents' switch ─────────────

test.describe('the timer switch (parents)', () => {
  test('timers off: no fuse on a word boss, a fast creature or a math boss exercise; fast creatures are not marked', async ({ game, page }) => {
    test.setTimeout(120_000);
    await game.open(FAKE);
    // switch it off the way a parent does: gate, settings, the switch
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-settings');
    const sw = page.locator(tid('setting-timers'));
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.tap();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    expect((await game.state()).settings.timers).toBe(false);
    await game.go('world');

    // a night with a "fast" mark: the mark is ignored, nothing is fast
    await game.setState((st) => { st.hearts = 5; });
    await game.forceNight(['w-door', 'w-bed', 'w-torch'], ['w-door']);
    expect((await game.world()).fastMobs, 'creatures do not look fast with timers off').toBe(0);
    await game.go('night');
    await expect(page.locator(`${tid('mob-card')}[data-fast="true"]`)).toHaveCount(0);
    await expect(page.locator(tid('night-fast-note'))).toBeHidden();
    await page.locator(`${tid('mob-card')}[data-item="w-door"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
    await game.answer(true);
    await game.overlayGone();

    // the word boss (the night is over: a boss needs no creature waiting)
    await game.setState((st) => { st.night = { active: false, mobs: [], lastNightDay: '2026-01-01', pendingMisses: [], fast: [] }; });
    await readyWordBoss(game);
    await game.go('boss');
    await expect(page.locator(tid('boss-fuse-hint'))).toHaveCount(0);
    await page.locator(tid('boss-fight')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
    // leave the fight (the setting must survive a reload)
    await game.page.evaluate(() => (window as any).__hgram.flush());
    await game.reopen(FAKE);
    expect((await game.state()).settings.timers).toBe(false);

    // the math island too: boss context, warm-up context, a fast math creature
    await game.switchIsland('math');
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), OPEN_MATH_FUSE);
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.overlayGone();
    await game.openMath(mathRef('f-2x5', { step: 'fact-type', seed: 3 }), { context: 'warmup', timed: true });
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.overlayGone();
    await game.learnMath(['m-add.1', 'm-sub.1', 'f-2x5'], 1);
    await game.forceNight(['m-add.1', 'm-sub.1', 'f-2x5'], ['f-2x5']);
    expect((await game.world()).fastMobs).toBe(0);
    // no timeouts: a long wait changes nothing
    await game.go('night');
    await page.locator(`${tid('mob-card')}[data-item="f-2x5"] [data-testid^="mob-fight-"]`).tap();
    await game.waitExercise();
    await game.advanceClock(600_000, { step: 60_000 });
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    expect(await hearts(game)).toBe(5);
  });

  test('turning the switch back on lights the fuse again and fast creatures are marked again', async ({ game, page }) => {
    await game.open(FAKE);
    await game.setState((st) => { st.settings.timers = false; st.hearts = 5; });
    await game.forceNight(['w-door', 'w-bed'], ['w-door']);
    expect((await game.world()).fastMobs).toBe(0);
    await passGate(game);
    await page.locator(tid('home-settings')).tap();
    const sw = page.locator(tid('setting-timers'));
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.tap();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    expect((await game.state()).settings.timers).toBe(true);
    await game.go('world');
    await game.forceNight(['w-door', 'w-bed'], ['w-door']);
    expect((await game.world()).fastMobs).toBe(1);
  });

  test('adaptation samples keep being collected while the timers are off', async ({ game }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.setState((st) => { st.settings.timers = false; });
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context: 'mining' });
    await game.advanceClock(7000, { step: 1000 });
    await game.tapSolution();
    await game.overlayGone();
    expect((await game.timers())['vertical-add']!.ratios).toHaveLength(1);
  });
});

// ───────────── untimed encounters on the real screens (both islands) ─────────────

test.describe('mining, recovery, quest, crafting and events never have a fuse', () => {
  test('word island: mining round', async ({ game, page }) => {
    await game.open(FAKE);
    await page.locator(tid('btn-mining')).tap();
    for (let i = 0; i < 2; i++) {
      await game.waitExercise();
      expect(await game.fuse()).toBeNull();
      await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
      await game.answer(true);
      await game.overlayGone();
    }
  });

  test('math island: mining round', async ({ game, page }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await page.locator(tid('btn-mining')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
    for (let i = 0; i < 3; i++) {
      const spec = await game.waitExercise();
      expect(spec.game).toBeTruthy();
      expect(await game.fuse()).toBeNull();
      await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
      await game.answer(true);
      await game.overlayGone();
    }
  });

  test('word island: recovery at 0 hearts', async ({ game, page }) => {
    await game.open(FAKE);
    await game.setState((st) => { st.hearts = 0; });
    await game.go('recovery');
    await page.locator(tid('recovery-start')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  });

  test('math island: recovery at 0 hearts', async ({ game, page }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.setState((st) => { st.hearts = 0; });
    await game.go('recovery');
    await page.locator(tid('recovery-start')).tap();
    const spec = await game.waitExercise();
    expect(spec.game, 'a math exercise on the math island').toBeTruthy();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  });

  test('word island: a parent-list quest', async ({ game, page }) => {
    await game.open(FAKE);
    await createListViaUi(game, 'מילים לשבוע', 'שולחן\nכיסא\nמחברת\nעיפרון\nתיק\nמורה\nחבר\nספר');
    await game.go('world');
    await page.locator(tid('quest-banner')).click({ force: true });
    await page.locator(tid('quest-accept')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  });

  test('word island: crafting', async ({ game, page }) => {
    await game.open(FAKE);
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    await game.waitExercise();
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  });

  test('math island: crafting asks one fact, untimed', async ({ game, page }) => {
    await game.open(FAKE);
    await game.switchIsland('math');
    await game.setState((st) => { st.inventory.wood = 3; });
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).tap();
    const spec = await game.waitExercise();
    expect(spec.game).toBe('fact');
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
  });

  test('word island: an event screen has no fuse', async ({ game, page }) => {
    await game.open(FAKE);
    await seedKnownWords(game);
    await addOffer(game, 'letter-chest', 'daily', 4242);
    await openEvent(game, 'daily');
    expect(await game.fuse()).toBeNull();
    await expect(page.locator(tid('exercise-fuse'))).toHaveCount(0);
    await expect(page.locator('#ui .fuse')).toHaveCount(0);
  });
});

