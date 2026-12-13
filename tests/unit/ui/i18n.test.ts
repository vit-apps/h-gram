import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS, ACHIEVEMENT_ORDER, BIOME_BLURB, BIOME_NAMES, BLOCK_NAMES, BOSS_NAMES, G, MATERIAL_NAMES, MOB_NAMES,
  SKIN_HINTS, SKIN_NAMES, TOOL_NAMES, itemName,
} from '../../../src/i18n/he-game';

/** Collect every string the table can show (functions are called with sample numbers/strings). */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    for (const args of [[1], [2], [5], [3, 5], [1, 5, 4], ['דוגמה']]) {
      try {
        const r = (value as (...a: unknown[]) => unknown)(...args);
        if (typeof r === 'string' && !r.includes('undefined') && !r.includes('NaN')) out.push(r);
      } catch { /* wrong arity: ignore */ }
    }
  } else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

describe('he-game strings', () => {
  it('contain no Latin letters anywhere', () => {
    const all = [G, BLOCK_NAMES, MATERIAL_NAMES, TOOL_NAMES, BIOME_NAMES, BIOME_BLURB, SKIN_NAMES, SKIN_HINTS, MOB_NAMES, BOSS_NAMES, ACHIEVEMENTS]
      .flatMap((t) => strings(t));
    expect(all.length).toBeGreaterThan(200);
    const bad = all.filter((s) => /[A-Za-z]/.test(s));
    expect(bad).toEqual([]);
  });

  it('name every block, material, tool, biome, skin, mob, boss and achievement', () => {
    expect(Object.keys(BLOCK_NAMES)).toHaveLength(36);
    expect(Object.keys(MATERIAL_NAMES)).toHaveLength(9);
    expect(Object.keys(BIOME_NAMES)).toHaveLength(6);
    expect(Object.keys(SKIN_NAMES)).toHaveLength(9);
    expect(Object.keys(MOB_NAMES)).toHaveLength(6);
    expect(Object.keys(BOSS_NAMES)).toHaveLength(6);
    expect(ACHIEVEMENT_ORDER).toHaveLength(18);
    expect(itemName('pickaxe')).toBe(TOOL_NAMES.pickaxe);
    expect(itemName('door')).toBe('דלת');
  });

  it('never uses other games’ names', () => {
    const joined = strings(G).join(' ');
    for (const banned of ['מיינקראפט', 'קריפר', 'סטיב', 'אנדרמן', 'נוץ']) expect(joined).not.toContain(banned);
  });

  it('pluralises mobs', () => {
    expect(G.mobs(1)).toBe('יצור אחד');
    expect(G.mobs(2)).toBe('שני יצורים');
    expect(G.mobs(5)).toBe('5 יצורים');
  });
});

describe('event and hear-button strings (ADR-0041, ADR-0042)', () => {
  it('has the hear labels, the clue tab and the three game names', () => {
    expect(G.exercise.hear).toBe('שמעו');
    expect(G.exercise.hearAgain).toBe('שמעו שוב');
    expect(G.exercise.hearWord).toBe('שמעו את המילה');
    expect(G.exercise.hearWordAgain).toBe('שמעו את המילה שוב');
    expect(G.exercise.clueTab).toBe('רמז');
    expect(G.events.names).toEqual({ crossword: 'מפת אוצר', 'secret-word': 'המנעול הסודי', 'letter-chest': 'הסוחר הנודד' });
    expect(G.events.crossword.across).toBe('מאוזן');
    expect(G.events.crossword.down).toBe('מאונך');
    expect(G.events.crossword.reveal).toBe('לגלות את המילה');
  });

  it('pluralises the tries left', () => {
    expect(G.events.secret.triesLeft(1)).toBe('נשאר ניסיון אחד');
    expect(G.events.secret.triesLeft(4)).toBe('נשארו 4 ניסיונות');
  });

  it('never uses a singular gendered imperative for the child', () => {
    const joined = strings(G.events).join(' ');
    for (const bad of ['לחץ', 'כתוב ', 'בחר ', 'נסה ']) expect(joined).not.toContain(bad);
    // a bare "גלו" can be read as "were exiled": never as a button label
    expect(G.events.crossword.reveal).not.toBe('גלו');
  });
});
