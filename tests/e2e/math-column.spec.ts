/**
 * מכרה העמודות (column: vertical addition and subtraction), E1. Every level of the game runs twice: through the
 * hook (answerCurrent) and with real touch taps on the digit keypad. Rules under test: gameplay §0.1 (one wrong digit
 * is fine, the 2nd wrong digit in one cell reveals it and is a miss, 3 wrong digits in total is a miss, one heart per
 * exercise), §2.4 (help only where the child is stuck), §7.1 (carry and borrow blocks), Review Focus #3 (leading zeros).
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { EDGE, mathRef, pickMathRef } from './math-helpers';
import type { ColumnSpec, MathExerciseRef, MathStep } from '../../src/core/types';

const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

async function onMath(game: Game, o: { fakeclock?: boolean } = {}): Promise<void> {
  await game.open({ fakeclock: o.fakeclock });
  await game.switchIsland('math');
}

const colSpec = (s: unknown): ColumnSpec => s as ColumnSpec;

/** An addition with at least one carry (or a subtraction with at least one borrow) at the given level/step. */
function regrouping(item: 'm-add.2' | 'm-add.3' | 'm-add.4' | 'm-sub.2' | 'm-sub.3' | 'm-sub.4', step: MathStep): MathExerciseRef {
  return pickMathRef({
    label: `${item} ${step} with a regrouping`, items: [item], steps: [step], seeds: 200,
    where: (s) => s.game === 'column' && s.regroupings >= 1,
  }).ref;
}

const cell = (g: Game, i: number) => g.page.locator(tid(`col-cell-${i}`));

/** Open, solve (hook or taps), wait for the outcome and the overlay to leave. */
async function solve(game: Game, ref: MathExerciseRef, how: 'hook' | 'taps'): Promise<{ spec: ColumnSpec; outcome: Awaited<ReturnType<Game['mathOutcome']>> }> {
  const spec = colSpec(await game.openMath(ref));
  await expect(game.page.locator(tid('column-game'))).toBeVisible();
  if (how === 'taps') await game.tapSolution();
  else expect(await game.answer(true)).toBe(true);
  await expect(game.page.locator(tid('exercise'))).toHaveClass(/is-correct/);
  const outcome = await game.mathOutcome();
  await game.overlayGone();
  return { spec, outcome };
}

test.describe('every level and step, by hook and by real taps', () => {
  for (const item of ['m-add.3', 'm-sub.3'] as const) {
    for (const step of STEPS) {
      for (const how of ['hook', 'taps'] as const) {
        test(`${item} ${step} via ${how}: correct, saved as one answered exercise`, async ({ game, page }) => {
          const t = trackErrors(page);
          await onMath(game);
          const before = await game.state();
          const ref = regrouping(item, step);
          const { spec, outcome } = await solve(game, ref, how);
          expect(outcome.correct).toBe(true);
          expect(outcome.timedOut).toBe(false);
          expect(outcome.revealed).toBe(false);
          expect(outcome.wrongEntries).toBe(0);
          expect(outcome.helpUsed).toBe(false);
          expect(spec.step).toBe(step);
          const st = await game.state();
          expect(st.stats.totalExercises).toBe(before.stats.totalExercises + 1);
          expect(st.stats.totalCorrect).toBe(before.stats.totalCorrect + 1);
          expect(st.progress[ref.itemId]).toMatchObject({ seen: 1, correct: 1, wrong: 0 });
          expect(st.hearts).toBe(5);
          expect(t.errors).toEqual([]);
        });
      }
    }
  }

  test('the real taps write the right digits into the slots, ones column first, and the slots show their digits', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.3', 'plain');
    const spec = colSpec(await game.openMath(ref));
    const n = spec.cols.length;
    const taps = await game.mathTaps();
    expect(taps!.length).toBe(n);
    for (let i = 0; i < n; i++) {
      await expect(cell(game, i), 'the ones column first: the next slot is the active one').toHaveAttribute('data-state', 'active');
      if (i + 1 < n) await expect(cell(game, i + 1)).toHaveAttribute('data-state', 'pending');
      await game.tapTestid(taps![i]!.testid);
      if (i === n - 1) break; // the last tap ends the exercise (the stack collapses)
      await expect(cell(game, i)).toHaveText(String(spec.cols[i]!.result));
      await expect(cell(game, i)).toHaveAttribute('data-state', 'done');
    }
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await game.mathOutcome();
  });
});

