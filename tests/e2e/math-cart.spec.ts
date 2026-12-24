/**
 * מסילת הקרונות (cart: multiplication facts), E1. Three forms (choose / type / missing), one try each, the streak that
 * speeds the cart up, the brake on a miss, and the 6-fact minecart ride that the math island's glowing rock starts.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { mathRef } from './math-helpers';
import { tapCell } from './world-helpers';
import type { FactSpec, FactStep } from '../../src/core/types';

async function onMath(game: Game, o: { fakeclock?: boolean } = {}): Promise<void> {
  await game.open({ fakeclock: o.fakeclock });
  await game.switchIsland('math');
}

const factSpec = (s: unknown): FactSpec => s as FactSpec;
const FORMS: { step: FactStep; form: 'choose' | 'type' | 'missing' }[] = [
  { step: 'fact-choose', form: 'choose' },
  { step: 'fact-type', form: 'type' },
  { step: 'fact-missing', form: 'missing' },
];

const speedOf = (g: Game) => g.page.locator(tid('cart')).getAttribute('data-speed');

/** A fact exercise whose product has two digits (so a leading zero can be typed) and whose factors differ. */
const REF = (step: FactStep, seed = 3) => mathRef('f-7x8', { step, seed });

test.describe('every form, by hook and by real taps', () => {
  for (const { step, form } of FORMS) {
    for (const how of ['hook', 'taps'] as const) {
      test(`${step} via ${how}: a right answer is correct and saved`, async ({ game, page }) => {
        const t = trackErrors(page);
        await onMath(game);
        const before = await game.state();
        const spec = factSpec(await game.openMath(REF(step)));
        expect(spec.form).toBe(form);
        expect(spec.product).toBe(56);
        await expect(page.locator(tid('cart'))).toBeVisible();
        await expect(page.locator(tid('cart-eq'))).toHaveAttribute('dir', 'ltr');
        if (how === 'taps') await game.tapSolution();
        else expect(await game.answer(true)).toBe(true);
        await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
        const out = await game.mathOutcome();
        expect(out).toMatchObject({ correct: true, timedOut: false, wrongEntries: 0 });
        const st = await game.state();
        expect(st.stats.totalExercises).toBe(before.stats.totalExercises + 1);
        expect(st.progress['f-7x8']).toMatchObject({ seen: 1, correct: 1 });
        expect(st.hearts).toBe(5);
        expect(t.errors).toEqual([]);
      });

      test(`${step} via ${how}: a wrong answer is a miss at once (one try), one heart, the item comes back at night`, async ({ game, page }) => {
        await onMath(game);
        const spec = factSpec(await game.openMath(REF(step)));
        if (how === 'taps') await game.tapUntilMiss();
        else expect(await game.answer(false)).toBe(true);
        await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
        await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', String(spec.answer));
        await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
        expect((await game.state()).hearts).toBe(4);
        await page.locator(tid('exercise-continue')).tap();
        const out = await game.mathOutcome();
        expect(out.correct).toBe(false);
        await game.overlayGone();
        const st = await game.state();
        expect(st.hearts).toBe(4);
        expect(st.night.pendingMisses).toContain('f-7x8');
        expect(st.progress['f-7x8']).toMatchObject({ seen: 1, correct: 0, wrong: 1 });
      });
    }
  }
});

