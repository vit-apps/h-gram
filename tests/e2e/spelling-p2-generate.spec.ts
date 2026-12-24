/**
 * Advanced spelling, exercise generation (E1-P2; plan §E): a grade-5 step-A word shows a named-misconception distractor in
 * pick-correct, and the feedback names the rule after the SECOND miss on the item, never after the first
 * (spelling-advanced-pedagogy §1.3). The oracle (which words have a named distractor) is computed here from the content
 * registry and the misconception rules, then compared with what the running app really shows.
 */
import { test, expect, tid, trackErrors, type Game } from './fixtures';
import { REGISTRY } from './helpers';
import { misconceptionDistractors } from '../../src/content/misconceptions';
import { normalizeSentence, normalizeWord } from '../../src/core/hebrew';
import type { ContentItem } from '../../src/core/types';

const SHOT = 'test-results/screens';

/** Built-in grade-5 words that have at least one named-misconception distractor. */
function namedWords(): { item: ContentItem; named: string[] }[] {
  return REGISTRY.all()
    .filter((i) => i.source === 'builtin' && i.kind === 'word' && i.grade === 5)
    .map((item) => ({ item, named: misconceptionDistractors(item).map((d) => normalizeSentence(d.text)) }))
    .filter((x) => x.named.length > 0);
}

/** One night fight on `item` at level 1 (pick-correct); returns the generated spec. */
async function fight(game: Game, item: ContentItem): Promise<any> {
  await game.page.evaluate(([id, now]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    st.progress[id as string] = { level: 1, box: 2, due: (now as number) + 9e9, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: now };
    hg.setState({ progress: st.progress, hearts: 5, night: { active: true, mobs: [id], lastNightDay: null, pendingMisses: [] } });
  }, [item.id, Date.now()] as const);
  await game.go('night');
  await game.page.locator(tid('mob-fight-0')).click();
  return game.waitExercise();
}

test('the content has grade-5 words with a named misconception (the oracle is not empty)', () => {
  const words = namedWords();
  expect(words.length, 'grade-5 words with a named distractor').toBeGreaterThan(5);
  for (const { item, named } of words.slice(0, 20)) {
    for (const n of named) expect(n, `${item.text}: a distractor is never the answer`).not.toBe(normalizeWord(item.text));
  }
});

test('pick-correct for a grade-5 word offers one of its named-misconception distractors', async ({ game, page }) => {
  const t = trackErrors(page);
  await game.open();
  const words = namedWords().slice(0, 6);
  let hits = 0;
  for (const { item, named } of words) {
    const spec = await fight(game, item);
    expect(spec.type, 'level 1 is pick-correct').toBe('pick-correct');
    expect(spec.options).toHaveLength(3);
    expect(spec.options).toContain(normalizeWord(item.text));
    const opts = (spec.options as string[]).map((o) => normalizeSentence(o));
    if (named.some((n) => opts.includes(n))) hits++;
    if (hits === 1) {
      // only one layer at a time: the exercise is up and the night picker under it is hidden
      await expect(page.locator(tid('exercise'))).toBeVisible();
      await expect(page.locator(tid('mob-list'))).toBeHidden();
      // capture after the overlay's fade-in has settled, never mid-transition
      await page.waitForFunction(() => {
        const ov = document.querySelector('.ex-overlay:not(.ex-out)');
        return !!ov && ov.getAnimations().every((a) => a.playState !== 'running');
      });
      await page.screenshot({ path: `${SHOT}/e1p2-spelling-pick-named.png` });
    }
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
  }
  expect(hits, 'a named distractor shows in every one of these pick-correct exercises').toBe(words.length);
  expect(t.errors).toEqual([]);
});

test('a word with no named misconception keeps the phase-1 distractors (3 options, none named)', async ({ game }) => {
  await game.open();
  const plain = REGISTRY.all().find((i) => i.source === 'builtin' && i.kind === 'word' && misconceptionDistractors(i).length === 0 && i.text.length === 5)!;
  const spec = await fight(game, plain);
  expect(spec.type).toBe('pick-correct');
  expect(spec.options).toHaveLength(3);
  await game.answer(true);
  await game.finishExercise(true);
});

test('the feedback names the rule after the second miss on an item, and not after the first', async ({ game, page }) => {
  await game.open();
  const { item } = namedWords()[0]!;
  // first miss: a quick "almost", no rule line
  await fight(game, item);
  await game.answer(false);
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
  await expect(page.locator(tid('spell-rule')), 'no rule after the first miss').toHaveCount(0);
  await game.finishExercise(false);
  await game.dismissAppleIfAny();
  // second miss on the same item: the rule is named in Hebrew
  await game.setState((s) => { s.hearts = 5; });
  await fight(game, item);
  await game.answer(false);
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOT}/e1p2-spelling-rule-after-second-miss.png` });
  const rule = page.locator(tid('spell-rule'));
  await expect(rule, 'the rule line after the second miss (spelling-advanced-pedagogy §1.3)').toBeVisible();
  expect(((await rule.textContent()) ?? '')).toMatch(/[֐-׿]/);
});
