/**
 * Keyboard layout: the real device showed all three letter rows mirrored (dir=rtl inherited from .kb).
 * Layout SI-1452, left to right: קראטוןםפ / שדגכעיחלךף / זסבהנמצתץ ; bottom row stays RTL (⌫ right, ✔ left).
 * Geometry is asserted on real rendered boxes, not on the DOM order.
 */
import { test, expect, tid, latinLeaks, horizontalOverflow } from './fixtures';
import { seedRichState, showExercise } from './screen-setup';

const ROWS_LTR = ['קראטוןםפ', 'שדגכעיחלךף', 'זסבהנמצתץ'].map((r) => Array.from(r));

interface Box { key: string; cx: number; cy: number; w: number; h: number; left: number; right: number }

async function keyBoxes(page: import('@playwright/test').Page, selector: string): Promise<Box[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll<HTMLElement>(sel)).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        key: el.dataset.key ?? el.dataset.testid ?? el.textContent ?? '',
        cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, left: r.left, right: r.right,
      };
    });
  }, selector);
}

/** Keys of one row sorted by on-screen x, left to right. */
async function visualRow(page: import('@playwright/test').Page, rowClass: string): Promise<string[]> {
  const boxes = await keyBoxes(page, `${tid('keyboard')} .${rowClass} .kb-key`);
  return boxes.sort((a, b) => a.cx - b.cx).map((b) => b.key);
}

async function assertLayout(page: import('@playwright/test').Page, where: string): Promise<void> {
  // the three letter rows, left to right, exactly as on the Israeli phone keyboard
  for (let i = 0; i < 3; i++) {
    expect(await visualRow(page, `kb-row-${i + 1}`), `${where}: row ${i + 1} left-to-right`).toEqual(ROWS_LTR[i]);
  }
  // each row really is LTR; the bottom row and the keyboard root stay RTL
  const dirs = await page.evaluate(() => {
    const kb = document.querySelector('[data-testid="keyboard"]')!;
    const cd = (el: Element | null) => (el ? getComputedStyle(el).direction : 'missing');
    return {
      kb: cd(kb), r1: cd(kb.querySelector('.kb-row-1')), r2: cd(kb.querySelector('.kb-row-2')),
      r3: cd(kb.querySelector('.kb-row-3')), bottom: cd(kb.querySelector('.kb-row-bottom')),
    };
  });
  expect(dirs, `${where}: directions`).toEqual({ kb: 'rtl', r1: 'ltr', r2: 'ltr', r3: 'ltr', bottom: 'rtl' });

  // five final letters stand where the standard layout puts them
  const finals: Record<string, { row: number; index: number }> = {
    'ן': { row: 0, index: 5 }, 'ם': { row: 0, index: 6 }, 'ך': { row: 1, index: 8 }, 'ף': { row: 1, index: 9 }, 'ץ': { row: 2, index: 8 },
  };
  for (const [ch, pos] of Object.entries(finals)) expect(ROWS_LTR[pos.row]![pos.index]).toBe(ch);

  // ק at the far left of the top row; its row neighbour ר is to its right
  const top = await keyBoxes(page, `${tid('keyboard')} .kb-row-1 .kb-key`);
  const q = top.find((b) => b.key === 'ק')!;
  const r = top.find((b) => b.key === 'ר')!;
  const p = top.find((b) => b.key === 'פ')!;
  expect(q.cx, `${where}: ק left of ר`).toBeLessThan(r.cx);
  expect(q.cx, `${where}: ק is the leftmost of its row`).toBeLessThan(p.cx);

  // the rows stack top to bottom: row1 above row2 above row3 above the bottom row
  const ys = await page.evaluate(() => ['.kb-row-1', '.kb-row-2', '.kb-row-3', '.kb-row-bottom'].map((s) => {
    const r = document.querySelector(`[data-testid="keyboard"] ${s}`)!.getBoundingClientRect();
    return r.top;
  }));
  expect(ys).toEqual([...ys].sort((a, b) => a - b));

  // bottom row: ⌫ at the right edge, ✔ at the left edge (RTL start/end), and the letters are not clipped
  const back = (await keyBoxes(page, tid('key-backspace')))[0]!;
  const submit = (await keyBoxes(page, tid('key-submit')))[0]!;
  expect(back.cx, `${where}: ⌫ right of ✔`).toBeGreaterThan(submit.cx);
  const bottom = await keyBoxes(page, `${tid('keyboard')} .kb-row-bottom .kb-key`);
  expect(Math.max(...bottom.map((b) => b.cx))).toBe(back.cx);
  expect(Math.min(...bottom.map((b) => b.cx))).toBe(submit.cx);

  // every key is inside the viewport and big enough to hit with a thumb
  const vw = await page.evaluate(() => window.innerWidth);
  const all = await keyBoxes(page, `${tid('keyboard')} .kb-key`);
  for (const b of all) {
    expect(b.left, `${where}: key ${b.key} inside the left edge`).toBeGreaterThanOrEqual(-0.5);
    expect(b.right, `${where}: key ${b.key} inside the right edge`).toBeLessThanOrEqual(vw + 0.5);
    expect(b.w, `${where}: key ${b.key} width`).toBeGreaterThanOrEqual(24);
    expect(b.h, `${where}: key ${b.key} height`).toBeGreaterThanOrEqual(36);
  }
  // row widths: the widest row (10 keys) still fits without squashing the letters
  const row2 = await keyBoxes(page, `${tid('keyboard')} .kb-row-2 .kb-key`);
  expect(Math.max(...row2.map((b) => b.right))).toBeLessThanOrEqual(vw + 0.5);
  expect(Math.min(...row2.map((b) => b.left))).toBeGreaterThanOrEqual(-0.5);
}

