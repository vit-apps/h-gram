import { test, expect, ALL_SCREENS, horizontalOverflow, tid } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';

for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
  test(`rtl: document is RTL Hebrew and no horizontal scroll on every screen at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await game.open();
    expect(await page.evaluate(() => document.dir)).toBe('rtl');
    expect(await page.evaluate(() => document.documentElement.getAttribute('dir'))).toBe('rtl');
    await seedRichState(game);
    const bad: string[] = [];
    for (const id of ALL_SCREENS) {
      await visitScreen(game, id);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${id}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction), `${id} direction`).toBe('rtl');
    }
    expect(bad).toEqual([]);
  });

  test(`rtl: exercise overlays fit ${vp.width}x${vp.height} (no horizontal scroll, keyboard visible)`, async ({ game, page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await game.open();
    await seedRichState(game);
    const bad: string[] = [];
    for (const type of EXERCISE_TYPES) {
      await showExercise(game, type);
      await page.waitForTimeout(250);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${type}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      // the overlay itself must fit the viewport vertically so controls stay reachable
      const r = await page.evaluate(() => {
        const ov = document.querySelector('[data-testid="exercise"]')!;
        const b = ov.getBoundingClientRect();
        let low = 0;
        ov.querySelectorAll('button').forEach((el) => {
          const rr = el.getBoundingClientRect();
          if (rr.width > 0 && rr.height > 0 && getComputedStyle(el).visibility !== 'hidden') low = Math.max(low, rr.bottom);
        });
        return { bottom: b.bottom, ih: window.innerHeight, lowestButton: low, scrollH: ov.scrollHeight, clientH: ov.clientHeight };
      });
      if (r.lowestButton > r.ih + 1) bad.push(`${type}: a button is below the fold (${Math.round(r.lowestButton)} > ${r.ih})`);
      await game.answer(true);
      await game.overlayGone();
    }
    expect(bad).toEqual([]);
  });
}
