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
    // word island + math island + phase 2 (36 + 8 + 6 blocks, 6 + 5 + 4 biomes, 9 + 5 + 6 skins, 6 + 5 + 5 bosses,
    // 18 + 1 + 11 achievements)
    expect(Object.keys(BLOCK_NAMES)).toHaveLength(50);
    expect(Object.keys(MATERIAL_NAMES)).toHaveLength(9);
    expect(Object.keys(BIOME_NAMES)).toHaveLength(15);
    expect(Object.keys(SKIN_NAMES)).toHaveLength(20);
    expect(Object.keys(MOB_NAMES)).toHaveLength(6);
    expect(Object.keys(BOSS_NAMES)).toHaveLength(16);
    expect(ACHIEVEMENT_ORDER).toHaveLength(30);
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

  it('names the 9 biomes, 9 bosses, 10 skins, 14 blocks (phase 1 + phase 2), with unique values', () => {
    for (const t of [M.biomeNames, M.biomeBlurb, M.bossNames]) expect(Object.keys(t)).toHaveLength(9);
    for (const t of [M.skinNames, M.skinHints]) expect(Object.keys(t)).toHaveLength(10);
    expect(Object.keys(M.blockNames)).toHaveLength(14);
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
    const skinBiome = {
      'digit-miner': 'quarry', 'canyon-ranger': 'canyon', 'rail-rider': 'valley', 'tower-builder': 'towers', 'well-keeper': 'wells',
      'falls-diver': 'falls', 'fence-builder': 'farm', 'beam-keeper': 'temple', 'village-hero': 'village',
    } as const;
    for (const [skin, biome] of Object.entries(skinBiome)) {
      expect(M.skinHints[skin as keyof typeof skinBiome]).toBe(`נצחו את הבוס של ${M.biomeNames[biome]}`);
    }
  });

  it('marks exactly the grammatically feminine bosses (רוח is feminine)', () => {
    expect([...M.bossFeminine]).toEqual(['well-spirit', 'web-weaver']);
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
      expect(M.skills).toMatchObject({ add: 'חיבור', sub: 'חיסור', mul: 'כפל', cmp: 'השוואת שברים', fadd: 'חיבור שברים' });
      expect(M.skillsFull).toMatchObject({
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
      // phase 2: exactly the ladder's ids (no stale phrase for a level that doesn't exist)
      const ladder = Object.values(MATH_LEVELS).flat().map((l) => l.id);
      expect(Object.keys(M.levels).sort()).toEqual([...ladder].sort());
      for (const s of Object.keys(MATH_LEVELS)) {
        const v = ladder.filter((id) => id.startsWith(`${s}.`)).map((id) => (M.levels as Record<string, string>)[id]);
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

// ───────────────────────── Phase 2 final names (HE1, plan 2026-12-23 §C) ─────────────────────────

describe('phase 2 final names (HE1)', async () => {
  const { MATH_COMMON: M } = await import('../../../src/i18n/math/common');
  const { CITADEL_COMMON: C } = await import('../../../src/i18n/citadel/common');
  const { MATH_FEEDBACK: F, MATH_FEEDBACK_EXTRA: FX } = await import('../../../src/i18n/math/feedback');
  const { HE_PARENT } = await import('../../../src/i18n/he-parent');
  const { BOSS_FEMININE } = await import('../../../src/i18n/he-game');

  /** Other games' names and creatures (never on screen, ADR: original names only). */
  const BANNED = ['מיינקראפט', 'מיינקרפט', 'קריפר', 'סטיב', 'אנדרמן', 'אנדר', 'נת׳ר', 'נתר', 'רדסטון', 'אלכס', 'פורטנייט', 'רובלוקס', 'פוקימון', 'טרריה'];
  const SINGULAR = /(^|[\s״:,.!?])(לחץ|לחצי|בחר|בחרי|כתוב|כתבי|פתור|פתרי|נצח|נצחי|תקן|תקני|השלם|השלימי|צור|צרי|קבל|קבלי|צבור|צברי|פתח|פתחי|בדוק|בדקי|ספור|ספרי|חשוב|חשבי|נסה|נסי)(?=$|[\s״:,.!?])/;
  const HEBREW_ONLY = /^[א-ת׳״־0-9 .,:;!?()\-–×−+=/]+$/;

  const PHASE2_BIOMES = ['falls', 'farm', 'temple', 'village'] as const;
  const PHASE2_BOSSES = ['mist-serpent', 'raging-bull', 'web-weaver', 'trickster-merchant'] as const;
  const PHASE2_SKINS = ['falls-diver', 'fence-builder', 'beam-keeper', 'village-hero', 'table-master'] as const;
  const PHASE2_BLOCKS = ['cascade-stone', 'hay', 'crystal', 'temple-stone', 'market-stall', 'number-lamp'] as const;
  const PHASE2_ACH = [
    'table-first-row', 'table-complete', 'table-gold', 'math-island-complete', 'citadel-open', 'root-shelf',
    'detective-diamond', 'arena-500', 'duel-flawless', 'scroll-master', 'gold-seal-25',
  ] as const;
  const PHASE2_TAGS = ['root', 'binyan', 'prefix-merge', 'smichut', 'possessive', 'homophone', 'final-inflect', 'mater-edge'] as const;
  /** Every phase-2 Misconception (src/core/math-types.ts): each needs one feedback line. */
  const PHASE2_MISCONCEPTIONS = [
    'wrong-operation', 'zero-times', 'zero-numerator', 'reversed-order',
    'subtracted-denominators', 'added-instead', 'dropped-whole', 'swapped-quotient-remainder', 'counted-empty',
    'area-perimeter-swap', 'half-perimeter', 'doubled-side', 'counted-border-squares', 'stopped-at-side',
    'divided-area-by-4', 'times-vs-more', 'length-only',
    'named-by-look', 'outside-not-diagonal', 'side-is-diagonal', 'not-vertex-is-diagonal', 'curve-is-diagonal',
    'drew-side', 'missed-outside', 'counted-all-others', 'excluded-one-neighbour', 'counted-all', 'subtracted-instead',
    'outside-cannot-split', 'wrong-split', 'rectangle-perpendicular',
    'left-to-right', 'mul-before-div', 'ignored-parentheses',
    'wrong-place', 'truncated', 'double-rounding', 'not-zeroed',
    'one-step-only', 'compared-unit-values', 'missed-group',
    'skip-count-slip', 'added',
  ] as const;

  const unique = (v: string[]) => expect(v.filter((x, i) => v.indexOf(x) !== i)).toEqual([]);
  const p2Achievements = () => PHASE2_ACH.flatMap((id) => [ACHIEVEMENTS[id].name, ACHIEVEMENTS[id].desc]);
  const p2Display = (): string[] => [
    ...PHASE2_BIOMES.flatMap((b) => [M.biomeNames[b], M.biomeBlurb[b]]),
    ...PHASE2_BOSSES.map((b) => M.bossNames[b]),
    ...PHASE2_BOSSES.map((b) => M.awakenedBossName(b)),
    ...PHASE2_SKINS.flatMap((s) => [M.skinNames[s], M.skinHints[s]]),
    ...PHASE2_BLOCKS.map((b) => M.blockNames[b]),
    ...strings(M.table), ...strings(M.levels),
    ...strings(C), ...Object.values(F) as string[], ...strings(FX),
    ...p2Achievements(),
    SKIN_NAMES['citadel-knight'], SKIN_HINTS['citadel-knight'], BOSS_NAMES['ink-dragon'],
    ...PHASE2_TAGS.flatMap((t) => [G.exercise.soundAlikeTag[t], HE_PARENT.tags[t]]),
  ];

  describe('the final names', () => {
    it('biomes, bosses, skins and blocks of the math island', () => {
      expect(Object.fromEntries(PHASE2_BIOMES.map((b) => [b, M.biomeNames[b]]))).toEqual({
        falls: 'מפלי השברים', farm: 'חוות הגדרות', temple: 'היכל הגבישים', village: 'כפר הסיפורים',
      });
      expect(Object.fromEntries(PHASE2_BOSSES.map((b) => [b, M.bossNames[b]]))).toEqual({
        'mist-serpent': 'נחש הערפל', 'raging-bull': 'השור המשתולל', 'web-weaver': 'אורגת הקורים', 'trickster-merchant': 'הסוחר הערמומי',
      });
      expect(Object.fromEntries(PHASE2_SKINS.map((s) => [s, M.skinNames[s]]))).toEqual({
        'falls-diver': 'צולל המפלים', 'fence-builder': 'בונה הגדרות', 'beam-keeper': 'קוסם הגבישים',
        'village-hero': 'גיבור הכפר', 'table-master': 'אלוף לוח הכפל',
      });
      expect(Object.fromEntries(PHASE2_BLOCKS.map((b) => [b, M.blockNames[b]]))).toEqual({
        'cascade-stone': 'אבן מפל', hay: 'חציר', crystal: 'גביש', 'temple-stone': 'אבן היכל', 'market-stall': 'דוכן שוק', 'number-lamp': 'פנס מספרים',
      });
    });

    it('he-game carries the math names through (one source of truth)', () => {
      for (const b of PHASE2_BIOMES) expect(BIOME_NAMES[b], b).toBe(M.biomeNames[b]);
      for (const b of PHASE2_BOSSES) expect(BOSS_NAMES[b], b).toBe(M.bossNames[b]);
      for (const s of PHASE2_SKINS) {
        expect(SKIN_NAMES[s], s).toBe(M.skinNames[s]);
        expect(SKIN_HINTS[s], s).toBe(M.skinHints[s]);
      }
      for (const b of PHASE2_BLOCKS) expect(BLOCK_NAMES[b], b).toBe(M.blockNames[b]);
    });

    it('the working names that read wrongly are gone: מקדש, קרניים ("horns"), "אדון הלוח", "הבלש המתקן"', () => {
      const joined = p2Display().join(' ');
      for (const bad of ['מקדש', 'קרניים', 'אדון הלוח', 'הבלש המתקן', 'לכבות פנס']) expect(joined, bad).not.toContain(bad);
    });

    it('the table monument: name, wall and the five tiers', () => {
      expect(M.table.name).toBe(M.facts);
      expect(M.table.wall).toBe('חומת הכפל');
      expect(M.table.tiers).toEqual(['שקע ריק', 'רסיס אור', 'אבן', 'ברזל', 'זהב']);
      expect(M.table.cracked).toBe('סדוק');
    });

    it('the citadel, its six stations, tiers, lanterns, key, seal, dragon and skin', () => {
      expect(C.name).toBe('מצודת האתגרים');
      expect(C.stations).toEqual({
        bridge: 'גשר המשפטים', duel: 'דו־קרב המילים', detective: 'בלש השגיאות',
        forge: 'נפחיית השורשים', arena: 'זירת האיות', scroll: 'מגילת הסיפור',
      });
      expect(C.tiers).toEqual({ stone: 'אבן', iron: 'ברזל', diamond: 'יהלום' });
      for (const t of ['stone', 'iron', 'diamond'] as const) expect(C.tierNames[t]).toBe(`דרגת ${C.tiers[t]}`);
      expect(C.lanterns).toBe('פנסים');
      expect(C.lantern).toBe('פנס');
      expect(C.key).toBe('מפתח המצודה');
      expect(C.seal).toBe('חותם זהב');
      expect(C.dragon).toBe('דרקון הדיו');
      expect(BOSS_NAMES['ink-dragon']).toBe(C.dragon);
      expect(SKIN_NAMES['citadel-knight']).toBe('אביר המצודה');
      expect(SKIN_HINTS['citadel-knight']).toBe(`נצחו את ${C.dragon} ב${C.stations.scroll}`);
    });
  });

  describe('unique values (two things never share a name)', () => {
    it('every biome, boss, skin, block and mob name across both islands', () => {
      for (const t of [BIOME_NAMES, BOSS_NAMES, SKIN_NAMES, BLOCK_NAMES, MOB_NAMES, BIOME_BLURB, SKIN_HINTS]) unique(Object.values(t));
      // a boss is never named like a skin, a biome or a block
      unique([...Object.values(BOSS_NAMES), ...Object.values(SKIN_NAMES), ...Object.values(BIOME_NAMES), ...Object.values(BLOCK_NAMES)]);
    });

    it('every achievement name and description', () => {
      unique(Object.values(ACHIEVEMENTS).map((a) => a.name));
      unique(Object.values(ACHIEVEMENTS).map((a) => a.desc));
    });

    it('the citadel names, and they never clash with a biome, boss or skin', () => {
      const cit = [C.name, ...Object.values(C.stations), C.key, C.seal];
      unique(cit);
      unique([...cit, ...Object.values(BIOME_NAMES), ...Object.values(SKIN_NAMES)]);
      unique(Object.values(C.tiers));
      unique(Object.values(C.tierNames));
    });

    it('the spelling-tag labels for the child and for the parents', () => {
      unique(Object.values(G.exercise.soundAlikeTag));
      unique(Object.values(HE_PARENT.tags));
    });

    it('the table tiers', () => unique([...M.table.tiers]));
  });

  describe('grammatical gender of bosses', () => {
    it('the feminine list is exactly תולעת החול, רוח הבאר and אורגת הקורים', () => {
      expect([...BOSS_FEMININE].sort()).toEqual(['sand-worm', 'web-weaver', 'well-spirit'].sort());
      expect(BOSS_NAMES['sand-worm'].startsWith('תולעת ')).toBe(true);
      expect(BOSS_NAMES['well-spirit'].startsWith('רוח ')).toBe(true);
      expect(BOSS_NAMES['web-weaver'].startsWith('אורגת ')).toBe(true);
    });

    it('the masculine phase-2 bosses stay out of it (נחש, שור, סוחר, דרקון)', () => {
      for (const k of ['mist-serpent', 'raging-bull', 'trickster-merchant', 'ink-dragon'] as const) expect(BOSS_FEMININE.has(k), k).toBe(false);
    });

    it('every feminine boss is a real boss', () => {
      for (const k of BOSS_FEMININE) expect(BOSS_NAMES[k], k).toBeTruthy();
    });

    it('the awakened boss adds an agreeing "הגדול" / "הגדולה"', () => {
      expect(M.awakenedBossName('digit-golem')).toBe('גולם הספרות הגדול');
      expect(M.awakenedBossName('well-spirit')).toBe('רוח הבאר הגדולה');
      expect(M.awakenedBossName('web-weaver')).toBe('אורגת הקורים הגדולה');
      expect(M.awakenedBossName('thunder-engine')).toBe('קטר הרעם הגדול');
      for (const k of Object.keys(M.bossNames) as (keyof typeof M.bossNames)[]) {
        const fem = M.bossFeminine.includes(k);
        expect(M.awakenedBossName(k), k).toBe(`${M.bossNames[k]} ${fem ? 'הגדולה' : 'הגדול'}`);
      }
      expect(M.awakenedBossName('xyz' as never)).toBe('הבוס הגדול');
    });
  });

  describe('form and voice', () => {
    it('no Latin letters, only Hebrew, digits and math signs; trimmed, no double spaces', () => {
      const all = p2Display();
      expect(all.length).toBeGreaterThan(150);
      expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
      expect(all.filter((s) => !HEBREW_ONLY.test(s))).toEqual([]);
      expect(all.filter((s) => s.trim() !== s || s === '' || /\s{2,}/.test(s))).toEqual([]);
    });

    it('never uses other games’ names', () => {
      // whole words: "אלכס" is inside "אלכסון"
      const words = new Set([...p2Display(), ...strings(G), ...strings(BOSS_NAMES), ...strings(SKIN_NAMES), ...strings(BIOME_NAMES)]
        .flatMap((s) => s.split(/[\s,.!?:;()״"]+/)).map((w) => w.replace(/^[ובהלמשכ]{1,2}(?=.{3})/, '')));
      for (const banned of BANNED) expect(words.has(banned), banned).toBe(false);
      const joined = [...words].join(' ');
      for (const banned of ['מיינקראפט', 'מיינקרפט', 'קריפר', 'אנדרמן', 'רדסטון']) expect(joined, banned).not.toContain(banned);
    });

    it('child-facing lines use plural imperatives, never a singular one', () => {
      expect(p2Display().filter((s) => SINGULAR.test(s))).toEqual([]);
    });

    it('phase-2 achievement descriptions start with a plural imperative', () => {
      for (const id of PHASE2_ACH) expect(ACHIEVEMENTS[id].desc, id).toMatch(/^(צרו|השלימו|הפכו|נצחו|פתחו|תקנו|צברו|קבלו) /);
    });

    it('achievements name the real places (station and biome names come from the tables)', () => {
      expect(ACHIEVEMENTS['math-island-complete'].desc).toBe(`נצחו את הבוס של ${M.biomeNames.village}`);
      expect(ACHIEVEMENTS['citadel-open'].desc).toContain(C.name);
      expect(ACHIEVEMENTS['root-shelf'].desc).toContain(C.stations.forge);
      expect(ACHIEVEMENTS['arena-500'].desc).toContain(C.stations.arena);
      expect(ACHIEVEMENTS['duel-flawless'].desc).toContain(C.stations.duel);
      expect(ACHIEVEMENTS['detective-diamond'].desc).toContain(C.tierNames.diamond);
      expect(ACHIEVEMENTS['table-complete'].name).toBe(M.table.wall);
      expect(ACHIEVEMENTS['gold-seal-25'].desc).toContain(C.seal);
    });

    it('number agreement: חותם is masculine ("עשרים וחמישה חותמות")', () => {
      expect(ACHIEVEMENTS['gold-seal-25'].name).toBe('עשרים וחמישה חותמות');
    });

    it('lanterns and keys: none, one, two, many (masculine nouns)', () => {
      expect(C.lanternCount(1)).toBe('פנס אחד');
      expect(C.lanternCount(2)).toBe('שני פנסים');
      expect(C.lanternCount(3)).toBe('3 פנסים');
      expect(C.lanternsLeft(0)).toBe('כל הפנסים כבו');
      expect(C.lanternsLeft(1)).toBe('נשאר פנס אחד');
      expect(C.lanternsLeft(2)).toBe('נשארו שני פנסים');
      expect(C.lanternsLeft(3)).toBe('נשארו 3 פנסים');
      expect(C.keyCount(0)).toBe('אין מפתחות');
      expect(C.keyCount(1)).toBe('מפתח אחד');
      expect(C.keyCount(2)).toBe('שני מפתחות');
      expect(C.keyCount(3)).toBe('3 מפתחות');
    });

    it('כתיב מלא spot checks on the new names', () => {
      const joined = p2Display().join(' ');
      for (const bad of ['שניה ', 'היתה', 'קוים', 'תקוה', 'גבשים', 'שרשים', 'מצדת', 'אתגרם']) expect(joined, bad).not.toContain(bad);
      expect(C.stations.forge).toContain('השורשים');
      expect(C.name).toContain('מצודת');
    });
  });

  describe('spelling tags (child chip and parents)', () => {
    it('label every phase-2 tag on both sides', () => {
      for (const t of PHASE2_TAGS) {
        expect(G.exercise.soundAlikeTag[t], t).toBeTruthy();
        expect(HE_PARENT.tags[t], t).toBeTruthy();
      }
    });

    it('the child chip is short (fits a chip at 360 px) and free of grammar jargon', () => {
      for (const t of PHASE2_TAGS) {
        const chip = G.exercise.soundAlikeTag[t];
        expect(chip.length, t).toBeLessThanOrEqual(20);
        expect(chip, t).not.toMatch(/הטיה|בניין|סמיכות|הומופון/);
      }
    });

    it('a new tag never reuses an old chip (mater-edge vs male-haser vs double-vav-yod)', () => {
      const old = ['male-haser', 'double-vav-yod', 'final-letters', 'prefix', 'plural-suffix'] as const;
      for (const t of PHASE2_TAGS) for (const o of old) expect(G.exercise.soundAlikeTag[t], `${t}/${o}`).not.toBe(G.exercise.soundAlikeTag[o]);
    });

    it('the parents see the school terms', () => {
      expect(HE_PARENT.tags.root).toContain('שורש');
      expect(HE_PARENT.tags.binyan).toContain('בניינים');
      expect(HE_PARENT.tags.smichut).toContain('סמיכות');
      expect(HE_PARENT.tags['prefix-merge']).toContain('ה׳ הידיעה');
      expect(HE_PARENT.tags['mater-edge']).toContain('כתיב מלא');
      expect(HE_PARENT.tags['mater-edge']).toContain('הייתה');
    });
  });

  describe('math feedback lines (pedagogy §7)', () => {
    const lines = () => Object.entries(F) as [string, string][];

    it('one line for every phase-2 misconception, and nothing else', () => {
      expect(Object.keys(F).sort()).toEqual([...PHASE2_MISCONCEPTIONS].sort());
      for (const m of PHASE2_MISCONCEPTIONS) expect(F[m], m).toBeTruthy();
    });

    it('kind: never "wrong", "mistake" or "no"', () => {
      expect(lines().filter(([, s]) => /טעות|טעית|שגוי|שגיאה|לא נכון|^לא[,!]/.test(s))).toEqual([]);
    });

    it('one short line each (at most 90 characters, at most 2 sentences)', () => {
      expect(lines().filter(([, s]) => s.length > 90).map(([k]) => k)).toEqual([]);
      expect(lines().filter(([, s]) => s.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length > 2).map(([k]) => k)).toEqual([]);
    });

    it('RTL-safe: no number expression with spaces, no ASCII quotes, no Latin "n"', () => {
      const all = [...lines().map(([, s]) => s), ...Object.values(FX)];
      expect(all.filter((s) => /\d\s*[−\-+×=:<>]\s+\d|\d\s+[−\-+×=:<>]\s*\d/.test(s))).toEqual([]);
      expect(all.filter((s) => /["']/.test(s))).toEqual([]);
      expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    });

    it('uses the school terms', () => {
      expect(F['subtracted-denominators']).toContain('מכנה');
      expect(F['subtracted-denominators']).toContain('מונים');
      expect(F['zero-times']).toContain('המרה');
      expect(F['area-perimeter-swap']).toMatch(/שטח.*היקף/);
      expect(F['outside-not-diagonal']).toContain('קדקודים');
      expect(F['ignored-parentheses']).toContain('סוגריים');
      expect(F['truncated']).toContain('מעגלים למעלה');
      expect(F['times-vs-more']).toContain('פי');
      expect(F['rectangle-perpendicular']).toMatch(/מלבן.*מעוין/);
    });

    it('the order-of-operations rule says "משמאל לימין" (the math row is LTR)', () => {
      expect(F['mul-before-div']).toContain('משמאל לימין');
      expect(F['left-to-right']).toBe('קודם כפל וחילוק, אחר כך חיבור וחיסור');
    });

    it('no line or level phrase can be read as a singular imperative ("השוואה לחצי" reads as "press!")', () => {
      expect([...Object.values(F) as string[], ...strings(M.levels)].filter((s) => /(^|\s)לחצי(\s|$|[.,!?:])/.test(s))).toEqual([]);
    });

    it('the n − k diagonal tags share the rule, in words', () => {
      for (const k of ['counted-all-others', 'excluded-one-neighbour', 'counted-all'] as const) {
        expect(F[k], k).toContain('מספר הקדקודים פחות 3');
      }
    });

    it('the sign and order extras are present and kind', () => {
      expect(FX.signHelp).toContain('הסימן');
      expect(FX.orderUnitFractions).toContain('מכנה');
    });
  });
});
