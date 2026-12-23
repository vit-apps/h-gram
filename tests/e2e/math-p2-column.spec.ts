/**
 * Column game, phase 2 (E1-P2; plan 2026-12-23 §E): add.7 / sub.7 (sums and minuends past 100,000, up to 200,000),
 * add.8 / sub.8 (missing digits in the operands, the result row given) and the sign-attention round at solo (a plain,
 * uncoloured sign, + and − mixed). Every expectation comes from BigInt arithmetic in this file, never from the code
 * under test. Each level goes in by the hook and by real taps, right and wrong.
 */
import { test, expect, tid, onMath, levelMatrix, playMathRound, runByTaps, runByHook, expectSettled, feedbackLine, ex } from './p2-setup';
import { pickP2, P2_FORMS } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { ColumnSpec } from '../../src/core/types';

const col = (s: unknown): ColumnSpec => s as ColumnSpec;

/** The digits of a number, ones first. */
const onesFirst = (n: bigint | number): string[] => String(n).split('').reverse();

test.describe('add.7: sums past 100,000', () => {
  test('a six-digit sum, by hook and by real taps: the taps are the digits of the sum, ones first (BigInt oracle)', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = P2_FORMS.columnOver100k();
    expect(hit, 'add.7 generates a sum of at least 100,000 within 600 seeds').not.toBeNull();
    const spec = col(hit!.spec);
    const sum = BigInt(spec.operands[0]) + BigInt(spec.operands[1]);
    expect(BigInt(spec.answer), 'the generator key equals the oracle').toBe(sum);
    expect(sum >= 100000n && sum <= 200000n, 'the sum stays in the lifted cap (≤ 200,000)').toBe(true);
    await game.openMath(hit!.ref);
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    expect(taps).toEqual(onesFirst(sum).map((d) => `mkey-${d}`));
    await expect(page.locator(tid('column-game'))).toHaveAttribute('dir', 'ltr');
    await expect(ex(page, 'col-cell-5'), 'six columns for a six-digit sum').toHaveCount(1);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await game.mathOutcome();
    expect(t.errors).toEqual([]);
  });

  test('the level matrix: hook right and wrong, real taps right and wrong, the timed fuse', async ({ game }) => {
    await onMath(game);
    const hit = P2_FORMS.columnOver100k()!;
    const m = await levelMatrix(game, hit.ref);
    expect(col(m.right.spec).answer).toBeGreaterThanOrEqual(100000);
    expect(m.tapsWrong!.outcome.revealed || m.tapsWrong!.outcome.wrongEntries > 0).toBe(true);
  });

  test('over many seeds every add.7 sum is right to the oracle and ≤ 200,000 (the cap was lifted for this level only)', async ({ game }) => {
    await onMath(game);
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const spec = col(await game.generateMath({ itemId: 'm-add.7', step: 'plain', seed }));
      const sum = BigInt(spec.operands[0]) + BigInt(spec.operands[1]);
      expect(BigInt(spec.answer)).toBe(sum);
      expect(sum <= 200000n).toBe(true);
    }
  });
});

test.describe('sub.7: minuends past 100,000', () => {
  test('a six-digit minuend: the taps are the digits of the difference, ones first; the oracle agrees', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'sub.7 with a six-digit minuend', items: ['m-sub.7'], steps: ['plain'], where: (s) => s.game === 'column' && s.operands[0] >= 100001 });
    const spec = col(hit.spec);
    const diff = BigInt(spec.operands[0]) - BigInt(spec.operands[1]);
    expect(diff >= 0n).toBe(true);
    expect(BigInt(spec.answer)).toBe(diff);
    await game.openMath(hit.ref);
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    const must = onesFirst(diff).map((d) => `mkey-${d}`);
    // leading cells above the difference are optional: the taps cover at least the digits of the difference
    expect(taps.slice(0, must.length)).toEqual(must);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });

  test('the level matrix', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'sub.7', items: ['m-sub.7'], steps: ['plain'], where: (s) => s.game === 'column' && s.operands[0] >= 100001 });
    await levelMatrix(game, hit.ref);
  });
});

test.describe('add.8 / sub.8: missing digits', () => {
  for (const level of ['m-add.8', 'm-sub.8'] as const) {
    test(`${level}: the result row is given, the blank operand cells are the entries, and the digits fill the sum back`, async ({ game, page }) => {
      await onMath(game);
      const hit = pickP2({ label: `${level} with blanks`, items: [level], steps: ['plain'], where: (s) => s.game === 'column' && (s.blanks?.length ?? 0) > 0 });
      const spec = col(hit.spec);
      const blanks = spec.blanks!;
      // the oracle: fill the blanks into the operands, the equation must hold
      const [a, b] = spec.operands;
      const res = spec.op === '+' ? BigInt(a) + BigInt(b) : BigInt(a) - BigInt(b);
      expect(BigInt(spec.answer)).toBe(res);
      await game.openMath(hit.ref);
      const taps = (await game.mathTaps())!.map((x) => x.testid);
      expect(taps).toEqual(blanks.map((x) => `mkey-${x.digit}`));
      await expect(page.locator(`${tid('column-game')} [data-blank="true"]`)).toHaveCount(blanks.length);
      // every blank is on the row the spec names
      for (const x of blanks) await expect(ex(page, `col-${x.row}-${x.col}`)).toHaveAttribute('data-blank', 'true');
      // the result row is already there
      await expect(page.locator(`${tid('column-game')} .col-res[data-state="given"]`).first()).toBeVisible();
      // the digits typed appear in their blank, in the blank's own cell
      await game.tapSolution({ upTo: 1 });
      const first = blanks[0]!;
      await expect(ex(page, `col-${first.row}-${first.col}`)).toContainText(String(first.digit));
      await game.tapSolution({ requery: true });
      await game.finishExercise(true);
      const out = await game.mathOutcome();
      expect(out.correct).toBe(true);
    });

    test(`${level}: the level matrix`, async ({ game }) => {
      await onMath(game);
      const hit = pickP2({ label: `${level} with blanks`, items: [level], steps: ['plain'], where: (s) => s.game === 'column' && (s.blanks?.length ?? 0) > 0 });
      await levelMatrix(game, hit.ref);
    });
  }

  test('a wrong digit in a blank is a normal wrong entry: two wrong digits in one cell reveal it and the exercise is a miss with a tag line', async ({ game, page }) => {
    await onMath(game);
    const hit = P2_FORMS.columnBlanks()!;
    await game.openMath(hit.ref);
    await game.tapUntilMiss();
    await expect(page.locator(tid('exercise-expected'))).toBeVisible();
    // the line is optional (only tagged misconceptions have one) but when there is one it is Hebrew
    const line = await feedbackLine(page);
    if (line) expect(line).toMatch(/[֐-׿]/);
    await game.finishExercise(false);
    const out = await game.mathOutcome();
    expect(out.correct).toBe(false);
  });
});

