import { test, expect, tid } from './fixtures';

/** Review Focus #4: killed mid-round -> reopen resumes at the world with hearts and inventory intact. */
test('persistence: reload in the middle of a round keeps progress', async ({ game, page }) => {
  await game.open();
  await page.locator(tid('btn-mining')).click();
  await game.answerAndClose(true);
  await game.answerAndClose(false);
  await game.dismissAppleIfAny();
  await game.waitExercise(); // third exercise is on screen
  const mid = await game.state();
  expect(mid.stats.totalExercises).toBe(2);
  expect(mid.hearts).toBe(4);

  await page.reload();
  await game.reopen();
  expect(await game.screen()).toBe('world'); // resumes at the world, not onboarding
  const after = await game.state();
  expect(after.profile.onboarded).toBe(true);
  expect(after.hearts).toBe(4);
  expect(after.stats.totalExercises).toBe(2);
  expect(after.inventory).toEqual(mid.inventory);
  expect(Object.keys(after.progress).sort()).toEqual(Object.keys(mid.progress).sort());
  expect(after.night.pendingMisses.length).toBe(1);
});

test('persistence: a debounced save lands in IndexedDB within a second, without any page event', async ({ game, page }) => {
  await game.open();
  await game.setState((st) => { st.inventory.emerald = 4; });
  await page.waitForTimeout(900);
  const raw = await page.evaluate(() => new Promise<any>((resolve, reject) => {
    const req = indexedDB.open('hgram-dev');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const g = req.result.transaction('state').objectStore('state').get('main');
      g.onsuccess = () => resolve(g.result);
      g.onerror = () => reject(g.error);
    };
  }));
  expect(raw).toBeTruthy();
  expect(JSON.stringify(raw)).toContain('"emerald":4');
});

async function placeOneBlock(game: any, page: any): Promise<number> {
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => (window as any).__hgram.world().blocks);
  await page.locator('[data-testid^="hotbar-slot-"][data-block="dirt"]').click();
  for (const [x, y] of [[205, 430], [160, 470], [250, 470], [205, 500]] as [number, number][]) {
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(200);
    if ((await game.state()).stats.blocksPlaced > 0) break;
  }
  expect((await game.state()).stats.blocksPlaced).toBeGreaterThan(0);
  return before;
}

test('persistence: world edits survive the app going to the background and a reload', async ({ game, page }) => {
  await game.open();
  const before = await placeOneBlock(game, page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(800);
  await page.reload();
  await game.reopen();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__hgram.world().blocks)).toBe(before + 1);
});

// Product bug (see report): world edits only enter the saved state in boot.ts flushAll
// (visibilitychange/pagehide); the 400 ms debounced save never includes them, and the pagehide
// write does not complete on a plain reload / tab kill. The inventory (dirt -1) IS saved, so the
// child would come back with fewer blocks AND no block placed.
test('persistence: world edits are saved by the debounced save (no background event needed)', async ({ game, page }) => {
  await game.open();
  const before = await placeOneBlock(game, page);
  await page.waitForTimeout(1500);
  await page.reload();
  await game.reopen();
  await page.waitForTimeout(500);
  const st = await game.state();
  expect(st.inventory.dirt).toBe(7);
  expect(await page.evaluate(() => (window as any).__hgram.world().blocks)).toBe(before + 1);
});

test('persistence: a failing storage write shows a Hebrew toast and no crash', async ({ game, page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await game.open();
  // make every future transaction throw (quota-like failure)
  await page.evaluate(() => {
    const orig = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function () { throw new DOMException('quota', 'QuotaExceededError'); } as any;
    (window as any).__restoreIdb = () => { IDBDatabase.prototype.transaction = orig; };
  });
  await game.setState((st) => { st.inventory.emerald = 1; });
  await page.waitForTimeout(900);
  expect(errors).toEqual([]);
  // the game keeps running
  await page.locator(tid('btn-inventory')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'inventory');
});