test.describe('the exercise on screen matches the numbers (independent oracle)', () => {
  for (const item of ['m-add.1', 'm-add.4', 'm-add.6', 'm-sub.2', 'm-sub.4', 'm-sub.6'] as const) {
    test(`${item}: the operands are drawn digit by digit and the taps are the digits of the result, ones first`, async ({ game, page }) => {
      await onMath(game);
      const r = pickMathRef({ label: item, items: [item], steps: ['plain'], seeds: 50, where: (s) => s.game === 'column' }).ref;
      const spec = colSpec(await game.openMath(r));
      const [top, bottom] = spec.operands;
      const result = spec.op === '+' ? BigInt(top) + BigInt(bottom) : BigInt(top) - BigInt(bottom);
      expect(BigInt(spec.answer)).toBe(result);
      expect(result).toBeLessThanOrEqual(100000n);
      // the operands, digit by digit, ones column at index 0 (high columns are drawn on the left)
      const t = String(top).split('').reverse();
      const b = String(bottom).split('').reverse();
      for (let i = 0; i < spec.cols.length; i++) {
        await expect(page.locator(tid(`col-top-${i}`)), `top, column ${i}`).toHaveText(t[i] ?? '');
        await expect(page.locator(tid(`col-bottom-${i}`)), `bottom, column ${i}`).toHaveText(b[i] ?? '');
      }
      // the digits a child must enter: the result without its optional leading zeros, ones first
      const want = String(result).split('').reverse().map((d) => `mkey-${d}`);
      expect((await game.mathTaps())!.map((x) => x.testid)).toEqual(want);
      expect(await game.answer(true)).toBe(true);
      await game.mathOutcome();
    });
  }
});

test.describe('carry and borrow blocks (§7.1)', () => {
  test('a carry pops out and lands on the next column; guided shows the empty carry slots from the start', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.2', 'guided');
    const spec = colSpec(await game.openMath(ref));
    const carryCols = spec.cols.map((c, i) => (c.regroupIn > 0 ? i : -1)).filter((i) => i >= 0);
    expect(carryCols.length).toBeGreaterThan(0);
    const first = carryCols[0]!;
    // guided: the slot is outlined before anything is typed
    await expect(page.locator(tid(`carry-${first}`))).toHaveClass(/col-slot-hint/);
    await expect(page.locator(`${tid(`carry-${first}`)} .col-chip`)).toHaveCount(0);
    // type the columns up to the one that carries; the block appears on the next column
    const taps = (await game.mathTaps())!;
    for (let i = 0; i < first - 1; i++) await game.tapTestid(taps[i]!.testid);
    await expect(page.locator(`${tid(`carry-${first}`)} .col-chip`), 'not before the column below is solved').toHaveCount(0);
    await game.tapTestid(taps[first - 1]!.testid);
    await expect(page.locator(`${tid(`carry-${first}`)} .col-chip`)).toHaveText('1');
    await game.tapSolution();
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('plain: no highlighted slots; the carry block still drops when the column below is solved', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.2', 'plain');
    const spec = colSpec(await game.openMath(ref));
    const first = spec.cols.findIndex((c) => c.regroupIn > 0);
    expect(first).toBeGreaterThan(0);
    await expect(page.locator(tid(`carry-${first}`))).not.toHaveClass(/col-slot-hint/);
    const taps = (await game.mathTaps())!;
    for (let i = 0; i < first - 1; i++) await game.tapTestid(taps[i]!.testid);
    await expect(page.locator(`${tid(`carry-${first}`)} .col-chip`), 'not yet: the column below is not solved').toHaveCount(0);
    await game.tapTestid(taps[first - 1]!.testid); // the column that carries
    const chip = page.locator(`${tid(`carry-${first}`)} .col-chip`);
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveText('1');
    await game.tapSolution();
    await game.mathOutcome();
  });

  test('a borrow slides a ten over and the neighbour column visibly loses one', async ({ game, page }) => {
    await onMath(game);
    // the borrowing column must not be the last one asked (the exercise ends there and the blocks collapse)
    const ref = pickMathRef({
      label: 'a borrow before the last asked column', items: ['m-sub.2', 'm-sub.3'], steps: ['plain'], seeds: 200,
      where: (s) => s.game === 'column' && s.regroupings >= 1 && s.cols.findIndex((x) => x.regroupIn > 0) < s.cols.length - s.leadingOptional - 1,
    }).ref;
    const spec = colSpec(await game.openMath(ref));
    const c = spec.cols.findIndex((x) => x.regroupIn > 0);
    expect(c).toBeGreaterThanOrEqual(0);
    const lender = c + 1;
    const lenderTop = spec.cols[lender]!.top;
    await expect(page.locator(tid(`col-top-${lender}`))).toHaveText(String(lenderTop));
    const taps = (await game.mathTaps())!;
    for (let i = 0; i <= c; i++) await game.tapTestid(taps[i]!.testid);
    await expect(page.locator(`${tid(`carry-${c}`)} .col-chip`)).toHaveText('10');
    await expect(page.locator(tid(`col-top-${lender}`)), 'the digit crumbles by one').toHaveText(String(lenderTop > 0 ? lenderTop - 1 : 9));
    await game.tapSolution();
    await game.mathOutcome();
  });

  test('borrowing across a zero: the zero lends and becomes 9 (sub.4)', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.subBorrowAcrossZero();
    expect(hit, 'the generators make a borrow across a zero').not.toBeNull();
    const spec = colSpec(await game.openMath(hit!.ref));
    const z = spec.cols.findIndex((x) => x.top === 0 && x.topAfter === 9);
    expect(z).toBeGreaterThan(0);
    const taps = (await game.mathTaps())!;
    // solve up to and including the column below the zero (it borrows from the zero)
    for (let i = 0; i < z; i++) await game.tapTestid(taps[i]!.testid);
    await expect(page.locator(tid(`col-top-${z}`))).toHaveText('9');
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });
});

