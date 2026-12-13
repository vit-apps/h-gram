import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, latinLeaks, type Game } from './fixtures';
import { seedRichState, itemFor, EXERCISE_TYPES, showExercise } from './screen-setup';
import { REGISTRY, createListViaUi } from './helpers';
import type { ExerciseType } from '../../src/core/types';

/**
 * ADR-0041: the hear button says "שמעו" until the word has really played once, then "שמעו שוב";
 * the hint becomes a full-width clue sign ("רמז" tab) between the hear button and the stage.
 */
const OUT = 'test-results/screens';
const AUTOPLAY: ExerciseType[] = ['sound-alike', 'hear-tiles', 'hear-type', 'missing-word', 'dictation'];

/** Records the label/aria/heard state of the hear button the moment it is first created. */
async function watchFirstHearState(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    w.__firstHear = null;
    const read = () => {
      const b = document.querySelector('[data-testid="exercise-hear"]');
      if (b && !w.__firstHear) {
        w.__firstHear = {
          label: b.querySelector('.hear-label')?.textContent ?? b.textContent,
          aria: b.getAttribute('aria-label'),
          heard: b.getAttribute('data-heard'),
          spoken: (w.__spoken as string[]).length,
        };
      }
    };
    new MutationObserver(read).observe(document.body, { childList: true, subtree: true });
    read();
  });
}

async function prepareItem(game: Game, itemId: string, level: number): Promise<void> {
  await game.page.evaluate(([id, lvl, now]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    st.progress[id as string] = { level: lvl, box: 2, due: (now as number) + 9e9, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: now };
    hg.setState({ progress: st.progress, hearts: 5, night: { active: true, mobs: [id], lastNightDay: null, pendingMisses: [] } });
  }, [itemId, level, Date.now()] as const);
  await game.go('night');
  await game.page.locator(tid('mob-fight-0')).click();
  await game.waitExercise();
}

test.describe('hear button label (user request 1)', () => {
  for (const type of ['missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type', 'missing-word', 'dictation'] as ExerciseType[]) {
    test(`hear label flips from שמעו to שמעו שוב: ${type}`, async ({ game, page }) => {
      await game.open();
      await seedRichState(game);
      await watchFirstHearState(page);
      await showExercise(game, type);
      const hear = page.locator(tid('exercise-hear'));
      await expect(hear).toBeVisible();

      // the very first state of the button is always "שמעו", whatever the exercise type
      const first = await page.evaluate(() => (window as any).__firstHear);
      expect(first, 'hear button was created').not.toBeNull();
      expect(first.label).toBe('שמעו');
      expect(first.aria).toBe('שמעו את המילה');
      expect(first.heard).toBe('0');

      if (AUTOPLAY.includes(type)) {
        // autoplay starts after ~450 ms, then the same button already says "again"
        await expect.poll(async () => (await game.spoken()).length, { timeout: 5000 }).toBeGreaterThan(0);
        await expect(hear.locator('.hear-label')).toHaveText('שמעו שוב');
        await expect(hear).toHaveAttribute('aria-label', 'שמעו את המילה שוב');
        await expect(hear).toHaveAttribute('data-heard', '1');
      } else {
        // nothing is spoken first: it stays "שמעו" until the child taps it
        await page.waitForTimeout(900);
        expect(await game.spoken()).toEqual([]);
        await expect(hear.locator('.hear-label')).toHaveText('שמעו');
        await expect(hear).toHaveAttribute('aria-label', 'שמעו את המילה');
        await expect(hear).toHaveAttribute('data-heard', '0');
        await hear.click();
        await expect.poll(async () => (await game.spoken()).length).toBe(1);
        await expect(hear.locator('.hear-label')).toHaveText('שמעו שוב');
        await expect(hear).toHaveAttribute('aria-label', 'שמעו את המילה שוב');
        await expect(hear).toHaveAttribute('data-heard', '1');
      }
      // a further tap keeps "again" and speaks once more
      const n = (await game.spoken()).length;
      await hear.click();
      await expect.poll(async () => (await game.spoken()).length).toBe(n + 1);
      await expect(hear.locator('.hear-label')).toHaveText('שמעו שוב');
    });
  }

  test('the feedback screen hear button follows the same flag', async ({ game, page }) => {
    await game.open();
    await seedRichState(game);
    // missing-letter does not autoplay and the child never taps hear before answering
    await showExercise(game, 'missing-letter');
    expect(await game.spoken()).toEqual([]);
    await game.answer(false);
    const fb = page.locator(tid('feedback-hear'));
    await expect(fb).toBeVisible();
    // right after the wrong answer nothing has been spoken yet: "שמעו"
    await expect(fb).toContainText('שמעו');
    // the feedback reads the right spelling aloud once (~500 ms): then it says "again"
    await expect.poll(async () => (await game.spoken()).length, { timeout: 5000 }).toBeGreaterThan(0);
    await expect(fb).toContainText('שמעו שוב');
    await expect(fb).toHaveAttribute('aria-label', 'שמעו את המילה שוב');
    await expect(fb).toHaveAttribute('data-heard', '1');
    await page.locator(tid('exercise-continue')).click();
    await game.dismissAppleIfAny();
  });

  test('a blocked voice never shows "again": no Hebrew voice means the button is hidden', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'he-IL', viewport: { width: 360, height: 640 }, hasTouch: true });
    const page = await ctx.newPage();
    const { stubSpeech, Game } = await import('./fixtures');
    await stubSpeech(page, false);
    const g = new Game(page);
    await g.open();
    await seedRichState(g);
    await showExercise(g, 'missing-letter');
    expect(await page.locator(tid('exercise-hear')).isVisible()).toBe(false);
    await ctx.close();
  });
});

