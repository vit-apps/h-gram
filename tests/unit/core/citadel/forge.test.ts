import { describe, expect, it } from 'vitest';
import { buildForge, FORGE, memberItem, rootIndices } from '../../../../src/core/citadel/forge';
import { letters } from '../../../../src/core/hebrew';
import type { RootFamily } from '../../../../src/core/types';
import { FAMILY, rng } from './fixtures';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('rootIndices', () => {
  it('finds the root letters in order, final forms counted as regular', () => {
    expect(rootIndices('מכתב', 'כתב')).toEqual([1, 2, 3]);
    expect(rootIndices('כתובת', 'כתב')).toEqual([0, 1, 3]);
    expect(rootIndices('ארוך', 'ארכ')).toEqual([0, 1, 3]);
    expect(rootIndices('ספר', 'כתב')).toBeNull();
  });
});

describe('buildForge', () => {
  it('one family, 4–5 words from its members', () => {
    for (const seed of SEEDS) {
      for (const tier of ['stone', 'iron', 'diamond'] as const) {
        const p = buildForge(FAMILY, tier, rng(seed));
        expect(p.familyId).toBe('f-ktv');
        expect(p.root).toBe('כתב');
        expect(p.words.length).toBeGreaterThanOrEqual(FORGE.minWords);
        expect(p.words.length).toBeLessThanOrEqual(FORGE.maxWords);
        expect(new Set(p.words.map((w) => w.text)).size).toBe(p.words.length);
        for (const w of p.words) expect(FAMILY.members.map((m) => m.text)).toContain(w.text);
      }
    }
  });

  it('bank members always make the run', () => {
    for (const seed of SEEDS) {
      const ids = buildForge(FAMILY, 'iron', rng(seed)).words.map((w) => w.itemId).filter(Boolean);
      expect(ids.sort()).toEqual(['w-address', 'w-letter']);
    }
  });

  it('stone: root shown, a first strike on a family word, tiles = the pattern letters (+1 spare)', () => {
    for (const seed of SEEDS) {
      const p = buildForge(FAMILY, 'stone', rng(seed));
      expect(p.showRoot).toBe(true);
      expect(p.intruder).toBeUndefined();
      const tap = p.rootTap!;
      expect(p.words.map((w) => w.text)).toContain(tap.word);
      expect(tap.letters).toEqual(letters(tap.word));
      expect(tap.rootIdx).toEqual(rootIndices(tap.word, 'כתב'));
      for (const w of p.words) {
        const ls = letters(w.text);
        const idx = rootIndices(w.text, 'כתב')!;
        const pattern = ls.filter((_, i) => !idx.includes(i));
        const tiles = [...w.tiles!];
        expect(tiles).toHaveLength(pattern.length + FORGE.spareTiles);
        for (const l of pattern) tiles.splice(tiles.indexOf(l), 1);
        expect(tiles).toHaveLength(FORGE.spareTiles);
        expect(FORGE.spares).toContain(tiles[0]);
      }
    }
  });

  it('iron: root shown, no tiles, no intruder', () => {
    const p = buildForge(FAMILY, 'iron', rng(1));
    expect(p.showRoot).toBe(true);
    expect(p.rootTap).toBeUndefined();
    expect(p.words.every((w) => w.tiles === undefined)).toBe(true);
    expect(p.intruder).toBeUndefined();
  });

  it('diamond: the root is hidden and the intruder must be rejected', () => {
    const p = buildForge(FAMILY, 'diamond', rng(1));
    expect(p.showRoot).toBe(false);
    expect(p.intruder).toEqual({ text: 'כתף', clue: 'חלק בגוף' });
    expect(p.words.some((w) => w.text === 'כתף')).toBe(false);
  });

  it('stone skips members the root cannot be found in', () => {
    const fam: RootFamily = { ...FAMILY, members: [...FAMILY.members, { text: 'ספר', speak: 'סֵפֶר', clue: 'x' }] };
    for (const seed of SEEDS) expect(buildForge(fam, 'stone', rng(seed)).words.some((w) => w.text === 'ספר')).toBe(false);
  });

  it('deterministic from the rng', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) expect(buildForge(FAMILY, tier, rng(4))).toEqual(buildForge(FAMILY, tier, rng(4)));
  });

  it('memberItem: a bank member keeps its id; any other is a practice-only item', () => {
    const bank = memberItem(FAMILY, FAMILY.members[0]!);
    expect(bank).toMatchObject({ kind: 'word', id: 'w-letter', text: 'מכתב', speak: 'מִכְתָּב', hint: 'מה ששולחים בדואר' });
    const other = memberItem(FAMILY, FAMILY.members[1]!);
    expect(other.id).toBe('x-f-ktv-1');
    expect(other.id).not.toMatch(/^[wsp]-/);
  });
});
