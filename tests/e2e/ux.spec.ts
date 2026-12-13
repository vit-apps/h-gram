import { test, expect, tid } from './fixtures';

/** Rects (CSS px) of the elements that must stay readable while an exercise is shown. */
async function overlapWithToasts(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => el.getBoundingClientRect();
    const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const toasts = Array.from(document.querySelectorAll('[data-testid="toast"]'))
      .filter((t) => !t.classList.contains('toast-out') && getComputedStyle(t).opacity !== '0');
    const out: string[] = [];
    for (const sel of ['exercise-prompt', 'exercise-hint', 'exercise-hear']) {
      const el = document.querySelector(`[data-testid="${sel}"]`);
      if (!el || (el as HTMLElement).hidden) continue;
      const r = rect(el);
      if (r.width === 0) continue;
      for (const t of toasts) if (hit(r, rect(t))) out.push(`${sel} is covered by toast "${t.textContent}"`);
    }
    return { toasts: toasts.length, out };
  });
}

test('ux: toasts (achievements, level up) never cover the exercise prompt, hint or hear button', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-mining')).click();
  const bad: string[] = [];
  for (let i = 0; i < 5; i++) {
    await game.waitExercise();
    await page.waitForTimeout(300); // let the entrance animation settle
    const r = await overlapWithToasts(page);
    bad.push(...r.out.map((o) => `exercise ${i + 1}: ${o}`));
    if (i === 1) await page.screenshot({ path: 'test-results/screens/ux-toast-over-exercise.png' });
    await game.answer(true);
    await game.finishExercise(true);
  }
  expect(bad).toEqual([]);
});

test('ux: keyboard keys and tiles are at least 32px wide and 44px tall (kid fingers)', async ({ game, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await game.open();
  await game.setState((st) => { st.progress = {}; });
  await page.locator(tid('btn-mining')).click();
  await game.waitExercise();
  const spec = await game.currentExercise();
  const sizes = await page.evaluate(() => Array.from(document.querySelectorAll('.option, .tile, .kb-key, .word-chip, [data-testid="exercise-submit"]'))
    .filter((e) => (e as HTMLElement).offsetParent !== null)
    .map((e) => { const r = e.getBoundingClientRect(); return { cls: (e as HTMLElement).className, w: Math.round(r.width), h: Math.round(r.height) }; }));
  const tooSmall = sizes.filter((s) => s.w < 32 || s.h < 44);
  expect(tooSmall, `exercise type ${spec.type}`).toEqual([]);
});

test('ux: retrying a mob right after a miss is not covered by the "creature is still here" toast', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.night = { active: true, mobs: ['w-door'], lastNightDay: null, pendingMisses: [] }; });
  await game.go('night');
  await page.locator(tid('mob-fight-0')).click();
  await game.waitExercise();
  await game.answer(false);
  await page.locator(tid('exercise-continue')).click();
  await game.dismissAppleIfAny();
  await game.overlayGone();
  await page.locator(tid('mob-fight-0')).click(); // the toast invites exactly this
  await game.waitExercise();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/screens/ux-toast-over-mob-retry.png' });
  const r = await overlapWithToasts(page);
  expect(r.out).toEqual([]);
});