test.describe('choose: three big blocks, no keypad', () => {
  test('3 distinct positive options, exactly one is the product; the keypad is not shown', async ({ game, page }) => {
    await onMath(game);
    const spec = factSpec(await game.openMath(REF('fact-choose')));
    const opts = page.locator('[data-testid^="fact-opt-"]');
    await expect(opts).toHaveCount(3);
    const texts = await opts.allTextContents();
    expect(new Set(texts).size).toBe(3);
    expect(texts.map(Number).filter((n) => n === spec.answer)).toHaveLength(1);
    for (const n of texts.map(Number)) expect(n).toBeGreaterThan(0);
    await expect(page.locator(tid('mkey-5'))).toBeHidden();
    // big tap targets for small fingers
    for (let i = 0; i < 3; i++) {
      const b = (await page.locator(tid(`fact-opt-${i}`)).boundingBox())!;
      expect(b.width, `option ${i}`).toBeGreaterThanOrEqual(48);
      expect(b.height, `option ${i}`).toBeGreaterThanOrEqual(48);
    }
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-cart-choose.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('the wrong block turns red and the right one is shown; the miss ends the exercise', async ({ game, page }) => {
    await onMath(game);
    const spec = factSpec(await game.openMath(REF('fact-choose')));
    const wrong = await game.tapWrong();
    expect(wrong).not.toBeNull();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(`${tid(wrong!.testid)}.is-wrong`)).toHaveCount(1);
    const right = spec.options!.indexOf(spec.answer);
    await expect(page.locator(`${tid(`fact-opt-${right}`)}.is-answer`)).toHaveCount(1);
    await page.locator(tid('exercise-continue')).tap();
    await game.mathOutcome();
  });
});

test.describe('type and missing: the digit keypad', () => {
  test('typing shows the digits, ⌫ takes one back, ✔ with nothing typed uses no try', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(REF('fact-type'));
    const slot = page.locator(tid('cart-answer'));
    await expect(page.locator(tid('mkey-5'))).toBeVisible();
    await game.tapTestid('mkey-ok'); // nothing typed
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    expect(await game.currentExercise()).not.toBeNull();
    await game.tapTestid('mkey-5');
    await game.tapTestid('mkey-4');
    await expect(slot).toHaveAttribute('data-value', '54');
    await game.tapTestid('mkey-back');
    await expect(slot).toHaveAttribute('data-value', '5');
    await game.tapTestid('mkey-6');
    await game.tapTestid('mkey-ok');
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('a leading zero is the same number (056 = 56)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(REF('fact-type'));
    for (const k of ['0', '5', '6', 'ok']) await game.tapTestid(`mkey-${k}`);
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('missing: the hidden factor is the answer, the numbers stay in reading order left to right', async ({ game, page }) => {
    await onMath(game);
    const spec = factSpec(await game.openMath(REF('fact-missing')));
    expect(spec.hidden === 'a' || spec.hidden === 'b').toBe(true);
    const parts = await page.locator(`${tid('cart-eq')} .cart-part`).evaluateAll((els) => els.map((e) => ({ part: (e as HTMLElement).dataset.part, text: e.textContent!.trim(), x: e.getBoundingClientRect().x })));
    const order = parts.map((p) => p.part);
    expect(order).toEqual(['a', 'times', 'b', 'eq', 'product']);
    for (let i = 1; i < parts.length; i++) expect(parts[i]!.x, 'left to right').toBeGreaterThan(parts[i - 1]!.x);
    const hidden = parts.find((p) => p.part === spec.hidden)!;
    expect(hidden.text, 'the hidden factor shows no digits yet').toBe('');
    expect(parts.find((p) => p.part === 'product')!.text).toBe('56');
    // the number of the factor that stays is shown
    const shown = parts.find((p) => p.part === (spec.hidden === 'a' ? 'b' : 'a'))!;
    expect(shown.text).toBe(String(spec.hidden === 'a' ? spec.b : spec.a));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('both orders of the factors get practised (a × b and b × a)', async ({ game }) => {
    await onMath(game);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24 && seen.size < 2; seed++) {
      const spec = factSpec(await game.generateMath(REF('fact-type', seed)));
      seen.add(spec.a < spec.b ? 'small-first' : 'big-first');
    }
    expect([...seen].sort()).toEqual(['big-first', 'small-first']);
  });

  test('the typed answer holds at most 3 digits (no endless typing)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(REF('fact-type'));
    for (const k of ['1', '2', '3', '4', '5']) await game.tapTestid(`mkey-${k}`);
    await expect(page.locator(tid('cart-answer'))).toHaveAttribute('data-value', '123');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('the streak speeds the cart up; a miss brakes it (§7.2)', () => {
  test('speed steps 1.0 → 1.3 → 1.6 → 2.0 → 2.5 with five right answers in a row; the badge shows from ×2; the 5th jumps a gap', async ({ game, page }) => {
    await onMath(game);
    const expected = ['1.0', '1.3', '1.6', '2.0', '2.5'];
    for (let i = 0; i < 5; i++) {
      await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 20 + i }));
      expect(await speedOf(game), `speed when fact ${i + 1} starts`).toBe(expected[i]);
      if (i >= 2) {
        const badge = page.locator(tid('streak'));
        await expect(badge).toBeVisible();
        await expect(badge).toHaveAttribute('data-streak', String(i));
      }
      expect(await game.answer(true)).toBe(true);
      if (i === 4) await expect(page.locator('.cart.cart-jump'), 'the 5th right answer jumps a gap').toHaveCount(1);
      await game.mathOutcome();
      await game.overlayGone();
    }
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 30 }));
    expect(await speedOf(game), 'the last step holds').toBe('2.5');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('a miss brakes the cart to 1.0 at once and it never derails (no humiliation: the cart is still there)', async ({ game, page }) => {
    await onMath(game);
    for (let i = 0; i < 3; i++) {
      await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 40 + i }));
      expect(await game.answer(true)).toBe(true);
      await game.mathOutcome();
      await game.overlayGone();
    }
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 50 }));
    expect(await speedOf(game)).toBe('2.0');
    expect(await game.answer(false)).toBe(true);
    await expect(page.locator(tid('cart'))).toHaveAttribute('data-speed', '1.0');
    await expect(page.locator('.cart.cart-brake')).toHaveCount(1);
    await expect(page.locator(tid('cart'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    await game.mathOutcome();
    await game.overlayGone();
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 51 }));
    expect(await speedOf(game), 'the next fact starts slow again').toBe('1.0');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('the ride is a chain: after a long pause (13 s on the game clock) the next fact starts at 1.0 again', async ({ game }) => {
    await onMath(game, { fakeclock: true });
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 60 }));
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
    await game.overlayGone();
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 61 }));
    expect(await speedOf(game), 'chained').toBe('1.3');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
    await game.overlayGone();
    await game.advanceClock(13_000, { step: 1000 });
    await game.openMath(mathRef('f-3x4', { step: 'fact-choose', seed: 62 }));
    expect(await speedOf(game), 'the chain broke').toBe('1.0');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('the happy ending', () => {
  test('after the real tap on the right block the payoff stays on screen for a moment (not skipped by that same tap)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(REF('fact-choose'));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(500);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`), 'the tap that finished the exercise must not skip its celebration').toHaveCount(1);
    await game.mathOutcome();
  });
});

