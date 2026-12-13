/**
 * Helpers for the "tap is everything" island specs (ADR-0043).
 *
 * The islands the tests use are small FLAT worlds written into the save, so every cell the test taps is
 * known: layer y=0 is stone (protected floor), layers above are grass. The figure stands in the middle.
 * Taps are REAL touch taps (page.touchscreen.tap) at the screen position of a cell (__hgram.tapScreenOfCell).
 */
import type { Page } from '@playwright/test';
import { blockToByte } from '../../src/world/blocks-index';
import { expect, tid, type Game } from './fixtures';

export const CENTER = 16;
const SX = 32, SY = 16, SZ = 32;

export interface FlatOpts {
  /** Number of layers: y=0 stone, 1..layers-1 grass. Default 2 (the figure stands at y=2). */
  layers?: number;
  /** Half edge of the square island. Default 5 (11x11). */
  half?: number;
  /** Mark the tutorial finished (default true), so its chip never covers a tap. */
  tutorialDone?: boolean;
  /** Item counts merged into the bag (e.g. { grass: 5 }). */
  inventory?: Record<string, number>;
  /** Replace the whole bag with exactly these counts (use {} for an empty bag). */
  bag?: Record<string, number>;
  /** Extra state edits, serialised into the page (no closures). */
  state?: (st: any) => void;
}

function flatBlocks(layers: number, half: number): string {
  const data = new Uint8Array(SX * SY * SZ);
  for (let x = CENTER - half; x <= CENTER + half; x++) {
    for (let z = CENTER - half; z <= CENTER + half; z++) {
      for (let y = 0; y < layers; y++) data[x + z * SX + y * SX * SZ] = blockToByte(y === 0 ? 'stone' : 'grass');
    }
  }
  return Buffer.from(data).toString('base64');
}

/** Open the game on a small flat island (survives a reload; drops, ores and tutorial flags start empty). */
export async function openFlat(game: Game, opts: FlatOpts = {}): Promise<void> {
  const { layers = 2, half = 5, tutorialDone = true } = opts;
  await game.open();
  const blocks = flatBlocks(layers, half);
  await game.page.evaluate(([b, done, inv, bag]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    hg.setState({
      inventory: bag ? { ...(bag as Record<string, number>) } : { ...st.inventory, ...(inv as Record<string, number>) },
      world: { size: [32, 16, 32], blocks: b, avatar: { x: 16, z: 16 } },
      explore: { ...st.explore, drops: [], ores: [], tutorial: { walk: !!done, ring: !!done, skipped: !!done } },
    });
  }, [blocks, tutorialDone, opts.inventory ?? {}, opts.bag ?? null] as const);
  if (opts.state) await game.setState(opts.state);
  await game.page.evaluate(() => (window as any).__hgram.flush());
  await game.reopen();
  await settle(game.page);
}

/** Let the island render and the figure stand still. */
export async function settle(page: Page, ms = 700): Promise<void> {
  await page.waitForFunction(() => !!(window as any).__hgram?.world?.().blocks, null, { timeout: 15_000 });
  await page.waitForTimeout(ms);
}

export interface WorldDbg {
  blocks: number; mobs: number; night: boolean; fps: number;
  avatar: { x: number; y: number; z: number };
  walking: boolean; drops: number; ores: number; approaching: boolean;
}

export const dbg = (page: Page): Promise<WorldDbg> => page.evaluate(() => (window as any).__hgram.world());
export const explore = (page: Page): Promise<any> => page.evaluate(() => (window as any).__hgram.explore());

export async function waitIdle(page: Page, timeout = 9000): Promise<void> {
  await expect.poll(async () => (await dbg(page)).walking, { timeout }).toBe(false);
}

export function cellDist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Viewport px of the top face of a cell, and a check that the world canvas (not a HUD button) is under it. */
export async function screenOf(page: Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const r = await page.evaluate(([cx, cy, cz]) => {
    const p = (window as any).__hgram.tapScreenOfCell(cx, cy, cz);
    if (!p) return null;
    const el = document.elementFromPoint(p.x, p.y);
    return { ...p, onCanvas: el?.tagName === 'CANVAS', under: el ? `${el.tagName}.${(el as HTMLElement).className}` : 'nothing' };
  }, [x, y, z] as const);
  expect(r, `cell ${x},${y},${z} projects onto the screen`).not.toBeNull();
  expect(r!.onCanvas, `cell ${x},${y},${z} at ${Math.round(r!.x)},${Math.round(r!.y)} is covered by ${r!.under}`).toBe(true);
  return { x: r!.x, y: r!.y };
}

/** A REAL touch tap on the top face of a cell. */
export async function tapCell(page: Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const p = await screenOf(page, x, y, z);
  await page.touchscreen.tap(p.x, p.y);
  return p;
}

/** Y of the top block of a column in the flat world. */
export const topY = (layers: number): number => layers - 1;

/** The figure's feet cell (x, z integers) as the world reports it. */
export async function figure(page: Page): Promise<{ x: number; y: number; z: number }> {
  return (await dbg(page)).avatar;
}

export async function ringIsOpen(page: Page): Promise<boolean> {
  return page.locator(tid('action-ring')).isVisible();
}

export async function select(page: Page, block: string): Promise<void> {
  await page.locator(`[data-testid^="hotbar-slot-"][data-block="${block}"]`).click();
}

export const invCount = async (game: Game, id: string): Promise<number> => (await game.state()).inventory[id] ?? 0;
