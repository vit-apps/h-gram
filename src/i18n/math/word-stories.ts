/**
 * The village word-problem stories, הזמנות מהכפר (math-phase2-pedagogy §3.5; plan 2026-12-23, task HE-WORD).
 * hebrew-expert. Hebrew only; no digits and no math signs in the templates: the numbers come from the generator
 * (src/math/word.ts) and are formatted here (≥ 1,000 with a comma). Never a spaced number expression.
 *
 * Slots (not shown, replaced by fillStory):
 *   {n0} {n1} …      the story's numbers, story.nums in order (each appears exactly once, in the story)
 *   {name0} {name1}  the names, story.names (indices into WORD_STORY_NAMES); W4: name0 does p × a, name1 q × b
 *   {g0:זכר|נקבה}    gender agreement with name0 (g1 with name1)
 *   {g:זכר|נקבה}     agreement with the whole group: feminine only when every name is feminine ("מי נסעה")
 * Variant i of a template is written around its unit WORD_UNITS[template][i] (src/math/word.ts).
 * W3 asks two questions (א, then ב); the others ask one.
 */
import type { WordTemplate, WordUnit } from '../../core/types';

export type StoryGender = 'm' | 'f';
export interface WordStoryName { name: string; gender: StoryGender }
export interface WordStoryText { story: string; ask: readonly string[] }

/** 12 Israeli first names of different backgrounds, 6 boys and 6 girls. Index = story.names[i]. */
export const WORD_STORY_NAMES: readonly WordStoryName[] = [
  { name: 'איתי', gender: 'm' },
  { name: 'נועה', gender: 'f' },
  { name: 'מוחמד', gender: 'm' },
  { name: 'מרים', gender: 'f' },
  { name: 'יוסף', gender: 'm' },
  { name: 'יסמין', gender: 'f' },
  { name: 'מישה', gender: 'm' },
  { name: 'שירה', gender: 'f' },
  { name: 'אמיר', gender: 'm' },
  { name: 'נור', gender: 'f' },
  { name: 'ראמי', gender: 'm' },
  { name: 'אנה', gender: 'f' },
];

/** The unit printed after the answer box. 'people' stories are all about children. */
export const WORD_UNIT_NAMES: Readonly<Record<WordUnit, string>> = {
  cards: 'קלפים',
  flowers: 'פרחים',
  trees: 'עצים',
  shekels: '₪',
  km: 'ק״מ',
  pages: 'עמודים',
  books: 'ספרים',
  blocks: 'בלוקים',
  emeralds: 'אזמרגדים',
  people: 'ילדים',
};

/** How many number and name slots each template has (matches src/math/word.ts). */
export const WORD_STORY_SLOTS: Readonly<Record<WordTemplate, { nums: number; names: number }>> = {
  W1: { nums: 3, names: 1 },
  W2: { nums: 2, names: 1 },
  W3: { nums: 2, names: 1 },
  W4: { nums: 4, names: 2 },
  W5: { nums: 2, names: 1 },
  W6: { nums: 4, names: 1 },
};

