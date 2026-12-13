import { test, expect } from './fixtures';

// Real thing: dist/ served under /preview/ (tests/e2e/serve-preview.mjs on 4175).
test('preview-namespace: under /preview/ the app uses the hgram-preview database and shows the ribbon', async ({ game, page }) => {
  await game.open({ path: 'http://127.0.0.1:4175/preview/', onboarded: false });
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(dbs).toContain('hgram-preview');
  expect(dbs).not.toContain('hgram-dev');
  expect(dbs).not.toContain('hgram-live');
  await expect(page.locator('.preview-ribbon')).toBeVisible();
  expect(await page.locator('.preview-ribbon').innerText()).toMatch(/[א-ת]/);
  expect(await page.locator('.preview-ribbon').innerText()).not.toMatch(/[A-Za-z]/);
});

test('preview-namespace: the dev server (127.0.0.1 at the root) uses hgram-dev and no ribbon', async ({ game, page }) => {
  await game.open({ onboarded: false });
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(dbs).toContain('hgram-dev');
  expect(dbs).not.toContain('hgram-preview');
  await expect(page.locator('.preview-ribbon')).toHaveCount(0);
});
