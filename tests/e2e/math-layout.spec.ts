/**
 * E2 math-layout (plan Review Focus #5): the largest layouts at 360x640, with the keypad visible and no scroll.
 *
 *  - no sideways or vertical scroll, nothing cut off by a clipping parent, nothing under the keypad
 *  - math rows are direction:ltr and the digits are in visual left-to-right order (notebook order)
 *  - keypad keys >= 48 px, other tap targets >= 44 px, digits >= 40 px, no focusable text field
 *  - the same holds while the exercise is half done (carry/borrow blocks, entered digits) and after a miss
 *
 * Every state is also saved as test-results/screens/math-layout-<name>@<w>.png for the visual review.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, tid, latinLeaks, type Game } from './fixtures';
import { everyLevelCases, fitProblems, ltrProblems, settleFloats, smallestDigitFont, stressCases, type GameCase } from './math-e2-helpers';

const OUT = 'test-results/screens';
const VIEWPORTS = [{ width: 360, height: 640 }, { width: 412, height: 915 }];
const slug = (s: string) => s.replace(/[^a-zA-Z0-9֐-׿.]+/g, '-').replace(/^-|-$/g, '');

/**
 * The keypad rule is dynamic (as in math-p2-layout): when the next tap the game wants is a keypad key, the keypad must be on
 * screen, whole, keys >= 48 px; a tile or pick step (compare, the facts' choose form, the round/poly/order games, mul.6's
 * estimate, the word problem's plan tiles) needs none.
 */
async function usesKeypad(game: Game): Promise<boolean> {
  const taps = await game.mathTaps();
  return !!taps && taps.length > 0 && taps[0]!.testid.startsWith('mkey-');
}

async function shot(game: Game, name: string, w: number): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await game.page.screenshot({ path: `${OUT}/math-layout-${slug(name)}@${w}.png` });
}