test.describe('wrong digits and help (§0.1, §2.4)', () => {
  test('one wrong digit shakes the slot and costs nothing; the child can still finish correctly', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.3', 'plain');
    const spec = colSpec(await game.openMath(ref));
    const wrong = await game.tapWrong();
    expect(wrong).not.toBeNull();
    await expect(cell(game, 0)).toHaveAttribute('data-state', 'wrong');
    await expect(cell(game, 0)).toHaveClass(/col-shake/);
    expect((await game.state()).hearts, 'no heart per digit').toBe(5);
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    // the same slot is asked again: its content is cleared by the next key
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    expect(out.wrongEntries).toBe(1);
    expect(out.revealed).toBe(false);
    expect((await game.state()).hearts).toBe(5);
    void spec;
  });

  test('the 2nd wrong digit in the SAME slot reveals it: a miss, the right answer is shown, exactly one heart lost', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.3', 'plain');
    const spec = colSpec(await game.openMath(ref));
    await game.tapWrong();
    await page.waitForTimeout(60);
    await game.tapWrong();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(cell(game, 0)).toHaveAttribute('data-state', 'revealed');
    await expect(cell(game, 0), 'the revealed slot holds the right digit').toHaveText(String(spec.cols[0]!.result));
    // the host shows the right answer, left to right
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('data-expected', String(spec.answer));
    await expect(page.locator(tid('exercise-expected'))).toHaveAttribute('dir', 'ltr');
    await expect(page.locator(tid('heart-lost-note'))).toBeVisible();
    expect((await game.state()).hearts).toBe(4);
    await page.locator(tid('exercise-continue')).tap();
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: false, revealed: true, timedOut: false, wrongEntries: 2 });
    await game.overlayGone();
    const st = await game.state();
    expect(st.hearts, 'one heart for the whole exercise, not one per digit').toBe(4);
    expect(st.night.pendingMisses, 'the miss comes back at night, on the math island').toContain(ref.itemId);
    expect((await game.islandState('word'))!.night.pendingMisses).toEqual([]);
    expect(st.progress[ref.itemId]).toMatchObject({ seen: 1, correct: 0, wrong: 1 });
  });

  test('3 wrong digits in total (each in a different slot) is a miss too, but nothing is revealed', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.3', 'plain');
    const spec = colSpec(await game.openMath(ref));
    expect(spec.cols.length).toBeGreaterThanOrEqual(3);
    const taps = (await game.mathTaps())!;
    for (let i = 0; i < 2; i++) {
      await game.tapWrong();
      await page.waitForTimeout(60);
      await game.tapTestid(taps[i]!.testid); // the right digit for this slot
    }
    await expect(page.locator(tid('exercise-feedback'))).toHaveCount(0);
    await game.tapWrong(); // the 3rd wrong digit overall
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await page.locator(tid('exercise-continue')).tap();
    const out = await game.mathOutcome();
    expect(out).toMatchObject({ correct: false, wrongEntries: 3 });
    expect((await game.state()).hearts).toBe(4);
    await game.overlayGone();
  });

  test('plain: help (🔦) is hidden at first and appears on the column after one wrong digit; it never writes the digit', async ({ game, page }) => {
    await onMath(game);
    const ref = regrouping('m-add.3', 'plain');
    const spec = colSpec(await game.openMath(ref));
    await expect(page.locator(tid('col-help-0'))).toBeHidden();
    await game.tapWrong();
    const help = page.locator(tid('col-help-0'));
    await expect(help).toBeVisible();
    await help.tap();
    const text = page.locator(tid('col-help-text'));
    const c0 = spec.cols[0]!;
    await expect(text).toContainText(`${c0.top} + ${c0.bottom ?? 0}`);
    await expect(cell(game, 0), 'help does not fill the slot with the answer').not.toHaveText(String(c0.result));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out.correct, 'help used: still correct').toBe(true);
    expect(out.helpUsed).toBe(true);
  });

  test('guided: help is available from the start on the active column', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(regrouping('m-add.3', 'guided'));
    await expect(page.locator(tid('col-help-0'))).toBeVisible();
    await expect(page.locator(tid('col-help-1')), 'only the active column has it').toBeHidden();
    await game.tapTestid('col-help-0');
    await expect(page.locator(tid('col-help-text'))).not.toBeEmpty();
    expect(await game.answer(true)).toBe(true);
    expect((await game.mathOutcome()).helpUsed).toBe(true);
  });

  test('solo: no help until a wrong digit, and not after sitting idle (plain gets it after 15 s)', async ({ game, page }) => {
    await onMath(game, { fakeclock: true });
    await game.openMath(regrouping('m-add.3', 'solo'));
    await game.advanceClock(20_000, { step: 1000 });
    await expect(page.locator(tid('col-help-0')), 'solo: idle time gives no help').toBeHidden();
    await game.tapWrong();
    await expect(page.locator(tid('col-help-0'))).toBeVisible();
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });

  test('plain: after 15 s of idle on a column the help button appears (fake clock)', async ({ game, page }) => {
    await onMath(game, { fakeclock: true });
    await game.openMath(regrouping('m-add.3', 'plain'));
    await expect(page.locator(tid('col-help-0'))).toBeHidden();
    await game.advanceClock(14_000, { step: 1000 });
    await expect(page.locator(tid('col-help-0'))).toBeHidden();
    await game.advanceClock(2000, { step: 1000 });
    await expect(page.locator(tid('col-help-0'))).toBeVisible();
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});