export const WORD_STORIES: Readonly<Record<WordTemplate, readonly [WordStoryText, WordStoryText, WordStoryText]>> = {
  // W1 give and get: a − b + c. Units: cards, flowers, emeralds.
  W1: [
    {
      story: 'ל{name0} היו {n0} קלפי אספנות. {g0:הוא|היא} {g0:נתן|נתנה} לחברים {n1} קלפים, ואחר כך {g0:קיבל|קיבלה} במתנה עוד {n2} קלפים.',
      ask: ['כמה קלפים יש ל{name0} עכשיו?'],
    },
    {
      story: 'בגינה של {name0} גדלו {n0} פרחים. {name0} {g0:קטף|קטפה} {n1} פרחים לזר גדול, ואחר כך {g0:שתל|שתלה} עוד {n2} פרחים.',
      ask: ['כמה פרחים יש עכשיו בגינה?'],
    },
    {
      story: 'בתיבת האוצר של {name0} היו {n0} אזמרגדים. {g0:הוא|היא} {g0:שילם|שילמה} {n1} אזמרגדים לתושב הכפר, ואחר כך {g0:מצא|מצאה} במכרה עוד {n2} אזמרגדים.',
      ask: ['כמה אזמרגדים יש עכשיו בתיבה?'],
    },
  ],
  // W2 rows: a × b. Units: trees, shekels, blocks.
  W2: [
    {
      story: 'בחווה של {name0} יש {n0} שורות של עצים, ובכל שורה יש {n1} עצים.',
      ask: ['כמה עצים יש בחווה?'],
    },
    {
      story: 'בית הספר של {name0} יוצא לטיול. לטיול נרשמו {n0} תלמידים, וכל תלמיד משלם {n1} שקלים.',
      ask: ['כמה שקלים משלמים כל התלמידים יחד?'],
    },
    {
      story: '{name0} {g0:בנה|בנתה} חומה סביב הטירה. בחומה יש {n0} שורות, ובכל שורה יש {n1} בלוקים.',
      ask: ['כמה בלוקים יש בחומה?'],
    },
  ],
  // W3 less, then the total: y = x − d; x + y (two questions). Units: pages, people, emeralds.
  W3: [
    {
      story: 'בשכבה של {name0} יש מבצע קריאה. בחודש הראשון קראו הילדים {n0} עמודים, ובחודש השני קראו {n1} עמודים פחות.',
      ask: ['כמה עמודים קראו הילדים בחודש השני?', 'כמה עמודים קראו הילדים בשני החודשים יחד?'],
    },
    {
      story: '{name0} {g0:עזר|עזרה} לספור את המבקרים ביריד הספרים. ביום הראשון באו ליריד {n0} ילדים, וביום השני באו {n1} ילדים פחות.',
      ask: ['כמה ילדים באו ליריד ביום השני?', 'כמה ילדים באו ליריד בשני הימים יחד?'],
    },
    {
      story: 'ביום הראשון {name0} {g0:אסף|אספה} במכרה {n0} אזמרגדים. ביום השני {g0:הוא|היא} {g0:אסף|אספה} {n1} אזמרגדים פחות.',
      ask: ['כמה אזמרגדים {g0:אסף|אספה} {name0} ביום השני?', 'כמה אזמרגדים {g0:אסף|אספה} {name0} בשני הימים יחד?'],
    },
  ],
  // W4 who more? p × a (name0) vs q × b (name1). Units: km, pages, blocks.
  W4: [
    {
      story: '{name0} {g0:נסע|נסעה} ברכבת {n0} פעמים, ובכל נסיעה {g0:עבר|עברה} {n1} קילומטרים. {name1} {g1:נסע|נסעה} ברכבת {n2} פעמים, ובכל נסיעה {g1:עבר|עברה} {n3} קילומטרים.',
      ask: ['מי {g:נסע|נסעה} יותר קילומטרים בסך הכול?'],
    },
    {
      story: '{name0} {g0:קרא|קראה} ספרים {n0} ימים, {n1} עמודים בכל יום. {name1} {g1:קרא|קראה} ספרים {n2} ימים, {n3} עמודים בכל יום.',
      ask: ['מי {g:קרא|קראה} יותר עמודים בסך הכול?'],
    },
    {
      story: '{name0} {g0:בנה|בנתה} {n0} מגדלים, ובכל מגדל יש {n1} בלוקים. {name1} {g1:בנה|בנתה} {n2} מגדלים, ובכל מגדל יש {n3} בלוקים.',
      ask: ['מי {g:השתמש|השתמשה} ביותר בלוקים בסך הכול?'],
    },
  ],
  // W5 equal groups: T : per (the answer counts the groups). Units: pages, people, books.
  W5: [
    {
      story: '{name0} {g0:כתב|כתבה} סיפור ארוך של {n0} מילים. בכל עמוד במחברת {g0:הוא|היא} {g0:כתב|כתבה} בדיוק {n1} מילים.',
      ask: ['כמה עמודים {g0:מילא|מילאה} {name0}?'],
    },
    {
      story: '{name0} {g0:חילק|חילקה} {n0} מדבקות לילדים בקייטנה. כל ילד קיבל {n1} מדבקות.',
      ask: ['לכמה ילדים {g0:חילק|חילקה} {name0} מדבקות?'],
    },
    {
      story: 'בחופש הגדול {name0} {g0:קרא|קראה} {n0} עמודים. בכל ספר {g0:שקרא|שקראה} היו בדיוק {n1} עמודים.',
      ask: ['כמה ספרים {g0:קרא|קראה} {name0} בחופש?'],
    },
  ],
  // W6 two groups: p × a + q × b. Units: shekels, people, emeralds.
  W6: [
    {
      story: '{name0} {g0:קנה|קנתה} {n0} ספרי קריאה, וכל ספר עולה {n1} שקלים. {g0:הוא|היא} {g0:קנה|קנתה} גם {n2} קופסאות צבעים, וכל קופסה עולה {n3} שקלים.',
      ask: ['כמה שקלים {g0:שילם|שילמה} {name0} בסך הכול?'],
    },
    {
      story: 'השכבה של {name0} יצאה לטיול שנתי. באוטובוסים נסעו {n0} קבוצות, ובכל קבוצה {n1} ילדים. ברכבת נסעו עוד {n2} קבוצות, ובכל קבוצה {n3} ילדים.',
      ask: ['כמה ילדים יצאו לטיול בסך הכול?'],
    },
    {
      story: '{name0} {g0:מכר|מכרה} בשוק של הכפר {n0} לפידים, ועל כל לפיד {g0:קיבל|קיבלה} {n1} אזמרגדים. {g0:הוא|היא} {g0:מכר|מכרה} גם {n2} חרבות, ועל כל חרב {g0:קיבל|קיבלה} {n3} אזמרגדים.',
      ask: ['כמה אזמרגדים {g0:קיבל|קיבלה} {name0} בסך הכול?'],
    },
  ],
};

