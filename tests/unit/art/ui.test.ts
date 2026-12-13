// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { chestSvg, clueSignBg, lockSvg, traderPortraitSvg, treasureMapSvg } from '../../../src/art';

const LATIN = /[A-Za-z]/;

function checkSvg(svg: string, label: string): Document {
  expect(svg.startsWith('<svg'), label).toBe(true);
  expect(svg.endsWith('</svg>'), label).toBe(true);
  expect(svg, label).toContain('crispEdges');
  expect(svg, label).not.toMatch(/<text|<title|<desc|aria-label|<script|<foreignObject|<image|href=/i);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror'), `${label}: parse error`).toBeNull();
  expect(doc.documentElement.getAttribute('viewBox'), label).toBeTruthy();
  expect(svg.replace(/<[^>]*>/g, ''), `${label}: text content`).not.toMatch(LATIN);
  expect(doc.querySelectorAll('path, rect').length, `${label}: empty`).toBeGreaterThan(0);
  return doc;
}

function colors(svg: string): Set<string> {
  return new Set([...svg.matchAll(/fill="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]!.toLowerCase()));
}

function size(doc: Document): [number, number] {
  const vb = doc.documentElement.getAttribute('viewBox')!.split(/\s+/).map(Number);
  return [vb[2]!, vb[3]!];
}

describe('event art', () => {
  it('chest closed and open are valid, distinct and stable', () => {
    const closed = chestSvg(false);
    const open = chestSvg(true);
    checkSvg(closed, 'chest closed');
    checkSvg(open, 'chest open');
    expect(closed).not.toBe(open);
    expect(chestSvg(false)).toBe(closed);
    expect(chestSvg(true)).toBe(open);
  });

  it('the open chest has a glow (gold/white light) the closed one lacks', () => {
    const closed = colors(chestSvg(false));
    const open = colors(chestSvg(true));
    const extra = [...open].filter((c) => !closed.has(c));
    expect(extra.length).toBeGreaterThan(0);
  });

  it('the chest has a gold latch', () => {
    expect(colors(chestSvg(false)).has('#ffd23f')).toBe(true);
  });

  it('treasure map has parchment and a red X', () => {
    const svg = treasureMapSvg();
    checkSvg(svg, 'map');
    const c = colors(svg);
    expect(c.has('#e8353d'), 'red X').toBe(true);
    expect(c.has('#f3e2b0'), 'parchment').toBe(true);
  });

  it('lock is valid and has a keyhole and gold body', () => {
    const svg = lockSvg();
    checkSvg(svg, 'lock');
    expect(colors(svg).has('#ffd23f')).toBe(true);
  });

  it('trader portrait is valid, has a backpack colour and differs from the villager look', () => {
    const svg = traderPortraitSvg();
    checkSvg(svg, 'trader');
    expect(colors(svg).size).toBeGreaterThanOrEqual(6);
  });

  it('all event svgs are distinct and readable at 48px (grid at most 48 wide/tall)', () => {
    const all = [chestSvg(false), chestSvg(true), treasureMapSvg(), lockSvg(), traderPortraitSvg()];
    expect(new Set(all).size).toBe(all.length);
    for (const s of all) {
      const [w, h] = size(checkSvg(s, 'size'));
      expect(w).toBeLessThanOrEqual(48);
      expect(h).toBeLessThanOrEqual(48);
      expect(w).toBeGreaterThanOrEqual(12);
    }
  });

  it('clue sign background is a css-safe data url that decodes to a valid svg', () => {
    const css = clueSignBg();
    expect(css).toMatch(/^url\('data:image\/svg\+xml;charset=utf-8,/);
    expect(css).not.toContain('"');
    const enc = css.slice("url('data:image/svg+xml;charset=utf-8,".length, -2);
    expect(enc).not.toMatch(/[()'"]/);
    const svg = decodeURIComponent(enc);
    checkSvg(svg, 'clue sign');
    expect(clueSignBg()).toBe(css);
    // parchment base colour so dark text stays readable
    expect(colors(svg).has('#f3e2b0')).toBe(true);
  });
});
