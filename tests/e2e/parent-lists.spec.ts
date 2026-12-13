import { test, expect, tid, latinLeaks } from './fixtures';
import { createListViaUi, hebrewTextPng, passGate } from './helpers';

test('parents: the gate rejects a wrong answer and admits the right one', async ({ game, page }) => {
  await game.open();
  await game.go('parent-gate');
  await page.locator(tid('gate-key-1')).click();
  await page.locator(tid('gate-submit')).click();
  await expect(page.locator(tid('gate-msg'))).not.toBeEmpty();
  expect(await game.screen()).toBe('parent-gate');
  await passGate(game);
});

test('parents: holding the gear for a second opens the gate; a short tap only hints', async ({ game, page }) => {
  await game.open();
  const gear = page.locator(tid('parents-entry'));
  await gear.click(); // quick tap
  expect(await game.screen()).toBe('world');
  const box = (await gear.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1300);
  await page.mouse.up();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-gate');
});

/** Review Focus #1: nikud, punctuation, numbering, bullets, mixed Latin, blank lines. */
test('parent lists: messy pasted text becomes clean Hebrew items', async ({ game, page }) => {
  await game.open();
  await passGate(game);
  await page.locator(tid('home-lists')).click();
  await page.locator(tid('new-title')).fill('בדיקה');
  const messy = [
    '1. שׁוּלְחָן,',
    '',
    '• כיסא',
    'hello',
    '3) מחברת  ',
    'שולחן',
    '- הילד קרא ספר.',
    '   ',
    'English words only',
    'ספר hello',
  ].join('\n');
  await page.locator(tid('new-text')).fill(messy);
  await page.locator(tid('review-btn')).click();
  const panel = page.locator(tid('review-panel'));
  await expect(panel).toBeVisible();
  const chips = (await panel.locator('.pa-chip-item').allInnerTexts()).map((s) => s.trim());
  expect(chips).toContain('שולחן'); // numbering, comma and nikud gone, duplicate merged
  expect(chips.filter((c) => c === 'שולחן').length).toBe(1);
  expect(chips).toContain('כיסא');
  expect(chips).toContain('מחברת');
  expect(chips).toContain('ספר');
  expect(chips).toContain('הילד קרא ספר');
  expect(chips.some((c) => /[A-Za-z]/.test(c))).toBe(false);
  expect(chips.some((c) => /[֑-ׇ]/.test(c))).toBe(false); // no nikud shown
  expect(chips.some((c) => /^[\d•\-.)]/.test(c))).toBe(false);
  // Latin-only lines are reported in Hebrew
  const rej = page.locator(tid('review-rejected'));
  await expect(rej).toBeVisible();
  const rejText = await rej.innerText();
  // a Hebrew count; the Latin lines themselves are never echoed back (review R7)
  expect(rejText).toMatch(/[א-ת]/);
  expect(rejText).not.toMatch(/[A-Za-z]/);
  await expect(page.locator(tid('review-rejected-count'))).toContainText('2');
  expect(await latinLeaks(page).then((l) => l.filter((x) => !/hello|English/.test(x)))).toEqual([]);

  await page.locator(tid('review-create')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-list-edit');
  const st = await game.state();
  const list = st.parentLists[0];
  expect(list.title).toBe('בדיקה');
  expect(list.items.length).toBe(5);
  const shulchan = list.items.find((i: any) => i.text === 'שולחן');
  expect(/[֑-ׇ]/.test(shulchan.speak ?? '')).toBe(true);
  expect(/[֑-ׇ]/.test(shulchan.text)).toBe(false);
});

test('parent lists: nothing usable shows a Hebrew notice; list can be toggled, edited and deleted', async ({ game, page }) => {
  await game.open();
  await passGate(game);
  await page.locator(tid('home-lists')).click();
  await page.locator(tid('new-text')).fill('hello\nworld');
  await page.locator(tid('review-btn')).click();
  await expect(page.locator(tid('parse-empty'))).toBeVisible();

  await page.locator(tid('new-text')).fill('כלב\nחתול');
  await page.locator(tid('review-btn')).click();
  await page.locator(tid('review-create')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'parent-list-edit');
  await page.locator(tid('edit-toggle')).click();
  expect((await game.state()).parentLists[0].active).toBe(false);
  await page.locator(tid('edit-toggle')).click();
  expect((await game.state()).parentLists[0].active).toBe(true);
  // hear button uses the voice
  await page.locator(tid('item-hear')).first().click();
  await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0);
  // delete an item
  await page.locator(tid('item-delete')).first().click();
  await expect.poll(async () => (await game.state()).parentLists[0].items.length).toBe(1);
  // delete the whole list
  await page.locator(tid('edit-delete-list')).click();
  await page.locator(tid('pa-confirm-ok')).click();
  await expect.poll(async () => (await game.state()).parentLists.length).toBe(0);
});

test('parent lists: parent items enter mining rounds', async ({ game, page }) => {
  await game.open();
  await createListViaUi(game, 'רשימה', 'כלב\nחתול\nסוס\nפרה\nעז\nכבשה');
  await game.go('world');
  await page.locator(tid('btn-mining')).click();
  const ids: string[] = [];
  for (let i = 0; i < 5; i++) ids.push((await game.answerAndClose(true)).itemId);
  expect(ids.some((id) => id.startsWith('p-'))).toBe(true);
});

test('parent lists: photo -> OCR text contains at least 60% of the words', async ({ game, page }) => {
  test.setTimeout(180_000);
  await game.open();
  await passGate(game);
  await page.locator(tid('home-lists')).click();
  const words = ['שולחן', 'כיסא', 'מחברת', 'עיפרון', 'חלון'];
  const png = await hebrewTextPng(page, words);
  await page.locator(tid('photo-input')).setInputFiles({ name: 'list.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator(tid('ocr-done')).or(page.locator(tid('ocr-fail'))).or(page.locator(tid('ocr-empty'))))
    .toBeVisible({ timeout: 150_000 });
  await expect(page.locator(tid('ocr-done'))).toBeVisible();
  const text = await page.locator(tid('new-text')).inputValue();
  const norm = (s: string) => s.replace(/[֑-ׇ]/g, '');
  const found = words.filter((w) => norm(text).includes(w));
  expect(found.length / words.length, `OCR text: ${JSON.stringify(text)}`).toBeGreaterThanOrEqual(0.6);
});

test('parent progress and guide render', async ({ game, page }) => {
  await game.open();
  await passGate(game);
  await page.locator(tid('home-progress')).click();
  await expect(page.locator(tid('tile-exercises'))).toBeVisible();
  await page.locator(tid('pa-back')).click();
  await page.locator(tid('home-guide')).click();
  await expect(page.locator(tid('guide-sec-0'))).toBeVisible();
});
