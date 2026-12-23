/**
 * Order of operations, the merge machine (E1-P2; plan §E): step mode (two different valid first taps both accepted; a
 * wrong first tap is tagged on the spot) and final mode at solo. Oracles: the tree's own values are recomputed here.
 */
import { test, expect, tid, onMath, levelMatrix, feedbackLine, missShown, SHOT, runByHook, expectSettled } from './p2-setup';
import { pickP2, P2_GAME_LEVELS } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { OpsSpec, OpsRef } from '../../src/core/math-types';

const ops = (s: unknown): OpsSpec => s as OpsSpec;
const isLeaf = (r: OpsRef) => 'leaf' in r;
const readyAtStart = (s: OpsSpec) => s.nodes.filter((n) => isLeaf(n.left) && isLeaf(n.right)).map((n) => n.id);
const digitTaps = (v: number) => String(v).split('').map((d) => `mkey-${d}`);

async function tapAll(game: any, ids: string[]): Promise<void> { for (const id of ids) await game.tapTestid(id); }

test('every tree value is consistent: each node = left op right, the root = the answer (integer oracle)', async ({ game }) => {
  await onMath(game);
  for (const level of P2_GAME_LEVELS.ops) {
    const hit = pickP2({ label: level, items: [level], steps: ['plain'], where: (s) => s.game === 'ops' });
    const s = ops(hit.spec);
    const val = (r: OpsRef): number => ('leaf' in r ? (s.tokens[r.leaf] as { v: number }).v : s.nodes.find((n) => n.id === r.node)!.value);
    for (const n of s.nodes) {
      const a = val(n.left), b = val(n.right);
      const want = n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '×' ? a * b : a / b;
      expect(n.value, `${level}: node ${JSON.stringify(n)}`).toBe(want);
    }
    expect(s.nodes.find((n) => n.id === s.root)!.value).toBe(s.answer);
  }
});

test.describe('step mode', () => {
  test('two different valid first taps are both accepted (an expression with two independent operations)', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = pickP2({ label: 'ops step with 2 ready ops', items: P2_GAME_LEVELS.ops, steps: ['plain'], seeds: 300, where: (s) => s.game === 'ops' && s.mode === 'step' && readyAtStart(s).length >= 2 });
    const s = ops(hit.spec);
    const ready = readyAtStart(s);
    // exercise A starts with the first ready op, exercise B (same ref) with the last one
    for (const first of [ready[0]!, ready[ready.length - 1]!]) {
      await game.openMath(hit.ref);
      const byId = new Map(s.nodes.map((n) => [n.id, n]));
      await game.tapTestid(`ops-op-${first}`);
      await expect(page.locator(tid('exercise-feedback')), 'a valid first tap is not a miss').toHaveCount(0);
      await tapAll(game, [...digitTaps(byId.get(first)!.value), 'mkey-ok']);
      await page.waitForTimeout(200);
      expect(await missShown(page)).toBe(false);
      if (first === ready[0]) await page.screenshot({ path: `${SHOT}/e1p2-ops-step.png` });
      await game.tapSolution({ requery: true });
      await game.finishExercise(true);
      const out = await game.mathOutcome();
      expect(out.correct, `first tap ${first}`).toBe(true);
    }
    expect(t.errors).toEqual([]);
  });

  test('a wrong first tap (an operation that is not ready, + before ×) is tagged on the spot: a miss with a Hebrew line', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'ops step with a blocked op', items: P2_GAME_LEVELS.ops, steps: ['plain'], seeds: 300, where: (s) => s.game === 'ops' && s.mode === 'step' && s.nodes.some((n) => !(isLeaf(n.left) && isLeaf(n.right))) });
    const s = ops(hit.spec);
    const blocked = s.nodes.find((n) => !(isLeaf(n.left) && isLeaf(n.right)))!;
    const before = await game.state();
    await game.openMath(hit.ref);
    await game.tapTestid(`ops-op-${blocked.id}`);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible({ timeout: 6000 });
    const line = await feedbackLine(page);
    expect(line, 'the order slip is tagged right away').toBeTruthy();
    expect(line).toMatch(/[֐-׿]/);
    await page.screenshot({ path: `${SHOT}/e1p2-ops-wrong-first-tap.png` });
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    expect((await game.mathOutcome()).correct).toBe(false);
    expect((await game.state()).hearts).toBe(before.hearts - 1);
  });

  test('the matrix at every ops level: hook and real taps, right and wrong, timed', async ({ game }) => {
    await onMath(game);
    for (const level of ['m-ops.1', 'm-ops.3', 'm-ops.5'] as const) {
      const hit = pickP2({ label: level, items: [level], steps: ['plain'], where: (s) => s.game === 'ops' && s.mode === 'step' });
      await levelMatrix(game, hit.ref, { noTimed: level !== 'm-ops.3' });
    }
  });

  test('a right operation but a wrong value is a wrong entry (not the end): the exercise goes on after a correction', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'ops step', items: ['m-ops.1'], steps: ['plain'], where: (s) => s.game === 'ops' });
    await game.openMath(hit.ref);
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    await game.tapTestid(taps[0]!);
    await game.tapUntilMiss();
    await expect(page.locator(tid('exercise-expected'))).toBeVisible();
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    await game.mathOutcome();
    expectSettled(await runByHook(game, hit.ref, true), 'right');
  });
});

test.describe('final mode at solo', () => {
  test('only the keypad: no operation tiles to tap, the answer is the root value; by hook and real taps', async ({ game, page }) => {
    await onMath(game);
    const hit = pickP2({ label: 'ops final', items: P2_GAME_LEVELS.ops, steps: ['solo'], where: (s) => s.game === 'ops' && s.mode === 'final' });
    const s = ops(hit.spec);
    await game.openMath(hit.ref);
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    expect(taps).toEqual([...digitTaps(s.answer), 'mkey-ok']);
    await expect(page.locator('[data-testid^="ops-op-"]:is(button)')).toHaveCount(0);
    await page.screenshot({ path: `${SHOT}/e1p2-ops-final.png` });
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
    await levelMatrix(game, hit.ref);
  });
});