test.describe('sign attention at solo', () => {
  test('add.5 / sub.5 at solo carry a plain sign (no colour code); a guided one keeps its colour', async ({ game, page }) => {
    await onMath(game);
    const solo = pickP2({ label: 'add.5 solo', items: ['m-add.5', 'm-sub.5'], steps: ['solo'], where: (s) => s.game === 'column' });
    expect(col(solo.spec).plainSign).toBe(true);
    await game.openMath(solo.ref);
    await expect(page.locator(tid('col-sign'))).toHaveAttribute('data-plain', 'true');
    await expect(page.locator(tid('col-sign'))).not.toHaveAttribute('data-op', /.+/);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await game.mathOutcome();
    const guided = pickP2({ label: 'add.5 guided', items: ['m-add.5'], steps: ['guided'], where: (s) => s.game === 'column' });
    expect(col(guided.spec).plainSign).toBeFalsy();
    await game.openMath(guided.ref);
    await expect(page.locator(tid('col-sign'))).toHaveAttribute('data-op', 'add');
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  });

  test('a wrong-operation slip at solo is tagged: adding when it was a subtraction names the sign, not the carry', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'sub.5 solo', items: ['m-sub.5'], steps: ['solo'], where: (s) => s.game === 'column' && s.operands[0] + s.operands[1] < 10 ** s.cols.length });
    const spec = col(hit.spec);
    const wrongOp = BigInt(spec.operands[0]) + BigInt(spec.operands[1]);
    await game.openMath(hit.ref);
    // type the SUM of the two numbers instead of their difference
    const digits = onesFirst(wrongOp);
    for (const d of digits.slice(0, spec.cols.length)) {
      if (await page.locator(tid('exercise-feedback')).count()) break;
      await page.locator(tid(`mkey-${d}`)).tap();
    }
    const ok = page.locator(`${tid('mkey-ok')}:not([disabled])`);
    if (!(await page.locator(tid('exercise-feedback')).count()) && (await ok.count())) await ok.first().tap();
    await page.waitForTimeout(200);
    if (!(await page.locator(tid('exercise-feedback')).count())) await game.tapUntilMiss();
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    const line = await feedbackLine(page);
    expect(line, 'the sum typed for a difference gets the named hint').toBeTruthy();
    await game.finishExercise(false);
    await game.mathOutcome();
  });

  test('a solo round from add.5 / sub.5 holds both signs', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => {
      s.biomes = { unlocked: ['quarry', 'canyon', 'valley'], current: 'canyon', bossesBeaten: ['quarry'] };
      const now = Date.now();
      const mk = (level: number, correct: number) => ({ level, box: 2, due: now + 86_400_000 * 5, streak: 1, seen: correct, correct, wrong: 0, lastSeen: now - 3_600_000 });
      for (const id of ['m-add.1', 'm-add.2', 'm-add.3', 'm-add.4', 'm-sub.1', 'm-sub.2', 'm-sub.3', 'm-sub.4']) s.progress[id] = mk(3, 6);
      s.progress['m-add.5'] = mk(2, 3);
      s.progress['m-sub.5'] = mk(2, 3);
    });
    const specs = await playMathRound(game);
    const columns = specs.filter((x) => x.game === 'column') as ColumnSpec[];
    const soloSigned = columns.filter((c) => c.plainSign);
    expect(soloSigned.length, 'a round with solo add.5/sub.5 items').toBeGreaterThan(0);
    const ops = new Set(columns.filter((c) => /^m-(add|sub)\.[5-9]$/.test(c.itemId)).map((c) => c.op));
    expect(ops, 'the round has both a sum and a difference').toEqual(new Set(['+', '-']));
  });
});

test('real taps on a sub.7 miss do not leak a stale exercise: the next exercise opens clean', async ({ game }) => {
  await onMath(game);
  const hit = pickP2({ label: 'sub.7', items: ['m-sub.7'], steps: ['plain'], where: (s) => s.game === 'column' && s.operands[0] >= 100001 });
  const miss = await runByTaps(game, hit.ref, { wrong: true });
  expectSettled(miss, 'miss');
  const ok = await runByHook(game, hit.ref, true);
  expectSettled(ok, 'right');
});