test.describe('math layout', () => {
  for (const vp of VIEWPORTS) {
    test.describe(`${vp.width}x${vp.height}`, () => {
      test.beforeEach(async ({ game, page }) => {
        await page.setViewportSize(vp);
        await game.open();
        await game.switchIsland('math');
      });

      test('the largest layouts fit (empty, half done, finished, and after a miss)', async ({ game, page }) => {
        test.setTimeout(240_000);
        const cases = stressCases();
        expect(cases.length, 'the generators offer the stress cases').toBeGreaterThanOrEqual(8);
        // one line per distinct problem, with the states it was seen in
        const seen = new Map<string, Set<string>>();
        const problems: string[] = [];
        for (const c of cases) {
          await game.setState((st) => { st.hearts = 5; });
          const spec = await game.openMath(c.ref);
          await page.waitForTimeout(500);
          const keypad = await usesKeypad(game);
          const add = (state: string, list: string[]) => list.forEach((p) => {
            const key = `${c.name}: ${p}`;
            (seen.get(key) ?? seen.set(key, new Set()).get(key)!).add(state);
          });
          add('empty', await fitProblems(page, { keypad }));
          add('empty', await ltrProblems(page, spec as any));
          const font = await smallestDigitFont(page);
          if (font && font.px < 40) add('empty', [`digit font ${font.px}px < 40 at ${font.where}`]);
          await shot(game, `${c.name}-start`, vp.width);

          // half done: all but the last two taps, so entered digits, carry/borrow blocks and the help can show
          const taps = (await game.mathTaps()) ?? [];
          if (taps.length > 3) {
            await game.tapSolution({ upTo: taps.length - 2 });
            await page.waitForTimeout(450);
            await settleFloats(page);
            add('half', await fitProblems(page, { keypad }));
            add('half', await ltrProblems(page, spec as any, { operands: false }));
            const f2 = await smallestDigitFont(page);
            if (f2 && f2.px < 40) add('half', [`digit font ${f2.px}px < 40 at ${f2.where}`]);
            await shot(game, `${c.name}-half`, vp.width);
          }
          // a wrong entry (shake, help) must not break the layout either
          if (keypad && taps.length > 3) {
            await game.tapWrong();
            await page.waitForTimeout(300);
            await settleFloats(page);
            add('after a wrong digit', await fitProblems(page, { keypad }));
          }
          // end it as a miss: the feedback panel replaces the keypad
          await game.answer(false);
          await expect(page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-feedback')}`)).toBeVisible();
          await page.waitForTimeout(450);
          const fb = await page.evaluate(() => {
            const ov = document.querySelector('[data-testid="exercise"]:not(.ex-out)') as HTMLElement;
            const btn = ov.querySelector('[data-testid="exercise-continue"]') as HTMLElement;
            const exp = ov.querySelector('[data-testid="exercise-expected"]') as HTMLElement;
            const br = btn.getBoundingClientRect();
            const er = exp.getBoundingClientRect();
            return {
              btnBottom: br.bottom, btnH: br.height, ih: innerHeight, vw: innerWidth,
              expL: er.left, expR: er.right, expDir: getComputedStyle(exp).direction, expSW: exp.scrollWidth, expCW: exp.clientWidth,
              scroll: ov.scrollHeight > ov.clientHeight + 1,
            };
          });
          if (fb.btnBottom > fb.ih + 1) add('miss', ['the continue button is below the fold']);
          if (fb.btnH < 48) add('miss', [`the continue button is ${Math.round(fb.btnH)}px tall`]);
          if (fb.expL < -1 || fb.expR > fb.vw + 1 || fb.expSW > fb.expCW + 1) add('miss', ['the right answer is cut off']);
          if (fb.expDir !== 'ltr') add('miss', ['the right answer is not direction:ltr']);
          if (fb.scroll) add('miss', ['the overlay scrolls']);
          await shot(game, `${c.name}-miss`, vp.width);
          await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
          await game.overlayGone();
          await game.dismissAppleIfAny();
        }
        for (const [k, states] of seen) problems.push(`${k}  [${[...states].join(', ')}]`);
        expect(problems).toEqual([]);
      });

      test('every level of every skill fits at the plain step', async ({ game, page }) => {
        test.setTimeout(240_000);
        const problems: string[] = [];
        for (const c of everyLevelCases()) {
          const spec = await game.openMath(c.ref);
          await page.waitForTimeout(350);
          const keypad = await usesKeypad(game);
          (await fitProblems(page, { keypad })).forEach((p) => problems.push(`${c.name}: ${p}`));
          (await ltrProblems(page, spec as any)).forEach((p) => problems.push(`${c.name}: ${p}`));
          const font = await smallestDigitFont(page);
          if (font && font.px < 40) problems.push(`${c.name}: digit font ${font.px}px < 40 at ${font.where}`);
          expect(await latinLeaks(page), c.name).toEqual([]);
          await game.answer(true);
          await game.overlayGone();
        }
        expect(problems).toEqual([]);
      });
    });
  }

  test('the keypad has no focusable field and a tap never opens the phone keyboard', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await game.open();
    await game.switchIsland('math');
    await game.openMath({ itemId: 'm-add.1', step: 'plain', seed: 3 });
    expect(await page.locator('#overlay input, #overlay textarea, #ui input, #ui textarea, [contenteditable]').count()).toBe(0);
    // every key is a button with tabindex -1 and the focus is never moved into a field
    const keys = page.locator(`${tid('math-keypad')} button`);
    expect(await keys.count()).toBe(12);
    for (const tabindex of await keys.evaluateAll((els) => els.map((e) => e.getAttribute('tabindex')))) expect(tabindex).toBe('-1');
    await game.tapSolution({ upTo: 1 });
    const active = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['INPUT', 'TEXTAREA']).not.toContain(active);
  });

  test('keypad keys are in notebook order (1 2 3 4 5 / 6 7 8 9 0) whatever the page direction', async ({ game, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await game.open();
    await game.switchIsland('math');
    await game.openMath({ itemId: 'm-add.1', step: 'plain', seed: 3 });
    const pos = await page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('[data-testid^="mkey-"]')).map((e) => [e.getAttribute('data-testid'), e.getBoundingClientRect()]).map(([k, r]: any) => [k, { x: r.left, y: r.top }])));
    const row1 = ['1', '2', '3', '4', '5', 'back'].map((k) => pos[`mkey-${k}`]);
    const row2 = ['6', '7', '8', '9', '0', 'ok'].map((k) => pos[`mkey-${k}`]);
    for (const row of [row1, row2]) for (let i = 1; i < row.length; i++) expect(row[i].x).toBeGreaterThan(row[i - 1].x);
    expect(row2[0].y).toBeGreaterThan(row1[0].y);
  });
});