test.describe('the minecart ride: the glowing rock of the math island (§5.3)', () => {
  /** A rock on the math island, reached with a real tap: the figure walks there and the ring opens. */
  async function reachRock(game: Game, block: 'iron-ore' | 'coal-ore' = 'iron-ore') {
    const page = game.page;
    await onMath(game);
    // past the first round: until then the math goal chip stays on the quarry (goals.ts, gameplay §7.6 0:05)
    await game.setState((s) => { s.explore.tutorial = { walk: true, ring: true, skipped: true }; s.explore.miningRoundsDone = 1; });
    const ore = await page.evaluate((b) => (window as any).__hgram.spawnOre(b), block);
    expect(ore, 'a free spot for the rock').not.toBeNull();
    await expect.poll(async () => (await game.world()).ores).toBeGreaterThanOrEqual(1);
    await expect(page.locator(tid('goal-chip'))).toHaveAttribute('data-goal', 'ore');
    await tapCell(page, ore.x, ore.y, ore.z);
    await expect(page.locator(tid('action-ring'))).toBeVisible({ timeout: 15_000 });
    return ore;
  }

  const lootOf = async (game: Game, item: string): Promise<number> =>
    (await game.state()).explore.drops.filter((d: any) => d.item === item).reduce((n: number, d: any) => n + d.count, 0);

  test('the pickaxe on the rock starts a ride of 6 facts, untimed; all right = 3 iron + 1 for the perfect ride; the rock is gone', async ({ game, page }) => {
    const t = trackErrors(page);
    const ore = await reachRock(game);
    const blocks0 = (await game.world()).blocks;
    await page.locator(tid('ring-break')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-ride');
    // attached: the ride's first exercise opens at once, and the screen under it is hidden (styles.css, one layer at a time)
    await expect(page.locator(tid('ore-title'))).toBeAttached();
    const speeds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const spec = factSpec(await game.waitExercise());
      expect(spec.game).toBe('fact');
      await expect(page.locator(tid('exercise'))).toHaveAttribute('data-context', 'mining');
      expect(await game.fuse(), 'the ride is untimed').toBeNull();
      await expect(page.locator(tid('exercise-progress'))).toBeVisible();
      speeds.push((await speedOf(game))!);
      if (i === 0) await game.tapSolution(); // one by real taps
      else expect(await game.answer(true)).toBe(true);
      await game.overlayGone();
    }
    // the cart sped up along the ride
    expect(speeds[0]).toBe('1.0');
    expect(Number(speeds[5])).toBeGreaterThanOrEqual(2.0);
    for (let i = 1; i < speeds.length; i++) expect(Number(speeds[i]), `step ${i}`).toBeGreaterThanOrEqual(Number(speeds[i - 1]));
    await expect(page.locator(tid('mining-summary'))).toBeVisible();
    await expect(page.locator(tid('mining-score'))).toContainText('6');
    await expect(page.locator(tid('ride-perfect'))).toBeVisible();
    await expect(page.locator(tid('ore-result'))).toBeVisible();
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-ride-summary.png' });
    await page.locator(tid('mining-done')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    const st = await game.state();
    expect(st.explore.ores.some((o: any) => o.x === ore.x && o.z === ore.z), 'the rock is mined out').toBe(false);
    expect(await lootOf(game, 'iron'), 'ceil(6/2) = 3 units, +1 for 6/6').toBe(4);
    for (const d of st.explore.drops.filter((x: any) => x.item === 'iron')) expect([d.x, d.z], 'the loot spills where the rock stood').toEqual([ore.x, ore.z]);
    expect((await game.world()).blocks).toBeLessThan(blocks0 + 1);
    expect(st.stats.totalExercises).toBe(6);
    expect(t.errors).toEqual([]);
  });

  test('half right: ceil(3/2) = 2 units, no bonus; no hearts are lost for nothing: one per miss', async ({ game, page }) => {
    await reachRock(game);
    await page.locator(tid('ring-break')).tap();
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-ride');
    for (let i = 0; i < 6; i++) {
      const right = i % 2 === 0;
      await game.waitExercise();
      expect(await game.answer(right)).toBe(true);
      await game.finishExercise(right);
      if (!right) await game.dismissAppleIfAny();
    }
    await expect(page.locator(tid('mining-score'))).toContainText('3');
    await expect(page.locator(tid('ride-perfect'))).toHaveCount(0);
    await page.locator(tid('mining-done')).tap();
    expect(await lootOf(game, 'iron')).toBe(2);
    expect((await game.state()).hearts, 'three misses, three hearts').toBe(2);
  });

  test('five misses empty the hearts: the ride ends in the rest screen, and the rock waits for another day', async ({ game, page }) => {
    const ore = await reachRock(game);
    await page.locator(tid('ring-break')).tap();
    for (let i = 0; i < 5; i++) {
      if ((await page.locator('#ui').getAttribute('data-screen')) !== 'math-ride') break;
      await game.waitExercise();
      expect(await game.answer(false)).toBe(true);
      await game.finishExercise(false);
      await game.dismissAppleIfAny();
    }
    await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'recovery', { timeout: 10_000 });
    const st = await game.state();
    expect(st.hearts).toBe(0);
    expect(st.explore.ores.some((o: any) => o.x === ore.x && o.z === ore.z), 'the rock stays').toBe(true);
    expect(await lootOf(game, 'iron')).toBe(0);
  });
});
