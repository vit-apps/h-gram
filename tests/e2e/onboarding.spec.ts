import { test, expect, tid, trackErrors, latinLeaks } from './fixtures';

test('onboarding: 3 steps by real taps ends in the world', async ({ game, page }) => {
  const t = trackErrors(page);
  await game.open({ onboarded: false });
  expect(await game.screen()).toBe('onboarding');
  await expect(page.locator(tid('onboarding-step'))).toContainText('1');

  // step 1: sound test speaks Hebrew through the (stubbed) voice
  await page.locator(tid('onboarding-sound')).click();
  await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0);
  await expect(page.locator(tid('onboarding-novoice'))).toHaveCount(0);
  await page.locator(tid('onboarding-next')).click();

  // step 2: name with OUR keyboard; the OS keyboard must never open
  await expect(page.locator(tid('onboarding-step'))).toContainText('2');
  expect(await page.locator('input, textarea').count()).toBe(0);
  await game.typeOnKeyboard('דנה');
  await expect(page.locator(tid('name-line'))).toHaveAttribute('data-value', 'דנה');
  await page.locator(tid('key-submit')).click();

  // step 3: one tutorial exercise, answered by taps
  await game.solveByTaps(false);
  await page.waitForSelector(tid('exercise'), { state: 'detached' });
  await page.locator(tid('onboarding-finish')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

  const st = await game.state();
  expect(st.profile.onboarded).toBe(true);
  expect(st.profile.name).toBe('דנה');
  expect(await latinLeaks(page)).toEqual([]);
  expect(t.errors).toEqual([]);
});

test('onboarding: a wrong tutorial answer is gentle and still finishes', async ({ game, page }) => {
  await game.open({ onboarded: false });
  await page.locator(tid('onboarding-next')).click();
  await page.locator(tid('key-submit')).click(); // empty name is allowed
  await game.solveByTaps(true);
  await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
  // tutorial never costs hearts
  expect((await game.state()).hearts).toBe(5);
  await page.locator(tid('exercise-continue')).click();
  await page.locator(tid('onboarding-finish')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  expect((await game.state()).profile.name).not.toBe('');
});