/** A story number: digits, with a comma every three digits from 1,000 (2,265; 42,364). */
export function formatStoryNumber(n: number): string {
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const SLOT_RE = /\{(n|name)(\d+)\}|\{g(\d*):([^{}|]*)\|([^{}|]*)\}/g;

/** Replace the slots of one template string. `names` are indices into WORD_STORY_NAMES. Throws on a missing slot. */
export function fillStory(text: string, nums: readonly number[], names: readonly number[]): string {
  const person = (i: number): WordStoryName => {
    const p = WORD_STORY_NAMES[names[i] ?? -1];
    if (!p) throw new RangeError(`word story: no name for slot ${i}`);
    return p;
  };
  return text.replace(SLOT_RE, (_m, kind?: string, idx?: string, g?: string, masc?: string, fem?: string) => {
    if (kind === 'n') {
      const v = nums[Number(idx)];
      if (v === undefined) throw new RangeError(`word story: no number for slot ${idx}`);
      return formatStoryNumber(v);
    }
    if (kind === 'name') return person(Number(idx)).name;
    const feminine = g === '' ? names.length > 0 && names.every((_, i) => person(i).gender === 'f') : person(Number(g)).gender === 'f';
    return (feminine ? fem : masc) ?? '';
  });
}

/** The story and its question(s) for a generated WordSpec.story. */
export function renderStory(s: { template: WordTemplate; variant: number; nums: readonly number[]; names: readonly number[] }):
  { story: string; ask: string[] } {
  const text = WORD_STORIES[s.template]?.[s.variant];
  if (!text) throw new RangeError(`word story: no ${s.template} variant ${s.variant}`);
  return { story: fillStory(text.story, s.nums, s.names), ask: text.ask.map((q) => fillStory(q, s.nums, s.names)) };
}
