import type {
  CitadelStation, ContentItem, HomophoneSet, ItemProgress, PrefixSplit, RootFamily, SaveState, ScrollDef, SentenceItem, WordItem,
} from '../../../../src/core/types';
import { createRng } from '../../../../src/core/rng';
import { NOW, sentence, state, word } from '../fixtures';

export { NOW, DAY, MIN, sentence, state, word } from '../fixtures';

export const rng = (seed = 1) => createRng(seed);

/** Progress at a level with `correct` right answers, due long ago (overdue) unless `due` is given. */
export function prog(level: number, correct = 1, extra: Partial<ItemProgress> = {}): ItemProgress {
  return { level, box: 1, due: NOW - 1, streak: 0, seen: correct + 1, correct, wrong: 0, lastSeen: NOW - 1000, ...extra };
}

/** A state on the word island with the citadel stations given already opened. */
export function citadelState(opened: CitadelStation[] = [], extra: Partial<SaveState['citadel']> = {}): SaveState {
  const s = state();
  s.citadel = { ...s.citadel, opened: [...opened], ...extra };
  return s;
}

export function words(n: number, prefix = 'w-x', extra: Partial<WordItem> = {}): WordItem[] {
  return Array.from({ length: n }, (_, i) => word(`${prefix}${i}`, `מילה${'אבגדהוזחטיכלמנסעפצקרשת'[i % 22]}`, extra));
}

export function sentences(n: number, prefix = 's-x', extra: Partial<SentenceItem> = {}): SentenceItem[] {
  return Array.from({ length: n }, (_, i) => sentence(`${prefix}${i}`, `הילד הלך לבית ${'אבגדהוזחטיכלמנסעפצקרשת'[i % 22]}`, ['לבית'], extra));
}

export function setLevels(s: SaveState, items: readonly ContentItem[], level: number, correct = 1): void {
  for (const c of items) s.progress[c.id] = prog(level, correct);
}

// ───────────── station content ─────────────

export const BRIDGE_SENTENCES: SentenceItem[] = [
  sentence('s-b1', 'החתול קפץ מהגג לגינה', ['מהגג', 'לגינה'], { tags: ['prefix'] }),
  sentence('s-b2', 'כשהגענו לים השמש כבר שקעה', ['לים'], { tags: ['prefix'] }),
  sentence('s-b3', 'בגן החיות ראינו פיל ענק', ['בגן'], { tags: ['prefix'] }),
  sentence('s-b4', 'הילדה רצה בחצר הגדולה', ['בחצר'], { tags: ['prefix'] }),
  sentence('s-b5', 'אני אוהב לשחק כדור', ['לשחק'], { tags: ['basic'] }),
  sentence('s-b6', 'כן', ['כן'], { tags: ['basic'] }),
];

export const SPLITS: PrefixSplit[] = [
  { sentenceId: 's-b1', words: [{ index: 0, prefixes: 'ה', stem: 'חתול' }, { index: 2, prefixes: 'מה', stem: 'גג' }, { index: 3, prefixes: 'ל', stem: 'גינה' }] },
  { sentenceId: 's-b2', words: [{ index: 0, prefixes: 'כשה', stem: 'גענו' }, { index: 1, prefixes: 'ל', stem: 'ים' }, { index: 2, prefixes: 'ה', stem: 'שמש' }] },
  { sentenceId: 's-b3', words: [{ index: 0, prefixes: 'ב', stem: 'גן' }, { index: 1, prefixes: 'ה', stem: 'חיות' }] },
  { sentenceId: 's-b4', words: [{ index: 0, prefixes: 'ה', stem: 'ילדה' }, { index: 2, prefixes: 'ב', stem: 'חצר' }, { index: 3, prefixes: 'ה', stem: 'גדולה' }] },
];

