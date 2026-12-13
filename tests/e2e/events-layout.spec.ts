import { mkdirSync } from 'node:fs';
import { test, expect, tid, latinLeaks } from './fixtures';
import { addOffer, openEvent, puzzleFor, seedKnownWords } from './events-helpers';

/**
 * Layout guards for the event screens on the smallest phone (360x640): the crossword board must be
 * fully visible (not cut by the clue sign) when an entry is selected with the keyboard open.
 */
const OUT = 'test-results/screens';

test.describe('event layout at 360x640', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 360, height: 640 }); });

  test('crossword: every grid cell is visible or reachable by a visible scroll area, nothing cut half-way', async ({ game, page }) => {
    mkdirSync(OUT, { recursive: true });
    await game.open();
    await seedKnownWords(game);
    const offer = await addOffer(game, 'crossword', 'daily', 4242);
    const puzzle: any = await puzzleFor(game, offer);
    await openEvent(game, 'daily');
    await page.locator(tid('cw-clue-0')).click();
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const sign = document.querySelector('[data-testid="cw-sign"]') as HTMLElement | null;
      const cells = Array.from(document.querySelectorAll('[data-testid^="cw-cell-"]')) as HTMLElement[];
      const signTop = sign ? sign.getBoundingClientRect().top : window.innerHeight;
      const bad = cells
        .map((c) => ({ id: c.getAttribute('data-testid'), r: c.getBoundingClientRect() }))
        .filter(({ r }) => r.top < signTop && r.bottom > signTop + 1 ) // half hidden behind the sign
        .map(({ id }) => id);
      const lowest = Math.max(...cells.map((c) => c.getBoundingClientRect().bottom));
      return { signTop, lowest, bad };
    });
    expect(info.bad, `cells cut by the clue sign: ${info.bad.join(',')}`).toEqual([]);
    expect(info.lowest, 'the whole board fits above the clue sign').toBeLessThanOrEqual(info.signTop + 1);
    expect(puzzle.crossword.entries.length).toBeGreaterThan(0);
    expect(await latinLeaks(page)).toEqual([]);
    await page.screenshot({ path: `${OUT}/event-crossword-fit@360.png` });
  });
});
