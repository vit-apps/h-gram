import { describe, expect, it } from 'vitest';
import * as MATH from '../../../src/i18n/math/index';
import { BIOME_NAMES, BLOCK_NAMES, BOSS_FEMININE, BOSS_NAMES, G, SKIN_HINTS, SKIN_NAMES, ACHIEVEMENTS } from '../../../src/i18n/he-game';

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    const r = (value as (...a: unknown[]) => unknown)('דוגמה', 3, 4); // enough arguments for the 3-parameter strings
    if (typeof r === 'string') out.push(r);
  } else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

describe('math string tables (src/i18n/math/*)', () => {
  it('every table is exported through he-game.ts', async () => {
    const he = await import('../../../src/i18n/he-game');
    for (const k of Object.keys(MATH)) expect((he as Record<string, unknown>)[k], k).toBe((MATH as Record<string, unknown>)[k]);
  });

  it('the overlay table is re-exported through index.ts and he-game.ts', async () => {
    const overlay = await import('../../../src/i18n/math/overlay');
    const he = await import('../../../src/i18n/he-game');
    expect((MATH as Record<string, unknown>).MATH_OVERLAY).toBe(overlay.MATH_OVERLAY);
    expect((he as Record<string, unknown>).MATH_OVERLAY).toBe(overlay.MATH_OVERLAY);
  });

  it('are Hebrew only (digits and math signs allowed), no empty strings', () => {
    // bossFeminine lists boss ids (not shown); everything else is display text
    const { bossFeminine, ...common } = MATH.MATH_COMMON;
    expect(bossFeminine.every((k) => k in MATH.MATH_COMMON.bossNames)).toBe(true);
    const all = strings({ ...MATH, MATH_COMMON: common });
    expect(all.length).toBeGreaterThan(40);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() === '')).toEqual([]);
  });

  it('name every math biome, boss, skin and block in the shared tables', () => {
    for (const b of ['quarry', 'canyon', 'valley', 'towers', 'wells'] as const) expect(BIOME_NAMES[b]).toBe(MATH.MATH_COMMON.biomeNames[b]);
    for (const k of ['digit-golem', 'borrow-crow', 'thunder-engine', 'tower-warden', 'well-spirit'] as const) expect(BOSS_NAMES[k]).toBe(MATH.MATH_COMMON.bossNames[k]);
    for (const s of ['digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper'] as const) {
      expect(SKIN_NAMES[s]).toBe(MATH.MATH_COMMON.skinNames[s]);
      expect(SKIN_HINTS[s]).toBe(MATH.MATH_COMMON.skinHints[s]);
    }
    for (const b of ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass'] as const) {
      expect(BLOCK_NAMES[b]).toBe(MATH.MATH_COMMON.blockNames[b]);
    }
    expect(ACHIEVEMENTS['math-all-biomes'].name).toBe(MATH.MATH_COMMON.achievement.name);
    expect(G.exercise.context.warmup).toBeTruthy();
  });

  it('keeps every word-island name as it was', () => {
    expect(BIOME_NAMES.meadow).toBe('האחו');
    expect(BOSS_NAMES.treant).toBe('עץ הענק');
    expect(SKIN_NAMES.astronaut).toBe('אסטרונאוט');
    expect(BLOCK_NAMES['crafting-table']).toBe('שולחן יצירה');
    expect(BOSS_FEMININE.has('sand-worm')).toBe(true);
    expect(G.exercise.context.boss).toBe('קרב בבוס');
  });

  it('names are unique within each table (no two blocks, bosses or skins with the same name)', () => {
    for (const t of [BLOCK_NAMES, BIOME_NAMES, BOSS_NAMES, SKIN_NAMES]) {
      const vals = Object.values(t);
      expect(new Set(vals).size).toBe(vals.length);
    }
  });
});
