import { test, expect, tid } from './fixtures';
import { passGate } from './helpers';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('backup: export -> reset -> import restores progress, inventory and lists', async ({ game, page }) => {
  await game.open();
  // some progress: 2 answers + a block count + a parent list
  await page.locator(tid('btn-mining')).click();
  await game.answerAndClose(true);
  await game.answerAndClose(true);
  await game.go('world');
  await game.setState((st) => {
    st.inventory.diamond = 7;
    st.parentLists.push({ id: 'l-1', title: 'רשימה לגיבוי', createdAt: 1, active: true, questDone: false, items: [
      { id: 'p-l-1-1', kind: 'word', text: 'כלב', grade: 2, biome: 'meadow', tags: ['basic'], source: 'parent', listId: 'l-1' },
    ] });
  });
  const original = await game.state();

  await passGate(game);
  await page.locator(tid('home-settings')).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(tid('backup-export')).click(),
  ]);
  const dir = mkdtempSync(join(tmpdir(), 'hgram-backup-'));
  const file = join(dir, download.suggestedFilename() || 'backup.json');
  await download.saveAs(file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  expect(json.app).toBe('h-gram');
  expect(json.state.stats.totalExercises).toBe(2);
  expect(/[A-Za-z]/.test(download.suggestedFilename().replace(/\.json$/, '').replace(/[-0-9]/g, ''))).toBe(false); // Hebrew file name

  // nothing Latin may be shown to the parent after an export (the file name is part of the notice)
  await expect(page.locator(tid('settings-ok')).first()).toBeVisible();
  expect(await page.locator(tid('settings-ok')).first().innerText()).not.toMatch(/[A-Za-z]/);

  // reset (double confirm) -> back to onboarding with a clean slate
  await page.locator(tid('reset-btn')).click();
  await page.locator(tid('pa-confirm-ok')).click();
  await page.locator(tid('pa-confirm-ok')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'onboarding');
  let st = await game.state();
  expect(st.stats.totalExercises).toBe(0);
  expect(st.parentLists.length).toBe(0);
  expect(st.profile.onboarded).toBe(false);

  // import
  await game.go('parent-settings');
  await page.locator(tid('restore-input')).setInputFiles(file);
  await page.locator(tid('pa-confirm-ok')).click();
  await expect(page.locator(tid('settings-ok')).first()).toBeVisible();
  st = await game.state();
  expect(st.stats.totalExercises).toBe(original.stats.totalExercises);
  expect(st.inventory.diamond).toBe(7);
  expect(st.parentLists[0].title).toBe('רשימה לגיבוי');
  expect(st.profile.onboarded).toBe(true);
  expect(Object.keys(st.progress).sort()).toEqual(Object.keys(original.progress).sort());
  await game.go('world');
  expect((await page.evaluate(() => (window as any).__hgram.world())).blocks).toBeGreaterThan(100);
});

test('backup: a broken file is rejected in Hebrew and changes nothing', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory.diamond = 3; });
  await passGate(game);
  await page.locator(tid('home-settings')).click();
  const dir = mkdtempSync(join(tmpdir(), 'hgram-bad-'));
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, '{"not":"a backup"');
  await page.locator(tid('restore-input')).setInputFiles(bad);
  await page.locator(tid('pa-confirm-ok')).click();
  await expect(page.locator(tid('settings-error'))).toBeVisible();
  expect(await page.locator(tid('settings-error')).innerText()).toMatch(/[א-ת]/);
  expect((await game.state()).inventory.diamond).toBe(3);
});

test('backup: restoring a backup whose world is all air regrows the island', async ({ game, page }) => {
  await game.open();
  await passGate(game);
  await page.locator(tid('home-settings')).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator(tid('backup-export')).click()]);
  const dir = mkdtempSync(join(tmpdir(), 'hgram-air-'));
  const file = join(dir, 'air.json');
  await download.saveAs(file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  json.state.world.blocks = Buffer.alloc(Buffer.from(json.state.world.blocks, 'base64').length).toString('base64'); // all air
  writeFileSync(file, JSON.stringify(json));

  await page.locator(tid('restore-input')).setInputFiles(file);
  await page.locator(tid('pa-confirm-ok')).click();
  await expect(page.locator(tid('settings-ok')).first()).toBeVisible();
  await game.go('world');
  expect((await page.evaluate(() => (window as any).__hgram.world())).blocks).toBeGreaterThan(100);
  const blocks = (await game.state()).world.blocks as string;
  expect(Buffer.from(blocks, 'base64').some((b) => b !== 0)).toBe(true);
});
