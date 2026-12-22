/**
 * בניית המגדל (tower: vertical multiplication), E1. One floor per digit of the second factor, a grey placeholder zero
 * that is laid but never asked, the roof as the sum, carry blocks, and the same 2-wrong / 3-wrong rules as the column
 * game. Expected digits come from an independent oracle in this file (BigInt), never from the code under test.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { EDGE, pickMathRef } from './math-helpers';
import type { MathExerciseRef, MathStep, TowerSpec } from '../../src/core/types';

const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

async function onMath(game: Game): Promise<void> {
  await game.open();
  await game.switchIsland('math');
}

const towerSpec = (s: unknown): TowerSpec => s as TowerSpec;

function ref(item: 'm-mul.1' | 'm-mul.2' | 'm-mul.3' | 'm-mul.4', step: MathStep, where?: (s: TowerSpec) => boolean): MathExerciseRef {
  return pickMathRef({
    label: `${item} ${step}`, items: [item], steps: [step], seeds: 300,
    where: (s) => s.game === 'tower' && (!where || where(s)),
  }).ref;
}

/** The digits a child must enter, in order, from first principles: floor 0 ones-first, floor 1, then the roof. */
function oracleDigits(a: number, b: number): string[] {
  const rev = (n: bigint) => String(n).split('').reverse();
  const out: string[] = [];
  const bd = String(b).split('').reverse().map(Number);
  const floors = bd.map((d, i) => BigInt(a) * BigInt(d) * 1n); // the shift is a pre-laid zero, not an entry
  floors.forEach((f) => out.push(...rev(f)));
  if (bd.length > 1) out.push(...rev(BigInt(a) * BigInt(b)));
  return out;
}

const key = (d: string) => `mkey-${d}`;

test.describe('every level and step, by hook and by real taps', () => {
  for (const item of ['m-mul.1', 'm-mul.3'] as const) {
    for (const step of STEPS) {
      for (const how of ['hook', 'taps'] as const) {
        test(`${item} ${step} via ${how}: correct and saved`, async ({ game, page }) => {
          const t = trackErrors(page);
          await onMath(game);
          const r = ref(item, step);
          const spec = towerSpec(await game.openMath(r));
          expect(spec.step).toBe(step);
          await expect(page.locator(tid('tower-game'))).toBeVisible();
          await expect(page.locator(tid('tower-game'))).toHaveAttribute('dir', 'ltr');
          if (how === 'taps') await game.tapSolution();
          else expect(await game.answer(true)).toBe(true);
          await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
          const out = await game.mathOutcome();
          expect(out).toMatchObject({ correct: true, timedOut: false, revealed: false, wrongEntries: 0 });
          const st = await game.state();
          expect(st.progress[r.itemId]).toMatchObject({ seen: 1, correct: 1 });
          expect(st.hearts).toBe(5);
          expect(t.errors).toEqual([]);
        });
      }
    }
  }
});

test.describe('the exercise on screen matches the numbers (independent oracle)', () => {
  for (const item of ['m-mul.1', 'm-mul.3', 'm-mul.4'] as const) {
    test(`${item}: the taps are the digits of a × b, floor by floor, ones first; the factors are drawn left to right`, async ({ game, page }) => {
      await onMath(game);
      const spec = towerSpec(await game.openMath(ref(item, 'plain')));
      const taps = (await game.mathTaps())!.map((x) => x.testid);
      expect(taps).toEqual(oracleDigits(spec.a, spec.b).map(key));
      expect(spec.answer).toBe(Number(BigInt(spec.a) * BigInt(spec.b)));
      expect((await page.locator(tid('tower-row-a')).textContent())!.replace(/\s/g, '')).toBe(String(spec.a));
      expect((await page.locator(tid('tower-row-b')).textContent())!.replace(/\s/g, '')).toBe(`×${spec.b}`);
      // one floor per digit of the second factor
      await expect(page.locator('[data-testid^="tower-floor-"]')).toHaveCount(String(spec.b).length);
      await expect(page.locator(tid('tower-roof'))).toHaveCount(String(spec.b).length > 1 ? 1 : 0);
      expect(await game.answer(true)).toBe(true);
      await game.mathOutcome();
    });
  }
});

