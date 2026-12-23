/**
 * Word problems, the villager stories (E1-P2; plan §E): guided plan tile + steps, the 🔊 button sets `replayed`, the
 * name tile (W6, "who"), and "never timed in a fast night creature". Every level: hook and real taps, right and wrong.
 */
import { test, expect, tid, onMath, levelMatrix, SHOT, learnFacts } from './p2-setup';
import { pickP2 } from './p2-helpers';
import { trackErrors } from './fixtures';
import type { WordSpec, MathPart } from '../../src/core/math-types';

const word = (s: unknown): WordSpec => s as WordSpec;

test('the steps are arithmetic-consistent and the last result is the answer (integer oracle) at every word level', async ({ game }) => {
  await onMath(game);
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const hit = pickP2({ label: `word.${n}`, items: [`m-word.${n}` as 'm-word.1'], steps: ['plain'], where: (s) => s.game === 'word' });
    const s = word(hit.spec);
    for (const st of s.steps) {
      const want = st.op === '+' ? st.a + st.b : st.op === '-' ? st.a - st.b : st.op === '×' ? st.a * st.b : st.a / st.b;
      expect(st.result, `word.${n}: ${st.a} ${st.op} ${st.b}`).toBe(want);
      expect(Number.isInteger(st.result) && st.result >= 0).toBe(true);
    }
    if (n !== 6 && n !== 4) expect(s.steps[s.steps.length - 1]!.result).toBe(s.answer);
  }
});