for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
  test(`keyboard: letter rows read left to right, final letters in place, bottom row RTL (${vp.width}x${vp.height})`, async ({ game, page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(vp);
    await game.open();
    await seedRichState(game);
    await showExercise(game, 'hear-type');
    await expect(page.locator(tid('keyboard'))).toBeVisible();
    await page.waitForTimeout(300);
    await assertLayout(page, 'hear-type');
    expect(await latinLeaks(page)).toEqual([]);
    expect((await horizontalOverflow(page)).culprits).toEqual([]);
    await page.locator(tid('keyboard')).screenshot({ path: `test-results/screens/keyboard-rows@${vp.width}.png` });
    await page.screenshot({ path: `test-results/screens/keyboard-exercise@${vp.width}.png` });
  });
}

test('keyboard: real taps on the left-most letter of row 1 and the right-most key of row 3 type those letters', async ({ game, page }) => {
  test.setTimeout(90_000);
  await game.open();
  await seedRichState(game);
  await showExercise(game, 'hear-type');
  // pick keys by SCREEN position, not by data-key, so a mirrored layout would type the wrong letter
  const tapAt = async (row: number, which: 'left' | 'right') => {
    const boxes = (await keyBoxes(page, `${tid('keyboard')} .kb-row-${row} .kb-key`)).sort((a, b) => a.cx - b.cx);
    const b = which === 'left' ? boxes[0]! : boxes[boxes.length - 1]!;
    await page.mouse.click(b.cx, b.cy);
  };
  await tapAt(1, 'left');   // ק
  await tapAt(2, 'right');  // ף
  await tapAt(3, 'right');  // ץ
  await tapAt(3, 'left');   // ז
  const value = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="typed-line"]') as HTMLElement | null;
    return el?.getAttribute('data-value') ?? null;
  });
  expect(value).toBe('קףץז');
});

test('keyboard: onboarding name entry uses the same layout', async ({ game, page }) => {
  test.setTimeout(60_000);
  await game.open({ onboarded: false });
  await page.locator(tid('onboarding-next')).click();
  await expect(page.locator(tid('keyboard'))).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page.locator(tid('keyboard'))).toBeVisible();
  await assertLayout(page, 'onboarding');
  await page.screenshot({ path: 'test-results/screens/keyboard-onboarding.png' });
});