test.describe('mastery: fast-track and help (§0, §2.4)', () => {
  test('a quick, clean, help-free answer jumps two levels (learned at once); the same with help only counts toward the streak', async ({ game }) => {
    await onMath(game);
    const ref = mathRef('m-add.1', { step: 'guided', seed: 11 });
    await game.openMath(ref);
    expect(await game.answer(true)).toBe(true);
    const out = await game.mathOutcome();
    expect(out.correct && !out.helpUsed && out.wrongEntries === 0).toBe(true);
    await game.overlayGone();
    expect((await game.state()).progress['m-add.1']!.level, 'fast-track: +2 levels').toBe(2);

    // with help: no jump; the answer only counts toward the streak
    await game.setState((s) => { delete s.progress['m-add.1']; });
    await game.openMath(mathRef('m-add.1', { step: 'guided', seed: 12 }));
    await game.tapTestid('col-help-0');
    expect(await game.answer(true)).toBe(true);
    const out2 = await game.mathOutcome();
    expect(out2.helpUsed).toBe(true);
    await game.overlayGone();
    const p = (await game.state()).progress['m-add.1']!;
    expect(p.level, 'help is learning, not proof: no fast-track (a plain answer needs two in a row)').toBe(0);
    expect(p.streak, 'the streak still counts').toBe(1);
  });
});

test.describe('edge answers (Review Focus #3)', () => {
  test('a subtraction whose result has blank leading cells (10000 − 9999 style): they are optional and never asked', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.subLeadingZero();
    expect(hit, 'the generators make a leading-zero subtraction').not.toBeNull();
    const spec = colSpec(await game.openMath(hit!.ref));
    expect(spec.leadingOptional).toBeGreaterThan(0);
    const taps = (await game.mathTaps())!;
    expect(taps.length, 'only the digits of the difference are asked').toBe(spec.cols.length - spec.leadingOptional);
    for (let i = spec.cols.length - spec.leadingOptional; i < spec.cols.length; i++) {
      await expect(cell(game, i)).toHaveAttribute('data-optional', 'true');
    }
    await game.tapSolution({ upTo: taps.length - 1 });
    // the blank leading cells stay blank, also at the end
    for (let i = spec.cols.length - spec.leadingOptional; i < spec.cols.length; i++) await expect(cell(game, i)).toHaveText('');
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    expect((await game.mathOutcome()).correct).toBe(true);
  });

  test('the largest subtraction (5 digits with borrow blocks) is solved with real taps', async ({ game, page }) => {
    await onMath(game);
    const hit = EDGE.columnLargest();
    expect(hit).not.toBeNull();
    const spec = colSpec(await game.openMath(hit!.ref));
    expect(spec.cols.length).toBeGreaterThanOrEqual(5);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-column-largest-start.png' });
    await game.tapSolution({ upTo: 3 });
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-column-largest-mid.png' });
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(true);
    // a long exercise ends with the boom (4+ digits)
    await game.overlayGone();
  });

  test('a sum of exactly 100,000 (if the generators make one) is accepted', async ({ game }) => {
    await onMath(game);
    const hit = EDGE.sumExactly100000();
    test.skip(!hit, 'the generators do not produce a 100,000 sum in the first 1,500 seeds');
    const spec = colSpec(await game.openMath(hit!.ref));
    expect(spec.answer).toBe(100000);
    await game.tapSolution();
    expect((await game.mathOutcome()).correct).toBe(true);
  });
});