test.describe('the placeholder zero and the roof', () => {
  test('a 2-digit second factor lays a grey 0 on the tens floor: visible, not an entry, not tappable', async ({ game, page }) => {
    await onMath(game);
    const spec = towerSpec(await game.openMath(ref('m-mul.3', 'plain')));
    expect(spec.floors).toHaveLength(2);
    expect(spec.floors[1]!.shift).toBe(1);
    const zero = page.locator(tid('placeholder-zero'));
    await expect(zero).toHaveCount(1);
    await expect(zero).toBeVisible();
    await expect(zero).toHaveText('0');
    await expect(zero).toHaveAttribute('data-state', 'laid');
    await expect(page.locator(`${tid('tower-floor-1')} ${tid('placeholder-zero')}`)).toHaveCount(1);
    // it is not a button and not an entry cell
    expect(await zero.evaluate((e) => e.tagName.toLowerCase())).not.toBe('button');
    await expect(page.locator(tid('tower-cell-1-0'))).toHaveCount(0);
    const taps = (await game.mathTaps())!;
    expect(taps.length, 'floor 0 + floor 1 (without the zero) + the roof').toBe(oracleDigits(spec.a, spec.b).length);
    // tapping the zero changes nothing
    await zero.tap({ force: true });
    await expect(page.locator(tid('tower-cell-0-0'))).toHaveAttribute('data-state', 'active');
    expect((await game.mathTaps())!.length).toBe(taps.length);
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('a 1-digit second factor has no placeholder and no roof (the single floor is the answer)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-mul.1', 'plain'));
    await expect(page.locator(tid('placeholder-zero'))).toHaveCount(0);
    await expect(page.locator(tid('tower-roof'))).toHaveCount(0);
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('the roof is entered last, and when it is complete the flag unfurls', async ({ game, page }) => {
    await onMath(game);
    const spec = towerSpec(await game.openMath(ref('m-mul.3', 'plain')));
    const flag = page.locator(tid('tower-flag'));
    await expect(flag).toHaveAttribute('data-state', 'down');
    const taps = (await game.mathTaps())!;
    const floorDigits = String(spec.a * (spec.b % 10)).length + String(spec.a * Math.floor(spec.b / 10)).length;
    await game.tapSolution({ upTo: floorDigits });
    await expect(page.locator(tid('roof-cell-0')), 'after both floors, the roof is next').toHaveAttribute('data-state', 'active');
    await expect(flag).toHaveAttribute('data-state', 'down');
    await game.tapSolution({ upTo: taps.length - floorDigits - 1, requery: true });
    await expect(flag, 'one digit left').toHaveAttribute('data-state', 'down');
    expect(await game.answer(true)).toBe(true); // the last digit through the hook, so the payoff stays up to be seen
    await expect(flag).toHaveAttribute('data-state', 'up');
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-tower-done.png' });
    await game.mathOutcome();
  });

  test('a finished floor clicks into place: its row is marked done before the next floor starts', async ({ game, page }) => {
    await onMath(game);
    const spec = towerSpec(await game.openMath(ref('m-mul.3', 'plain')));
    await game.tapSolution({ upTo: String(spec.a * (spec.b % 10)).length });
    await expect(page.locator(tid('tower-floor-0'))).toHaveClass(/tw-floor-done/);
    await expect(page.locator(tid('tower-floor-1'))).not.toHaveClass(/tw-floor-done/);
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('carry blocks and help', () => {
  test('guided: the carry slots are outlined from the start; the block drops when its column is reached', async ({ game, page }) => {
    await onMath(game);
    const spec = towerSpec(await game.openMath(ref('m-mul.1', 'guided', (s) => s.floors[0]!.cols.some((c) => c.regroupIn > 0))));
    const carryCol = spec.floors[0]!.cols.findIndex((c) => c.regroupIn > 0);
    const carry = page.locator(tid(`tower-carry-0-${carryCol}`));
    await expect(carry).toHaveAttribute('data-state', 'slot');
    await expect(page.locator(tid('tower-hint')), 'guided shows its hint line').toBeVisible();
    await game.tapSolution({ upTo: carryCol });
    await expect(carry).toHaveAttribute('data-state', 'drop');
    await expect(carry).toHaveText(String(spec.floors[0]!.cols[carryCol]!.regroupIn));
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('plain: no outlined slots; a carry block still appears after the column that makes it', async ({ game, page }) => {
    await onMath(game);
    const spec = towerSpec(await game.openMath(ref('m-mul.1', 'plain', (s) => s.floors[0]!.cols.some((c, i) => c.regroupIn > 0 && i > 0 && i < s.floors[0]!.cols.length))));
    const carryCol = spec.floors[0]!.cols.findIndex((c) => c.regroupIn > 0);
    const carry = page.locator(tid(`tower-carry-0-${carryCol}`));
    await expect(carry).toHaveAttribute('data-state', 'none');
    await game.tapSolution({ upTo: carryCol });
    await expect(carry).toHaveAttribute('data-state', 'drop');
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('help appears after one wrong digit (plain), shows the sub-sum, and counts as help used', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-mul.1', 'plain'));
    await expect(page.locator(tid('tower-help'))).toBeHidden();
    await game.tapWrong();
    await expect(page.locator(tid('tower-help'))).toBeVisible();
    await game.tapTestid('tower-help');
    await expect(page.locator(tid('tower-help-bubble'))).toBeVisible();
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: true, helpUsed: true, wrongEntries: 1 });
  });
});

test.describe('wrong digits (§0.1)', () => {
  test('one wrong digit is fine; the 2nd wrong digit in the same cell reveals it: a miss, exactly one heart', async ({ game, page }) => {
    await onMath(game);
    const r = ref('m-mul.3', 'plain');
    const spec = towerSpec(await game.openMath(r));
    await game.tapWrong();
    await expect(page.locator(tid('tower-cell-0-0'))).toHaveAttribute('data-state', 'wrong');
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    expect((await game.state()).hearts).toBe(5);
    await page.waitForTimeout(80);
    await game.tapWrong();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(tid('tower-cell-0-0'))).toHaveAttribute('data-state', 'revealed');
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', String(spec.answer));
    expect((await game.state()).hearts).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: false, revealed: true, wrongEntries: 2 });
    await game.overlayGone();
    const st = await game.state();
    expect(st.hearts).toBe(4);
    expect(st.night.pendingMisses).toContain(r.itemId);
  });

  test('3 wrong digits in different cells is a miss without a revealed cell', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-mul.3', 'plain'));
    const taps = (await game.mathTaps())!;
    for (let i = 0; i < 2; i++) {
      await game.tapWrong();
      await page.waitForTimeout(80);
      await game.tapTestid(taps[i]!.testid);
    }
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    await game.tapWrong();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    expect(await game.mathOutcome()).toMatchObject({ correct: false, wrongEntries: 3 });
    expect((await game.state()).hearts).toBe(4);
  });
});

test.describe('the biggest tower at 360×640 (Review Focus #5)', () => {
  test('3-digit × 2-digit: every row is on screen with the keypad, no scrolling, digits left to right, solved with real taps', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await onMath(game);
    const hit = EDGE.towerLargest();
    expect(hit).not.toBeNull();
    const spec = towerSpec(await game.openMath(hit!.ref));
    expect(String(spec.a).length).toBeGreaterThanOrEqual(3);
    expect(spec.floors).toHaveLength(2);
    // all the rows of the tower are inside the viewport, above the keypad
    const keypadTop = (await page.locator(tid('mkey-1')).boundingBox())!.y;
    for (const id of ['tower-row-a', 'tower-row-b', 'tower-floor-0', 'tower-floor-1', 'tower-roof']) {
      const b = (await page.locator(tid(id)).boundingBox())!;
      expect(b.y, id).toBeGreaterThanOrEqual(0);
      expect(b.x, id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, id).toBeLessThanOrEqual(360 + 1);
      expect(b.y + b.height, `${id} is above the keypad`).toBeLessThanOrEqual(keypadTop + 2);
    }
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
    expect(sc.sw).toBeLessThanOrEqual(sc.w + 1);
    expect(sc.sh).toBeLessThanOrEqual(sc.h + 1);
    // the digits of the first factor read left to right: the first digit is left of the last
    const row = page.locator(tid('tower-row-a'));
    const digits = await row.locator('.tw-op').evaluateAll((els) => els.map((e) => ({ t: e.textContent!.trim(), x: e.getBoundingClientRect().x })));
    expect(digits.map((d) => d.t).join('')).toBe(String(spec.a));
    for (let i = 1; i < digits.length; i++) expect(digits[i]!.x).toBeGreaterThan(digits[i - 1]!.x);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-tower-largest.png' });
    await game.tapSolution({ upTo: 5 });
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-tower-largest-mid.png' });
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });
});

test.describe('the happy ending', () => {
  test('after the last real tap the payoff stays on screen for a moment (not skipped by that same tap)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(ref('m-mul.1', 'plain'));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(500);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`), 'the tap that finished the exercise must not skip its celebration').toHaveCount(1);
    await game.mathOutcome();
  });
});