export const DUEL_SENTENCES: SentenceItem[] = [
  sentence('s-d1', 'השמש נותנת אור', ['אור'], { tags: ['alef-ayin'], choice: { index: 2, options: ['אור', 'עור'] } }),
  sentence('s-d2', 'לנחש יש עור חלק', ['עור'], { tags: ['alef-ayin'], choice: { index: 2, options: ['אור', 'עור'] } }),
  sentence('s-d3', 'עמדנו בתור לגלידה', ['בתור'], { tags: ['tet-tav'], choice: { index: 1, options: ['בתור', 'בטור'] } }),
  sentence('s-d4', 'הציפור בנתה קן', ['קן'], { tags: ['kaf-kuf'], choice: { index: 2, options: ['קן', 'כן'] } }),
  sentence('s-d5', 'כן אמרתי לה שיש קן בעץ', ['כן'], { tags: ['kaf-kuf'], choice: { index: 0, options: ['כן', 'קן'] } }),
  sentence('s-d6', 'הילדים כתבו בטור ארוך', ['בטור'], { tags: ['tet-tav'], choice: { index: 2, options: ['בטור', 'בתור'] } }),
  sentence('s-d7', 'אני הולך עם אבא', ['עם'], { tags: ['alef-ayin'], choice: { index: 2, options: ['עם', 'אם'] } }),
];

export const HOMOPHONES: HomophoneSet[] = [
  { id: 'h-or', words: ['אור', 'עור'], sentenceIds: ['s-d1', 's-d2'], step: 'A' },
  { id: 'h-tor', words: ['תור', 'טור'], sentenceIds: ['s-d3', 's-d6'], step: 'B' },
  { id: 'h-ken', words: ['קן', 'כן'], sentenceIds: ['s-d4', 's-d5'], step: 'A' },
  { id: 'h-im', words: ['עם', 'אם'], sentenceIds: ['s-d7'], step: 'C' },
];

export const NOTE_SENTENCES: SentenceItem[] = [
  sentence('s-n1', 'ביום שישי נסענו עם המשפחה לים', ['לים', 'המשפחה'], { tags: ['prefix', 'alef-ayin'], biome: 'forest' }),
  sentence('s-n2', 'בנינו ארמון גדול מחול רטוב', ['ארמון', 'רטוב'], { tags: ['final-letters', 'tet-tav'], biome: 'forest' }),
  sentence('s-n3', 'כשהגלים הגיעו צחקנו ורצנו לחוף', ['לחוף', 'צחקנו'], { tags: ['kaf-kuf', 'final-letters'], biome: 'forest' }),
  sentence('s-n4', 'בבוקר איבדתי את המחברת שלי', ['המחברת', 'איבדתי'], { tags: ['tet-tav'], biome: 'forest' }),
  sentence('s-n5', 'חיפשתי בכל מקום ולא מצאתי', ['מקום', 'מצאתי'], { tags: ['kaf-kuf', 'samech-sin'], biome: 'forest' }),
  sentence('s-n6', 'בסוף חבר שלי מצא אותה בכיתה', ['בכיתה', 'חבר'], { tags: ['het-chaf', 'samech-sin'], biome: 'meadow' }),
];

export const FAMILY: RootFamily = {
  id: 'f-ktv',
  root: 'כתב',
  members: [
    { text: 'מכתב', speak: 'מִכְתָּב', clue: 'מה ששולחים בדואר', itemId: 'w-letter' },
    { text: 'כותב', speak: 'כּוֹתֵב', clue: 'מי שכותב עכשיו' },
    { text: 'כתובת', speak: 'כְּתוֹבֶת', clue: 'איפה גרים', itemId: 'w-address' },
    { text: 'כתיבה', speak: 'כְּתִיבָה', clue: 'מה שעושים עם עט' },
    { text: 'מכתבים', speak: 'מִכְתָּבִים', clue: 'הרבה מכתבים' },
    { text: 'כתבנו', speak: 'כָּתַבְנוּ', clue: 'מה שעשינו אתמול במחברת' },
  ],
  intruder: { text: 'כתף', speak: 'כָּתֵף', clue: 'חלק בגוף' },
};

export const SCROLL: ScrollDef = { id: 'sc-sea', tier: 'stone', sentenceIds: ['s-n1', 's-n2', 's-n3'], picture: 'sandcastle' };