test.describe('the happy ending', () => {
  test('after the LAST real tap the celebration is seen (the exercise stays up about a second), not skipped by the same click', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(regrouping('m-add.3', 'plain'));
    await game.tapSolution();
    await expect(page.locator(tid('exercise'))).toHaveClass(/is-correct/);
    await page.waitForTimeout(500);
    // half a second later the overlay must still be showing the payoff (collapse, praise, particles)
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`), 'the tap that finished the exercise must not skip its celebration').toHaveCount(1);
    await game.mathOutcome();
  });
});

test.describe('the happy ending (control: the hook path keeps it)', () => {
  test('after the hook answer the celebration is still up half a second later', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(regrouping('m-add.3', 'plain'));
    expect(await game.answer(true)).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.locator(`${tid('exercise')}:not(.ex-out)`)).toHaveCount(1);
    await game.mathOutcome();
  });
});

test.describe('layout: left to right inside the RTL screen (§8)', () => {
  test('the column is an LTR row: high digits on the left, ones on the right, the digits are big, nothing overflows 360×640', async ({ game, page }) => {
    await game.page.setViewportSize({ width: 360, height: 640 });
    await onMath(game);
    const spec = colSpec(await game.openMath(regrouping('m-add.4', 'plain')));
    await expect(page.locator(tid('column-game'))).toHaveAttribute('dir', 'ltr');
    await expect(page.locator(tid('exercise-stage'))).toHaveAttribute('dir', 'ltr');
    const n = spec.cols.length;
    const xs: number[] = [];
    for (let i = 0; i < n; i++) xs.push((await page.locator(tid(`col-top-${i}`)).boundingBox())!.x);
    for (let i = 1; i < n; i++) expect(xs[i]!, `column ${i} is left of column ${i - 1}`).toBeLessThan(xs[i - 1]!);
    const box = (await cell(game, 0).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    const fs = await cell(game, 0).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(fs, 'digits are at least 40 px').toBeGreaterThanOrEqual(40);
    // the keypad is visible, with big targets, and the page does not scroll
    for (const k of ['0', '5', '9', 'back', 'ok']) {
      const b = (await page.locator(tid(`mkey-${k}`)).boundingBox())!;
      expect(b.width, `key ${k}`).toBeGreaterThanOrEqual(44);
      expect(b.height, `key ${k}`).toBeGreaterThanOrEqual(44);
    }
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
    expect(sc.sw).toBeLessThanOrEqual(sc.w + 1);
    expect(sc.sh).toBeLessThanOrEqual(sc.h + 1);
    await page.waitForTimeout(600); // let the fade-in finish
    // the first-digit finger ("מתחילים מהאחדות") sits under the ones column and stays fully inside the phone
    if (await page.locator(tid('digit-hint')).count()) {
      const hb = (await page.locator(tid('digit-hint')).boundingBox())!;
      expect(hb.x, 'digit hint is clipped on the left').toBeGreaterThanOrEqual(-1);
      expect(hb.x + hb.width, 'digit hint is clipped on the right').toBeLessThanOrEqual(360 + 1);
    }
    await page.screenshot({ path: 'test-results/screens/e1-column-add-360.png' });
    await game.tapSolution();
    await game.mathOutcome();
  });

  test('no focusable input anywhere in the game (the OS keyboard never opens)', async ({ game, page }) => {
    await onMath(game);
    await game.openMath(regrouping('m-add.3', 'guided'));
    expect(await page.locator('#ui input, #ui textarea, #ui [contenteditable="true"]').count()).toBe(0);
    await page.waitForTimeout(600); // let the fade-in finish
    await page.screenshot({ path: 'test-results/screens/e1-column-add-guided.png' });
    expect(await game.answer(true)).toBe(true);
    await game.mathOutcome();
  });
});