test.describe('clue sign (user request 2)', () => {
  const VIEWPORTS = [
    { name: '412', width: 412, height: 915, font: 22 },
    { name: '360', width: 360, height: 640, font: 20 },
  ];

  for (const vp of VIEWPORTS) {
    test.describe(`${vp.width}x${vp.height}`, () => {
      test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: vp.width, height: vp.height }); });

      for (const type of ['missing-letter', 'pick-correct', 'scramble', 'sound-alike', 'hear-tiles', 'hear-type'] as ExerciseType[]) {
        test(`clue sign layout on ${type}`, async ({ game, page }) => {
          mkdirSync(OUT, { recursive: true });
          await game.open();
          await seedRichState(game);
          const spec = await showExercise(game, type);
          // hear-tiles and hear-type now carry the hint too
          expect(spec.hint, `${type} spec has a hint`).toBeTruthy();
          await page.waitForTimeout(700);

          const card = page.locator(`${tid('exercise')} .hint-card`);
          await expect(card).toBeVisible();
          await expect(card.locator('.hint-tab')).toHaveText('רמז');
          await expect(card.locator('.hint-text')).toHaveText(spec.hint);

          const m = await page.evaluate(() => {
            const q = (s: string) => document.querySelector(s) as HTMLElement | null;
            const r = (el: HTMLElement | null) => (el ? el.getBoundingClientRect() : null);
            const ov = q('[data-testid="exercise"]')!;
            const card = q('[data-testid="exercise"] .hint-card')!;
            const text = q('[data-testid="exercise"] .hint-text')!;
            const cs = getComputedStyle(text);
            const tab = q('[data-testid="exercise"] .hint-tab')!;
            const lineH = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
            return {
              prompt: r(q('[data-testid="exercise-prompt"]')),
              hear: r(q('[data-testid="exercise-hear"]')),
              card: r(card),
              stage: r(q('[data-testid="exercise-stage"]')),
              ov: r(ov),
              font: parseFloat(cs.fontSize),
              weight: parseInt(cs.fontWeight, 10),
              color: cs.color,
              bg: getComputedStyle(card).backgroundColor,
              borderW: parseFloat(getComputedStyle(card).borderTopWidth),
              textLines: Math.round(text.getBoundingClientRect().height / lineH),
              clipped: text.scrollWidth > text.clientWidth + 1 || text.scrollHeight > text.clientHeight + 2,
              ellipsis: cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '',
              tabVisible: !!tab && tab.getBoundingClientRect().width > 0,
              docScrollsY: ov.scrollHeight > ov.clientHeight + 1,
            };
          });
          // order: prompt, hear button, clue sign, stage
          expect(m.prompt!.bottom).toBeLessThanOrEqual(m.hear!.top + 1);
          expect(m.hear!.bottom).toBeLessThanOrEqual(m.card!.top + 1);
          expect(m.card!.bottom).toBeLessThanOrEqual(m.stage!.top + 1);
          // full width (minus the screen padding), inside the viewport
          expect(m.card!.width).toBeGreaterThanOrEqual(vp.width * 0.84);
          expect(m.card!.left).toBeGreaterThanOrEqual(0);
          expect(m.card!.right).toBeLessThanOrEqual(vp.width + 1);
          // big, bold, dark on light, thick edge
          expect(m.font).toBe(vp.font);
          expect(m.weight).toBeGreaterThanOrEqual(700);
          expect(m.borderW).toBeGreaterThanOrEqual(3);
          expect(m.tabVisible).toBe(true);
          expect(m.clipped, 'hint text never clipped').toBe(false);
          expect(m.textLines, 'at most two lines').toBeLessThanOrEqual(2);
          const rgb = (s: string) => (s.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
          const lum = (c: number[]) => (0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!) / 255;
          expect(lum(rgb(m.color)), 'dark text').toBeLessThan(0.3);
          expect(lum(rgb(m.bg)), 'light parchment').toBeGreaterThan(0.65);
          if (type === 'hear-type') expect(m.docScrollsY, 'hear-type with the keyboard fits without scrolling').toBe(false);
          expect(await latinLeaks(page)).toEqual([]);
          await page.screenshot({ path: `${OUT}/clue-${type}@${vp.name}.png` });
        });
      }

      test('the longest bank hint wraps to two lines and is never truncated', async ({ game, page }) => {
        const words = (REGISTRY.all().filter((i) => i.source === 'builtin' && i.kind === 'word' && (i as any).hint)) as any[];
        const longest = words.slice().sort((a, b) => (b.hint!.length - a.hint!.length))[0]!;
        expect(longest.hint!.length).toBeLessThanOrEqual(32);
        await game.open();
        // scramble keeps every word of 3-6 letters; use the generic item path through a night mob
        const level = longest.text.length >= 5 ? 1 : 0;
        await prepareItem(game, longest.id, level);
        await page.waitForTimeout(500);
        const info = await page.evaluate(() => {
          const t = document.querySelector('[data-testid="exercise"] .hint-text') as HTMLElement | null;
          if (!t) return null;
          const cs = getComputedStyle(t);
          const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
          return { text: t.textContent, lines: Math.round(t.getBoundingClientRect().height / lh), clipped: t.scrollHeight > t.clientHeight + 2 || t.scrollWidth > t.clientWidth + 1 };
        });
        expect(info?.text).toBe(longest.hint);
        expect(info!.lines).toBeLessThanOrEqual(2);
        expect(info!.clipped).toBe(false);
        await page.screenshot({ path: `${OUT}/clue-longest@${vp.name}.png` });
      });
    });
  }

  test('the clue sign is hidden on the feedback screen (it shows the answer)', async ({ game, page }) => {
    await game.open();
    await seedRichState(game);
    await showExercise(game, 'hear-type');
    await expect(page.locator(`${tid('exercise')} .hint-card`)).toBeVisible();
    await game.answer(false);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    await expect(page.locator(`${tid('exercise')} .hint-card`)).toBeHidden();
    await page.locator(tid('exercise-continue')).click();
    await game.dismissAppleIfAny();
  });

  test('a parent word without a hint shows no card, and nothing breaks', async ({ game, page }) => {
    await game.open();
    await createListViaUi(game, 'בדיקה', 'מחברת\nשולחן\nמקלדת');
    const id: string = (await game.state()).parentLists[0].items[0].id;
    await prepareItem(game, id, 5);
    const spec = await game.currentExercise();
    expect(spec.hint ?? null).toBeNull();
    await expect(page.locator(`${tid('exercise')} .hint-card`)).toHaveCount(0);
    await expect(page.locator(tid('exercise-hear'))).toBeVisible();
    expect(await latinLeaks(page)).toEqual([]);
  });

  test('every exercise type renders (the sentence types have no clue sign)', async ({ game, page }) => {
    await game.open();
    await seedRichState(game);
    for (const type of ['find-mob', 'missing-word', 'dictation', 'broken-ai'] as ExerciseType[]) {
      const spec = await showExercise(game, type);
      const hasHint = 'hint' in spec && !!spec.hint;
      await expect(page.locator(`${tid('exercise')} .hint-card`)).toHaveCount(hasHint ? 1 : 0);
      await game.answer(false);
      await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
      await page.locator(tid('exercise-continue')).click();
      await game.dismissAppleIfAny();
    }
    void itemFor; void EXERCISE_TYPES;
  });
});
