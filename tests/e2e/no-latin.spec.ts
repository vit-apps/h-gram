import { test, expect, tid, ALL_SCREENS, latinLeaks } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';

test('no-latin: no Latin letters on any screen (text, aria-label, title, alt, placeholder)', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open();
  await seedRichState(game);
  const problems: string[] = [];
  for (const id of ALL_SCREENS) {
    await visitScreen(game, id);
    const leaks = await latinLeaks(page);
    leaks.forEach((l) => problems.push(`${id}: ${l}`));
  }
  expect(problems).toEqual([]);
});

test('no-latin: exercise overlays of every type are Hebrew only', async ({ game, page }) => {
  test.setTimeout(120_000);
  await game.open();
  await seedRichState(game);
  const problems: string[] = [];
  for (const type of EXERCISE_TYPES) {
    await showExercise(game, type);
    await page.waitForTimeout(300);
    (await latinLeaks(page)).forEach((l) => problems.push(`${type}: ${l}`));
    await game.answer(false);
    await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
    (await latinLeaks(page)).forEach((l) => problems.push(`${type}/feedback: ${l}`));
    await page.locator(tid('exercise-continue')).click();
    await game.dismissAppleIfAny();
  }
  expect(problems).toEqual([]);
});

test('no-latin: page title, manifest and the lang/dir attributes', async ({ game, page, request }) => {
  await game.open({ onboarded: false });
  expect(await page.title()).not.toMatch(/[A-Za-z]/);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('he');
  expect(await page.evaluate(() => document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '')).not.toMatch(/[A-Za-z]/);
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  for (const k of ['name', 'short_name', 'description']) expect(String(m[k] ?? ''), `manifest.${k}`).not.toMatch(/[A-Za-z]/);
  expect(m.dir).toBe('rtl');
  expect(m.lang).toMatch(/^he/);
});

/** ADR-0043 states: tutorial chip, action ring (with hint), glowing-rock goal chip, ore round and its summary. */
test('no-latin: tutorial, ring, glowing rock, ore round and summary are Hebrew only', async ({ game, page }) => {
  test.setTimeout(120_000);
  const { openFlat, tapCell, CENTER } = await import('./world-helpers');
  await openFlat(game, { tutorialDone: false, half: 6 });
  const problems: string[] = [];
  const check = async (what: string) => (await latinLeaks(page)).forEach((l) => problems.push(`${what}: ${l}`));
  await check('tutorial');
  await tapCell(page, CENTER + 1, 1, CENTER);
  await expect(page.locator(tid('action-ring'))).toBeVisible();
  await check('ring');
  await page.locator(tid('ring-close')).click();
  const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('gold-ore'));
  await page.waitForTimeout(300);
  await check('goal chip for the rock');
  await tapCell(page, ore.x, ore.y, ore.z);
  await expect(page.locator(tid('action-ring'))).toBeVisible({ timeout: 10_000 });
  await check('ore ring');
  await page.locator(tid('ring-break')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'mining');
  await game.waitExercise();
  await check('ore round exercise');
  await game.answer(true);
  await game.overlayGone();
  await game.answerAndClose(true);
  await game.answerAndClose(true);
  await expect(page.locator(tid('mining-summary'))).toBeVisible();
  await check('ore summary');
  expect(problems).toEqual([]);
});
