import { test, expect, tid } from './fixtures';
import { createListViaUi } from './helpers';

/**
 * Review R1: a night mob whose item leaves the content pool (its parent list is switched off or deleted)
 * used to be unbeatable: the night never ended and the boss stayed locked. Now the night is pruned.
 */
const worldView = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__hgram.world());

test('night orphan: deactivating the list of the only mob ends the night cleanly', async ({ game, page }) => {
  await game.open();
  await createListViaUi(game, 'רשימה', 'כלב\nחתול\nפרפר');
  const mobId = (await game.state()).parentLists[0].items[0].id as string;
  await game.setState((s) => {
    s.night = { active: true, mobs: [s.parentLists[0].items[0].id], lastNightDay: '2026-01-01', pendingMisses: [] };
    s.hearts = 5;
  });
  await game.go('parent-list-edit', { listId: (await game.state()).parentLists[0].id });
  expect((await game.state()).night.mobs).toEqual([mobId]);

  // the parent switches the list off through the real toggle
  await page.locator(tid('edit-toggle')).click();
  const st = await game.state();
  expect(st.parentLists[0].active).toBe(false);
  expect(st.night.mobs).toEqual([]);
  expect(st.night.active).toBe(false);
  expect(st.night.lastNightDay).toBe('2026-01-01'); // that night did happen: it isn't consumed again
  await expect.poll(async () => (await worldView(page)).night).toBe(false);
  await expect.poll(async () => (await worldView(page)).mobs).toBe(0);

  // the world isn't stuck: no night banner, the goal chip no longer says "fight the mobs"
  await game.go('world');
  await expect(page.locator(tid('night-banner'))).toHaveCount(0);
  // (the first-steps hint may hide the chip on a fresh save, so assert on the night goal not existing)
  await expect(page.locator('[data-testid="goal-chip"][data-goal="night"]')).toHaveCount(0);

  // and it survives a reload
  await game.reopen();
  const after = await game.state();
  expect(after.night.active).toBe(false);
  expect(after.night.mobs).toEqual([]);
});

test('night orphan: only the orphaned mob goes; the other mob can still be fought and brings the day', async ({ game, page }) => {
  await game.open();
  await createListViaUi(game, 'רשימה', 'כלב\nחתול');
  await game.setState((s) => {
    s.night = { active: true, mobs: [s.parentLists[0].items[0].id, 'w-door'], lastNightDay: '2026-01-01', pendingMisses: [s.parentLists[0].items[1].id] };
    s.hearts = 5;
  });
  await page.locator(tid('edit-toggle')).click();
  let st = await game.state();
  expect(st.night.mobs).toEqual(['w-door']);
  expect(st.night.pendingMisses).toEqual([]);
  expect(st.night.active).toBe(true);

  await game.go('night');
  await expect(page.locator(tid('mob-card'))).toHaveCount(1);
  await page.locator(tid('mob-fight-0')).click();
  await game.answerAndClose(true);
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  st = await game.state();
  expect(st.night.active).toBe(false);
  await expect.poll(async () => (await worldView(page)).night).toBe(false);
});

test('night orphan: deleting the list from the lists screen ends the night', async ({ game, page }) => {
  await game.open();
  await createListViaUi(game, 'רשימה', 'כלב\nחתול');
  await game.setState((s) => {
    s.night = { active: true, mobs: [s.parentLists[0].items[0].id], lastNightDay: '2026-01-01', pendingMisses: [] };
  });
  await page.locator(tid('edit-delete-list')).click();
  await page.locator(tid('pa-confirm-ok')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-lists');
  const st = await game.state();
  expect(st.parentLists.length).toBe(0);
  expect(st.night.active).toBe(false);
  expect(st.night.mobs).toEqual([]);
  await expect.poll(async () => (await worldView(page)).mobs).toBe(0);
});

test('night orphan: a save that already holds an orphaned mob is repaired when the world mounts', async ({ game, page }) => {
  await game.open();
  await createListViaUi(game, 'רשימה', 'כלב\nחתול');
  // the state a player of an older version could have: list off, mob still there
  await game.setState((s) => {
    s.parentLists[0].active = false;
    s.night = { active: true, mobs: [s.parentLists[0].items[0].id], lastNightDay: '2026-01-01', pendingMisses: [s.parentLists[0].items[1].id] };
  });
  await game.reopen();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  const st = await game.state();
  expect(st.night.active).toBe(false);
  expect(st.night.mobs).toEqual([]);
  expect(st.night.pendingMisses).toEqual([]);
  await expect(page.locator(tid('night-banner'))).toHaveCount(0);
  await expect.poll(async () => (await worldView(page)).night).toBe(false);
  await expect.poll(async () => (await worldView(page)).mobs).toBe(0);
});