test.describe('guided', () => {
  test('a plan tile first (which exercise solves it), then the step boxes; by hook and real taps with partResults', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    const hit = pickP2({ label: 'word.1 guided', items: ['m-word.1'], steps: ['guided'], where: (s) => s.game === 'word' });
    const s = word(hit.spec);
    expect(s.parts[0]!.kind).toBe('tile');
    expect(s.parts[0]!.key).toBe('plan');
    await game.openMath(hit.ref);
    await expect(page.locator(tid('word-story'))).toBeVisible();
    await expect(page.locator(tid('word-opt-0'))).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOT}/e1p2-word1-guided.png` });
    const taps = (await game.mathTaps())!.map((x) => x.testid);
    expect(taps[0]).toBe(`word-opt-${(s.parts[0] as Extract<MathPart, { kind: 'tile' }>).answer}`);
    await game.answer(true);
    await game.finishExercise(true);
    await game.mathOutcome();
    await levelMatrix(game, hit.ref, { parts: true });
    expect(t.errors).toEqual([]);
  });

  test('a wrong plan tile is a miss: the first wrong part ends the exercise, partResults shows how far the child got', async ({ game }) => {
    await onMath(game);
    const hit = pickP2({ label: 'word.2 guided', items: ['m-word.2'], steps: ['guided'], where: (s) => s.game === 'word' });
    await game.openMath(hit.ref);
    await game.tapUntilMiss();
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    const out = await game.mathOutcome();
    expect(out.correct).toBe(false);
    expect(out.partResults![0]).toBe(false);
  });
});

test.describe('plain and solo', () => {
  test('plain: an operation tile and its number per step; solo: only the answer box', async ({ game }) => {
    await onMath(game);
    const plain = pickP2({ label: 'word.5 plain', items: ['m-word.5'], steps: ['plain'], where: (s) => s.game === 'word' });
    expect(word(plain.spec).parts.filter((p) => p.kind === 'tile')).toHaveLength(word(plain.spec).steps.length);
    await levelMatrix(game, plain.ref, { parts: true, noTimed: true });
    const solo = pickP2({ label: 'word.3 solo', items: ['m-word.3'], steps: ['solo'], where: (s) => s.game === 'word' });
    expect(word(solo.spec).parts).toHaveLength(1);
    expect((word(solo.spec).parts[0] as { answer: number }).answer).toBe(word(solo.spec).answer);
    await levelMatrix(game, solo.ref, { parts: true });
  });
});

test('the 🔊 button reads the story aloud and sets `replayed` on the outcome', async ({ game, page }) => {
  await onMath(game);
  const hit = pickP2({ label: 'word.1 plain', items: ['m-word.1'], steps: ['plain'], where: (s) => s.game === 'word' });
  await game.openMath(hit.ref);
  const hear = page.locator(tid('word-hear'));
  await expect(hear, 'the speech stub is on, so the button is offered').toBeVisible();
  await hear.tap();
  await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0);
  const said = (await game.spoken()).join(' ');
  expect(said).toMatch(/[֐-׿]/);
  await game.answer(true);
  await game.finishExercise(true);
  const out = await game.mathOutcome();
  expect(out.correct).toBe(true);
  expect(out.replayed, 'the 🔊 press is recorded').toBe(true);
});

test('without pressing 🔊 the outcome is not marked replayed', async ({ game }) => {
  await onMath(game);
  const hit = pickP2({ label: 'word.1 plain', items: ['m-word.1'], steps: ['plain'], where: (s) => s.game === 'word' });
  await game.openMath(hit.ref);
  await game.answer(true);
  await game.finishExercise(true);
  expect((await game.mathOutcome()).replayed).toBeFalsy();
});

test('the name tile (who), W6: the child picks the villager; a wrong name misses; the tile is a Hebrew name', async ({ game, page }) => {
  await onMath(game);
  const hit = pickP2({ label: 'word.6 with a who tile', items: ['m-word.6'], steps: ['plain', 'solo'], where: (s) => s.game === 'word' && s.parts.some((p) => p.key === 'who') });
  const s = word(hit.spec);
  const who = s.parts.find((p) => p.key === 'who') as Extract<MathPart, { kind: 'tile' }>;
  expect(who.options).toHaveLength(2);
  await game.openMath(hit.ref);
  await game.tapSolution({ upTo: (await game.mathTaps())!.length - 1 });
  await expect(page.locator(tid('word-opt-0'))).toBeVisible();
  await expect(page.locator(tid('word-opt-0'))).toContainText(/[֐-׿]/);
  await page.screenshot({ path: `${SHOT}/e1p2-word6-who.png` });
  await game.tapSolution({ requery: true });
  await game.finishExercise(true);
  expect((await game.mathOutcome()).correct).toBe(true);
  await levelMatrix(game, hit.ref, { parts: true, noTimed: true });
});

test('a word problem creature in the night burns no fuse and has no fast badge; a fast fact in the same night does', async ({ game, page }) => {
  // The selection rule (pickFastMobs never picks m-word.*) is unit-tested in tests/unit/core/timer.test.ts; the night
  // cannot be started naturally from here, so the fast list is set by the forceNight hook for the fact only.
  await onMath(game);
  await game.setState((s) => { s.night.lastNightDay = '2026-01-01'; });
  await learnFacts(game, ['f-2x5'], 2);
  await game.learnMath(['m-word.1', 'm-add.1']);
  await game.forceNight(['m-word.1', 'f-2x5'], ['f-2x5']);
  await game.go('night');
  const cards = await page.locator(tid('mob-card')).evaluateAll((els) => els.map((e) => ({ item: (e as HTMLElement).dataset.item, fast: (e as HTMLElement).dataset.fast })));
  const wordIdx = cards.findIndex((c) => c.item === 'm-word.1');
  expect(wordIdx).toBeGreaterThanOrEqual(0);
  expect(cards[wordIdx]!.fast).toBe('false');
  await page.locator(tid(`mob-fight-${wordIdx}`)).tap();
  await game.waitExercise();
  expect(await game.fuse(), 'no fuse for the story').toBeNull();
  await expect(page.locator(tid('fast-mob-badge'))).toHaveCount(0);
  await expect(page.locator(tid('word-story'))).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/e1p2-word-night-fight.png` });
  await game.answer(true);
  await game.finishExercise(true);
  const i = await page.locator(tid('mob-card')).evaluateAll((els) => els.findIndex((e) => (e as HTMLElement).dataset.item === 'f-2x5'));
  await page.locator(tid(`mob-fight-${i}`)).tap();
  await game.waitExercise();
  expect(await game.waitFuse()).toBeTruthy();
  await game.answer(true);
  await game.finishExercise(true);
});
