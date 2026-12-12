import type { Page } from '@playwright/test';
import { createContentRegistry } from '../../src/content/registry';
import { expect, tid, type Game } from './fixtures';

/** Built-in content, read straight from the source banks (same data the game ships). */
export const REGISTRY = createContentRegistry();

/** Progress entry for an item that is well known and not due for a long time. */
export function knownProgress(level = 3, now = Date.now()) {
  return { level, box: 3, due: now + 30 * 86_400_000, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: now };
}

/** Pass the parents' gate with real taps on the numpad. */
export async function passGate(game: Game): Promise<void> {
  const p = game.page;
  await game.go('parent-gate');
  const q = (await p.locator(tid('gate-question')).textContent()) ?? '';
  const nums = q.match(/\d+/g)!.map(Number);
  const sum = nums[0]! + nums[1]! + nums[2]!;
  for (const d of String(sum)) await p.locator(tid(`gate-key-${d}`)).click();
  await p.locator(tid('gate-submit')).click();
  await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'parent-home');
}

/** Through the parents' UI: gate → lists → paste text → review → create. Ends on parent-list-edit. */
export async function createListViaUi(game: Game, title: string, text: string): Promise<void> {
  const p = game.page;
  await passGate(game);
  await p.locator(tid('home-lists')).click();
  await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'parent-lists');
  await p.locator(tid('new-title')).fill(title);
  await p.locator(tid('new-text')).fill(text);
  await p.locator(tid('review-btn')).click();
  await p.locator(tid('review-create')).click();
  await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'parent-list-edit');
}

/** Draw `lines` of Hebrew text on a white canvas inside the page and return PNG bytes. */
export async function hebrewTextPng(page: Page, lines: string[]): Promise<Buffer> {
  const b64 = await page.evaluate(async (ls) => {
    const c = document.createElement('canvas');
    const lh = 150;
    c.width = 1300;
    c.height = lh * ls.length + 80;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    g.font = '110px "Arial Hebrew", "Noto Sans Hebrew", Arial, sans-serif';
    g.direction = 'rtl';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    ls.forEach((l, i) => g.fillText(l, c.width - 60, 40 + lh * (i + 0.5)));
    return c.toDataURL('image/png').split(',')[1]!;
  }, lines);
  return Buffer.from(b64, 'base64');
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
