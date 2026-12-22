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
    // word island + math island (36 + 8 blocks, 6 + 5 biomes, 9 + 5 skins, 6 + 5 bosses, 18 + 1 achievements)
    expect(Object.keys(BLOCK_NAMES)).toHaveLength(44);
    expect(Object.keys(MATERIAL_NAMES)).toHaveLength(9);
    expect(Object.keys(BIOME_NAMES)).toHaveLength(11);
    expect(Object.keys(SKIN_NAMES)).toHaveLength(14);
    expect(Object.keys(MOB_NAMES)).toHaveLength(6);
    expect(Object.keys(BOSS_NAMES)).toHaveLength(11);
    expect(ACHIEVEMENT_ORDER).toHaveLength(19);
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

// ───────────────────────── Math island names and terms (HE1, src/i18n/math/common.ts) ─────────────────────────

describe('math common strings (HE1)', async () => {
  const { MATH_COMMON: M } = await import('../../../src/i18n/math/common');
  const { MATH_LEVELS } = await import('../../../src/math/ladders');
  const { MOB_NAMES: MOBS } = await import('../../../src/i18n/he-game');

  /** Every display string: Hebrew letters, digits, spaces, Hebrew/ASCII punctuation and the math signs. */
  const ALLOWED = /^[א-ת׳״־0-9 .,:;!?()"'\-–×−+=/]+$/;
  const SKILLS = ['add', 'sub', 'mul', 'cmp', 'fadd'] as const;
  /** The gameplay spec's level ids (math-island-gameplay.md §1). */
  const SPEC_LEVELS = [
    'add.1', 'add.2', 'add.3', 'add.4', 'add.5', 'add.6',
    'sub.1', 'sub.2', 'sub.3', 'sub.4', 'sub.5', 'sub.6',
    'mul.1', 'mul.2', 'mul.3', 'mul.4',
    'cmp.1', 'cmp.2', 'cmp.3', 'cmp.4',
    'fadd.1', 'fadd.2', 'fadd.3',
  ] as const;

  /** Display text only: the icon is an emoji and bossFeminine lists ids. */
  function display(): string[] {
    const { bossFeminine: _ids, achievement, ...rest } = M;
    return strings({ ...rest, achievement: { name: achievement.name, desc: achievement.desc } });
  }

  it('every display string is Hebrew only (digits and math signs allowed), trimmed and non-empty', () => {
    const all = display();
    expect(all.length).toBeGreaterThan(90);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all.filter((s) => !ALLOWED.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() !== s || s.trim() === '' || /\s{2,}/.test(s))).toEqual([]);
  });

  it('no key is empty and no value is undefined', () => {
    const walk = (v: unknown, path: string): string[] => {
      if (v === undefined || v === null || v === '') return [path];
      if (Array.isArray(v)) return v.length ? v.flatMap((x, i) => walk(x, `${path}.${i}`)) : [path];
      if (typeof v === 'object') {
        const e = Object.entries(v as object);
        return e.length ? e.flatMap(([k, x]) => (k.trim() ? walk(x, `${path}.${k}`) : [`${path}.<empty key>`])) : [path];
      }
      return [];
    };
    expect(walk(M, 'M')).toEqual([]);
  });

  it('keeps the island names', () => {
    expect(M.islands).toEqual({ word: 'אי המילים', math: 'אי המספרים' });
  });

  it('names the 5 biomes, bosses, skins, 8 blocks, with unique values', () => {
    for (const t of [M.biomeNames, M.biomeBlurb, M.bossNames, M.skinNames, M.skinHints]) expect(Object.keys(t)).toHaveLength(5);
    expect(Object.keys(M.blockNames)).toHaveLength(8);
    for (const t of [M.biomeNames, M.biomeBlurb, M.bossNames, M.skinNames, M.skinHints, M.blockNames]) {
      const v = Object.values(t);
      expect(new Set(v).size).toBe(v.length);
    }
  });

  it('avoids words a child reads wrongly: "קניון" (a shopping mall) and "השאלה" (not the school term)', () => {
    const joined = display().join(' ');
    expect(joined).not.toContain('קניון');
    expect(joined).not.toContain('השאלה');
  });

  it('skin hints name the biome whose boss gives the skin, in plural imperative', () => {
    const skinBiome = { 'digit-miner': 'quarry', 'canyon-ranger': 'canyon', 'rail-rider': 'valley', 'tower-builder': 'towers', 'well-keeper': 'wells' } as const;
    for (const [skin, biome] of Object.entries(skinBiome)) {
      expect(M.skinHints[skin as keyof typeof skinBiome]).toBe(`נצחו את הבוס של ${M.biomeNames[biome]}`);
    }
  });

  it('marks exactly the grammatically feminine bosses (רוח is feminine)', () => {
    expect([...M.bossFeminine]).toEqual(['well-spirit']);
    expect(M.bossNames['well-spirit'].startsWith('רוח ')).toBe(true);
  });

  it('the achievement names the two last bosses (towers and wells)', () => {
    expect(M.achievement.desc).toContain(M.biomeNames.towers);
    expect(M.achievement.desc).toContain(M.biomeNames.wells);
    expect(M.achievement.desc.startsWith('נצחו ')).toBe(true);
  });

  it('the builder is the villager', () => {
    expect(M.builder).toBe('הבנאי');
  });

  describe('fast creatures', () => {
    it('an indefinite name with a gender-agreeing adjective (never "זומבי הזריז")', () => {
      expect(M.fastName('זומבי')).toBe('זומבי זריז');
      expect(M.fastName('רוח רפאים', true)).toBe('רוח רפאים זריזה');
      expect(M.fastName('זומבי', false)).toBe('זומבי זריז');
    });

    it('fastMobNames covers every mob and agrees with MOB_NAMES', () => {
      expect(Object.keys(M.fastMobNames).sort()).toEqual(Object.keys(MOBS).sort());
      for (const [k, name] of Object.entries(MOBS)) {
        const fast = M.fastMobNames[k as keyof typeof MOBS];
        expect(fast.startsWith(`${name} `), k).toBe(true);
        expect(fast).not.toContain('הזריז');
      }
      expect(M.fastMobNames.ghost).toBe('רוח רפאים זריזה');
      expect(M.fastMobNames.zombie).toBe('זומבי זריז');
      expect(M.fastMobNames.slime).toBe('ג׳לי זריז');
    });

    it('has a label for the fuse icon', () => {
      expect(M.fastLabel).toBe('יצור זריז');
    });
  });

  describe('skills, terms and progress phrases for parents', () => {
    it('short and full skill names', () => {
      expect(M.skills).toEqual({ add: 'חיבור', sub: 'חיסור', mul: 'כפל', cmp: 'השוואת שברים', fadd: 'חיבור שברים' });
      expect(M.skillsFull).toEqual({
        add: 'חיבור במאונך',
        sub: 'חיסור במאונך',
        mul: 'כפל במאונך',
        cmp: 'השוואת שברים',
        fadd: 'חיבור שברים עם מכנה שווה',
      });
    });

    it('the standard Israeli terms, with minuend = מחוסר and subtrahend = מחסר (not swapped)', () => {
      expect(M.terms).toEqual({
        addend: 'מחובר',
        sum: 'סכום',
        minuend: 'מחוסר',
        subtrahend: 'מחסר',
        difference: 'הפרש',
        factor: 'גורם',
        product: 'מכפלה',
        numerator: 'מונה',
        denominator: 'מכנה',
        fraction: 'שבר',
        mixedNumber: 'מספר מעורב',
        whole: 'שלם',
        carry: 'המרה',
      });
    });

    it('place values, ones to hundred-thousands', () => {
      expect(M.places).toEqual(['אחדות', 'עשרות', 'מאות', 'אלפים', 'עשרות אלפים', 'מאות אלפים']);
    });

    it('the multiplication table and its three groups', () => {
      expect(M.facts).toBe('לוח הכפל');
      expect(M.factGroups).toEqual({ A: 'לוח הכפל של 2, 5 ו-10', B: 'לוח הכפל של 3 ו-4', C: 'לוח הכפל של 6 עד 9' });
    });

    it('a phrase for every level of the gameplay spec, unique within its skill', () => {
      for (const id of SPEC_LEVELS) expect(M.levels[id], id).toBeTruthy();
      expect(Object.keys(M.levels).sort()).toEqual([...SPEC_LEVELS].sort());
      for (const s of SKILLS) {
        const v = SPEC_LEVELS.filter((id) => id.startsWith(`${s}.`)).map((id) => M.levels[id]);
        expect(new Set(v).size, s).toBe(v.length);
      }
    });

    it('a phrase for every level the math ladder defines (guards a ladder change)', () => {
      const ids = Object.values(MATH_LEVELS).flat().map((l) => l.id);
      for (const id of ids) expect((M.levels as Record<string, string>)[id], id).toBeTruthy();
    });

    it('the spec example reads exactly', () => {
      expect(M.skillProgress('add', 'add.4')).toBe('חיבור: עד 3 ספרות עם כמה המרות');
    });

    it('skillProgress prefixes the skill, and says so when nothing is learned yet', () => {
      for (const id of SPEC_LEVELS) {
        const skill = id.split('.')[0] as (typeof SKILLS)[number];
        expect(M.skillProgress(skill, id)).toBe(`${M.skills[skill]}: ${M.levels[id]}`);
      }
      for (const s of SKILLS) expect(M.skillProgress(s, null)).toBe(`${M.skills[s]}: ${M.notStarted}`);
      expect(M.notStarted).toBe('עוד אין שלב שנלמד');
    });

    it('levelPhrase falls back to "שלב N" for a level the table does not know, never Latin', () => {
      expect(M.levelPhrase('add.3')).toBe(M.levels['add.3']);
      expect(M.levelPhrase('add.9')).toBe('שלב 9');
      expect(M.levelPhrase('fadd.12')).toBe('שלב 12');
      expect(M.skillProgress('mul', 'mul.7')).toBe('כפל: שלב 7');
      expect(/[A-Za-z]/.test(M.levelPhrase('xyz'))).toBe(false);
      // a stale or garbled skill id never reaches the screen
      expect(M.skillProgress('xyz' as never, null)).toBe(`חשבון: ${M.notStarted}`);
      expect(/[A-Za-z]/.test(M.skillProgress('xyz' as never, 'xyz.2'))).toBe(false);
    });

    it('vertical levels use "עד N ספרות" with N growing; the 5-digit levels mention 100,000 where the result can reach it', () => {
      const n = (id: string) => Number(/עד (\d) ספרות/.exec((M.levels as Record<string, string>)[id] ?? '')?.[1]);
      for (const s of ['add', 'sub'] as const) {
        const seq = SPEC_LEVELS.filter((id) => id.startsWith(`${s}.`)).map(n);
        expect(seq.every((x) => x >= 2 && x <= 5), s).toBe(true);
        expect([...seq].sort((a, b) => a - b), s).toEqual(seq);
      }
      expect(M.levels['add.6']).toContain('100,000');
      expect(M.levels['mul.4']).toContain('100,000');
    });

    it('carry/borrow levels use the school term המרה, no-carry levels say "בלי המרה"', () => {
      for (const id of ['add.1', 'sub.1'] as const) expect(M.levels[id]).toContain('בלי המרה');
      for (const id of ['add.2', 'add.3', 'add.4', 'sub.2', 'sub.3', 'sub.4', 'sub.6'] as const) expect(M.levels[id]).toMatch(/המר(ה|ות)/);
    });

    it('fraction levels use מכנה/מונה, and the mixed-number level says מספר מעורב', () => {
      expect(M.levels['cmp.1']).toContain('מכנה');
      expect(M.levels['cmp.2']).toContain('מונה');
      for (const id of ['fadd.1', 'fadd.2', 'fadd.3'] as const) expect(M.levels[id]).toContain('מכנה שווה');
      expect(M.levels['fadd.3']).toContain(M.terms.mixedNumber);
    });

    it('no math expression with spaces between numbers (it would flip in RTL text)', () => {
      // "403 − 158" reorders in an RTL paragraph; "3/4" and "100,000" are safe (the separator binds the digits)
      expect(display().filter((s) => /\d\s*[−\-+×=]\s+\d|\d\s+[−\-+×=]\s*\d/.test(s))).toEqual([]);
    });
  });
});
