import { describe, expect, it } from 'vitest';
import { generateExercise, trapBlank } from '../../../src/core/exercises/generate';
import type { GenerateCtx } from '../../../src/core/exercises/generate';
import { checkAnswer } from '../../../src/core/exercises/check';
import { matchesItem, normalizeSentence, normalizeWord, words } from '../../../src/core/hebrew';
import { createRng } from '../../../src/core/rng';
import type { ContentItem, ExerciseType, SpellDistractor } from '../../../src/core/types';
import { SENTENCE_LADDER, WORD_LADDER } from '../../../src/core/types';
import { SAMPLE, sentence, word } from './fixtures';

/**
 * Task C-GEN (plan 2026-12-23 §C): named-misconception distractors in pick-correct / find-mob / broken-ai,
 * and the prefix / plural-suffix trap spots. Phase-1 output must not change when GenerateCtx.misconceptions is absent.
 */

/** A frozen copy of bank items (tag-covering subset, 2026-12-23) so parallel content edits can't move the snapshot. */
const FROZEN = ([
{"kind":"word","id":"w-planks","text":"קרשים","tags":["kaf-kuf","plural-suffix","final-letters"],"hint":"חתיכות עץ ארוכות לבנייה"},
{"kind":"word","id":"w-crafting-table","text":"שולחן","tags":["final-letters","male-haser","het-chaf"],"hint":"עליו אוכלים וכותבים"},
{"kind":"word","id":"w-door","text":"דלת","tags":["tet-tav"],"hint":"פותחים אותה כדי להיכנס הביתה"},
{"kind":"word","id":"w-bed","text":"מיטה","tags":["tet-tav","male-haser","he-alef-end"],"hint":"ישנים עליה בלילה"},
{"kind":"word","id":"w-torch","text":"לפיד","tags":["male-haser"],"hint":"מקל עם אש שמאיר בחושך"},
{"kind":"word","id":"w-fence","text":"גדר","tags":["basic"],"hint":"מסביב לחצר, שומרת על הגינה"},
{"kind":"word","id":"w-grass","text":"דשא","tags":["he-alef-end","alef-ayin"],"hint":"ירוק ורך, גדל בגינה"},
{"kind":"word","id":"w-soil","text":"אדמה","tags":["alef-ayin","he-alef-end"],"hint":"חומה, וצמחים גדלים בה"},
{"kind":"word","id":"w-stone","text":"אבן","tags":["final-letters","alef-ayin","vav-bet"],"hint":"קשה ואפורה, מוצאים אותה בשדה"},
{"kind":"word","id":"w-tree","text":"עץ","tags":["final-letters","alef-ayin"],"hint":"יש לו גזע, ענפים ועלים"},
{"kind":"word","id":"w-leaf","text":"עלה","tags":["alef-ayin","he-alef-end"],"hint":"ירוק, גדל על ענף"},
{"kind":"word","id":"w-flower","text":"פרח","tags":["het-chaf"],"hint":"צבעוני ויפה, יש לו ריח טוב"},
{"kind":"word","id":"w-sun","text":"שמש","tags":["basic"],"hint":"מאירה ומחממת ביום"},
{"kind":"word","id":"w-sky","text":"שמיים","tags":["double-vav-yod","final-letters"],"hint":"כחולים ולמעלה, שם עפות ציפורים"},
{"kind":"word","id":"w-moon","text":"ירח","tags":["het-chaf"],"hint":"מאיר בלילה למעלה"},
{"kind":"word","id":"w-star","text":"כוכב","tags":["kaf-kuf","het-chaf","male-haser"],"hint":"נוצץ למעלה בלילה"},
{"kind":"word","id":"w-river","text":"נהר","tags":["basic"],"hint":"מים זורמים בו כל הזמן"},
{"kind":"word","id":"w-field","text":"שדה","tags":["samech-sin","he-alef-end"],"hint":"שטח גדול שבו מגדלים חיטה"},
{"kind":"word","id":"w-hill","text":"גבעה","tags":["alef-ayin","he-alef-end","vav-bet"],"hint":"הר קטן"},
{"kind":"word","id":"w-air","text":"אוויר","tags":["double-vav-yod","alef-ayin"],"hint":"נושמים אותו כל הזמן"},
{"kind":"word","id":"w-rainbow","text":"קשת","tags":["kaf-kuf","tet-tav"],"hint":"צבעונית למעלה אחרי הגשם"},
{"kind":"word","id":"w-morning","text":"בוקר","tags":["kaf-kuf","male-haser"],"hint":"הזמן שבו קמים"},
{"kind":"word","id":"w-path","text":"שביל","tags":["vav-bet","male-haser"],"hint":"דרך צרה ללכת בה"},
{"kind":"word","id":"w-bridge","text":"גשר","tags":["basic"],"hint":"עוברים עליו מעל הנהר"},
{"kind":"word","id":"w-farm","text":"חווה","tags":["double-vav-yod","het-chaf","he-alef-end"],"hint":"מקום עם פרות, תרנגולות ושדות"},
{"kind":"word","id":"w-tractor","text":"טרקטור","tags":["tet-tav","kaf-kuf","male-haser"],"hint":"רכב חזק שעובד בשדה"},
{"kind":"word","id":"w-horse","text":"סוס","tags":["samech-sin","male-haser"],"hint":"רוכבים עליו, והוא דוהר"},
{"kind":"word","id":"w-sheep","text":"כבש","tags":["samech-sin","kaf-kuf","vav-bet"],"hint":"יש לו צמר לבן"},
{"kind":"word","id":"w-duck","text":"ברווז","tags":["double-vav-yod","vav-bet"],"hint":"עוף ששוחה באגם ואומר גע גע"},
{"kind":"word","id":"w-chair","text":"כיסא","tags":["he-alef-end","kaf-kuf","samech-sin","male-haser"],"hint":"יושבים עליו ליד השולחן"},
{"kind":"word","id":"w-stairs","text":"מדרגות","tags":["plural-suffix","tet-tav","male-haser"],"hint":"עולים בהן לקומה שלמעלה"},
{"kind":"word","id":"w-grapes","text":"ענבים","tags":["alef-ayin","plural-suffix","vav-bet"],"hint":"פרי קטן שגדל באשכול"},
{"kind":"word","id":"w-eggs","text":"ביצים","tags":["plural-suffix","male-haser"],"hint":"יוצאים מהן אפרוחים"},
{"kind":"word","id":"w-in-the-forest","text":"ביער","tags":["prefix","alef-ayin"],"hint":"בתוך המקום שיש בו הרבה עצים"},
{"kind":"word","id":"w-to-the-garden","text":"לגינה","tags":["prefix","male-haser","he-alef-end"],"hint":"לאן הולכים להשקות את הפרחים"},
{"kind":"word","id":"w-in-the-morning","text":"בבוקר","tags":["prefix","kaf-kuf","male-haser"],"hint":"מתי קמים לבית הספר"},
{"kind":"word","id":"w-at-night","text":"בלילה","tags":["prefix","he-alef-end"],"hint":"מתי רואים את הירח"},
{"kind":"sentence","id":"s-cow-milk","text":"הפרה נותנת חלב","tags":["prefix","he-alef-end","het-chaf"],"focus":["הפרה","חלב"]},
{"kind":"sentence","id":"s-sun-sky","text":"השמש מאירה בשמיים","tags":["prefix","double-vav-yod"],"focus":["השמש","בשמיים"]},
{"kind":"sentence","id":"s-baby-bed","text":"התינוק ישן במיטה","tags":["prefix","tet-tav","male-haser"],"focus":["התינוק","במיטה"]},
{"kind":"sentence","id":"s-dog-yard","text":"הכלב רץ בחצר","tags":["prefix","het-chaf"],"focus":["הכלב","בחצר"]},
{"kind":"sentence","id":"s-dad-door","text":"אבא פותח את הדלת","tags":["tet-tav","he-alef-end","prefix"],"focus":["אבא","הדלת"]},
{"kind":"sentence","id":"s-grandma-cake","text":"סבתא אופה עוגה טעימה","tags":["he-alef-end","alef-ayin","male-haser"],"focus":["סבתא","עוגה"]},
{"kind":"sentence","id":"s-bird-tree","text":"הציפור עפה אל העץ","tags":["prefix","male-haser","final-letters"],"focus":["הציפור","העץ"]},
{"kind":"sentence","id":"s-flowers-garden","text":"יש פרחים יפים בגינה","tags":["plural-suffix","prefix","male-haser"],"focus":["פרחים","בגינה"]},
{"kind":"sentence","id":"s-bee-flower","text":"הדבורה עפה אל הפרח","tags":["prefix","het-chaf"],"focus":["הדבורה","הפרח"]},
{"kind":"sentence","id":"s-bread-table","text":"אמא שמה לחם על השולחן","variants":["אימא שמה לחם על השולחן"],"tags":["final-letters","male-haser","prefix","het-chaf"],"focus":["לחם","השולחן"]},
{"kind":"sentence","id":"s-horse-carrot","text":"הסוס אוכל גזר","tags":["samech-sin","male-haser"],"focus":["הסוס","גזר"]},
{"kind":"sentence","id":"s-rain-rainbow","text":"ירד גשם והופיעה קשת","tags":["final-letters","kaf-kuf","tet-tav"],"focus":["גשם","קשת"]},
{"kind":"sentence","id":"s-wooden-fence","text":"אנחנו בונים גדר מעץ","tags":["prefix","final-letters"],"focus":["גדר","מעץ"]},
{"kind":"sentence","id":"s-cat-milk","text":"החתול שותה חלב","tags":["het-chaf","tet-tav","prefix"],"focus":["החתול","חלב"]},
{"kind":"sentence","id":"s-rabbit-field","text":"הארנב קופץ בשדה","tags":["prefix","samech-sin","alef-ayin"],"focus":["הארנב","בשדה"]},
{"kind":"sentence","id":"s-brother-ball","text":"אחי משחק בכדור","tags":["prefix","kaf-kuf","samech-sin"],"focus":["משחק","בכדור"]},
{"kind":"sentence","id":"s-rooster-morning","text":"התרנגול קורא בבוקר","tags":["prefix","male-haser","kaf-kuf"],"focus":["התרנגול","בבוקר"]},
{"kind":"sentence","id":"s-girl-water","text":"הילדה שותה כוס מים","tags":["kaf-kuf","samech-sin","final-letters"],"focus":["כוס","מים"]},
{"kind":"sentence","id":"s-butterfly-leaf","text":"הפרפר נח על עלה","tags":["prefix","alef-ayin","he-alef-end"],"focus":["הפרפר","עלה"]},
{"kind":"sentence","id":"s-grandpa-planks","text":"סבא בונה בית מקרשים","tags":["prefix","plural-suffix","kaf-kuf"],"focus":["בית","מקרשים"]}
] as Record<string, unknown>[]).map((x) => ({ grade: 4, biome: 'caves', source: 'builtin', ...x }) as unknown as ContentItem);

const POOL: ContentItem[] = [...SAMPLE, ...FROZEN];

/** FNV-1a over a string, hex. */
function fnv(s: string, h = 0x811c9dc5): number {
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Digest of every exercise for every item × ladder type × tts × 500 seeds. */
function digest(extra: Partial<GenerateCtx> = {}): string {
  let h = 0x811c9dc5;
  for (const item of POOL) {
    const ladder: readonly ExerciseType[] = item.kind === 'word' ? WORD_LADDER : SENTENCE_LADDER;
    for (const type of ladder) {
      for (const tts of [true, false]) {
        for (let seed = 0; seed < 500; seed++) {
          const spec = generateExercise(item, type, { rng: createRng(seed), pool: POOL, tts, ...extra });
          h = fnv(JSON.stringify(spec), h);
        }
      }
    }
  }
  return h.toString(16);
}

/** Phase-1 digest, measured on the code before C-GEN (2026-12-23). */
const PHASE1_DIGEST = '594c26ea';

/** The digest runs ~170k generations; give it room on a loaded machine. */
const SLOW = { timeout: 60_000 };

describe('phase-1 output is unchanged without misconceptions', () => {
  it('500-seed digest with the field absent equals the phase-1 digest', () => {
    expect(digest()).toBe(PHASE1_DIGEST);
  }, SLOW.timeout);
  it('a provider that returns nothing gives the same output', () => {
    expect(digest({ misconceptions: () => [] })).toBe(PHASE1_DIGEST);
  }, SLOW.timeout);
  it('a provider whose distractors are all invalid (the answer, a variant, nikud of it) gives the same output', () => {
    const bad = (item: ContentItem): SpellDistractor[] => [
      { text: item.text, rule: 'merge-he' },
      { text: ` ${item.text}.`, rule: 'final-mid' },
      ...(item.variants ?? []).map((v): SpellDistractor => ({ text: v, rule: 'plural-stem' })),
      { text: '', rule: 'hifil-yod' },
    ];
    expect(digest({ misconceptions: bad })).toBe(PHASE1_DIGEST);
  }, SLOW.timeout);
});

const rule = 'merge-he' as const;
const ctx = (seed: number, m: (item: ContentItem) => SpellDistractor[], tts = true): GenerateCtx =>
  ({ rng: createRng(seed), pool: POOL, tts, misconceptions: m });

describe('pick-correct uses named-misconception distractors first', () => {
  const sea = word('w-sea', 'לים', { tags: ['prefix', 'final-letters'] });
  it('both named distractors are shown, with the answer, 3 options', () => {
    const m = () => [{ text: 'להים', rule }, { text: 'ל ים', rule: 'split-prefix' as const }];
    for (let seed = 0; seed < 200; seed++) {
      const s = generateExercise(sea, 'pick-correct', ctx(seed, m));
      if (s.type !== 'pick-correct') throw new Error('type');
      expect(s.options).toHaveLength(3);
      expect(new Set(s.options)).toEqual(new Set(['לים', 'להים', 'ל ים']));
      expect(s.answer).toBe('לים');
    }
  });
  it('a single named distractor is used and the rest is filled by misspell', () => {
    const m = () => [{ text: 'להים', rule }];
    for (let seed = 0; seed < 200; seed++) {
      const s = generateExercise(sea, 'pick-correct', ctx(seed, m));
      if (s.type !== 'pick-correct') throw new Error('type');
      expect(s.options).toContain('להים');
      expect(s.options).toContain('לים');
      expect(s.options).toHaveLength(3);
      expect(new Set(s.options).size).toBe(3);
    }
  });
  it('at most 2 of many named distractors are shown, chosen by the rng', () => {
    const many = ['להים', 'לאים', 'ליים', 'לימ'].map((text): SpellDistractor => ({ text, rule }));
    const seen = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const s = generateExercise(sea, 'pick-correct', ctx(seed, () => many));
      if (s.type !== 'pick-correct') throw new Error('type');
      expect(s.options).toHaveLength(3);
      s.options.filter((o) => o !== 'לים').forEach((o) => { expect(many.map((d) => d.text)).toContain(o); seen.add(o); });
    }
    expect(seen.size).toBe(4);
  });
  it('never offers the answer, a variant, a nikud/punctuation copy of either, or a duplicate', () => {
    const mom = word('w-mom', 'אמא', { variants: ['אימא'], tags: ['he-alef-end'] });
    const m = () => [
      { text: 'אימא', rule }, { text: 'אִמָּא', rule }, { text: 'אמא!', rule }, { text: 'אמה', rule }, { text: 'אמה', rule }, { text: 'אָמָה', rule },
    ];
    for (let seed = 0; seed < 300; seed++) {
      const s = generateExercise(mom, 'pick-correct', ctx(seed, m));
      if (s.type !== 'pick-correct') throw new Error('type');
      expect(s.options).toContain('אמה');
      expect(s.options.filter((o) => matchesItem(o, mom))).toEqual(['אמא']);
      expect(new Set(s.options.map(normalizeSentence)).size).toBe(s.options.length);
      expect(checkAnswer(s, { kind: 'text', value: 'אמה' }, mom).correct).toBe(false);
    }
  });
  it('a distractor that is a split prefix is checked as wrong', () => {
    const s = generateExercise(sea, 'pick-correct', ctx(3, () => [{ text: 'ל ים', rule: 'split-prefix' }]));
    expect(checkAnswer(s, { kind: 'text', value: 'ל ים' }, sea).correct).toBe(false);
    expect(checkAnswer(s, { kind: 'text', value: s.answer }, sea).correct).toBe(true);
  });
});

describe('find-mob and broken-ai plant a named misconception', () => {
  const run = sentence('s-run', 'הילד רץ לגן.', ['רץ'], { tags: ['final-letters', 'prefix'] });
  it('find-mob: a word-level distractor replaces the word it misspells', () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = generateExercise(run, 'find-mob', ctx(seed, () => [{ text: 'להגן', rule }]));
      if (s.type !== 'find-mob') throw new Error('type');
      expect(s.wrongIndex).toBe(2);
      expect(s.words).toEqual(['הילד', 'רץ', 'להגן']);
      expect(s.answer).toBe('לגן');
      expect(checkAnswer(s, { kind: 'find-mob', index: 2, value: 'לגן' }, run).correct).toBe(true);
      expect(checkAnswer(s, { kind: 'find-mob', index: 2, value: 'להגן' }, run).correct).toBe(false);
    }
  });
  it('find-mob: a whole-sentence distractor with one changed word works too', () => {
    const s = generateExercise(run, 'find-mob', ctx(1, () => [{ text: 'הילד רץ להגן.', rule }]));
    if (s.type !== 'find-mob') throw new Error('type');
    expect(s.words[s.wrongIndex]).toBe('להגן');
    expect(s.wrongIndex).toBe(2);
  });
  it('find-mob: a distractor that fits no word (or is ambiguous) is ignored, output as phase 1', () => {
    const cat = sentence('s-cat2', 'חתול גדול', [], { tags: ['basic'] });
    for (const text of ['פילפילון', 'חתול גדול ויפה', 'חתול', 'חתול גדול']) {
      for (let seed = 0; seed < 50; seed++) {
        const a = generateExercise(cat, 'find-mob', ctx(seed, () => [{ text, rule }]));
        const b = generateExercise(cat, 'find-mob', { rng: createRng(seed), pool: POOL, tts: true });
        expect(a).toEqual(b);
      }
    }
  });
  it('find-mob: a distractor that turns the sentence into a variant is never used', () => {
    const mom = sentence('s-mom', 'אמא קוראת ספר', ['קוראת'], { variants: ['אימא קוראת ספר'], tags: ['alef-ayin'] });
    for (let seed = 0; seed < 100; seed++) {
      const a = generateExercise(mom, 'find-mob', ctx(seed, () => [{ text: 'אימא', rule }]));
      const b = generateExercise(mom, 'find-mob', { rng: createRng(seed), pool: POOL, tts: true });
      expect(a).toEqual(b);
    }
  });
  it('find-mob prefers a named distractor on a focus word', () => {
    const cat = sentence('s-cat', 'החתול שותה חלב בבוקר', ['חלב', 'בבוקר'], { tags: ['het-chaf'] });
    const m = () => [{ text: 'בהבוקר', rule }, { text: 'התחול', rule }];
    for (let seed = 0; seed < 100; seed++) {
      const s = generateExercise(cat, 'find-mob', ctx(seed, m));
      if (s.type !== 'find-mob') throw new Error('type');
      expect(s.words[s.wrongIndex]).toBe('בהבוקר');
    }
  });
  it('broken-ai: the robot transcript carries the named error, and never equals the sentence', () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = generateExercise(run, 'broken-ai', ctx(seed, () => [{ text: 'להגן', rule }]));
      if (s.type !== 'broken-ai') throw new Error('type');
      expect(words(s.shown)[2]).toBe('להגן');
      expect(matchesItem(s.shown, run)).toBe(false);
      expect(s.answer).toBe(run.text);
    }
  });
  it('broken-ai keeps a split prefix as two words in the transcript', () => {
    const s = generateExercise(run, 'broken-ai', ctx(0, () => [{ text: 'ל גן', rule: 'split-prefix' }]));
    if (s.type !== 'broken-ai') throw new Error('type');
    expect(s.shown).toContain('ל גן');
    expect(matchesItem(s.shown, run)).toBe(false);
  });
});

describe('validity over the frozen bank (a noisy provider)', () => {
  /** Mixes real-looking errors with invalid ones: the text itself, each variant, each sentence word unchanged. */
  const noisy = (item: ContentItem): SpellDistractor[] => {
    const ws = words(item.text);
    const out: SpellDistractor[] = [{ text: item.text, rule }, ...(item.variants ?? []).map((v): SpellDistractor => ({ text: v, rule }))];
    for (const w of ws) {
      out.push({ text: w, rule });
      out.push({ text: `${w}ה`, rule });
      if (/^[בכל]/.test(w)) out.push({ text: `${w[0]}ה${w.slice(1)}`, rule });
    }
    return out;
  };
  it('pick-correct: exactly one option is accepted, options are distinct, answer is the text', () => {
    for (const item of POOL.filter((i) => i.kind === 'word')) {
      for (let seed = 0; seed < 500; seed++) {
        const s = generateExercise(item, 'pick-correct', ctx(seed, noisy));
        if (s.type !== 'pick-correct') throw new Error('type');
        expect(s.options.filter((o) => matchesItem(o, item))).toEqual([s.answer]);
        expect(s.answer).toBe(normalizeWord(item.text));
        expect(new Set(s.options.map(normalizeSentence)).size).toBe(s.options.length);
      }
    }
  }, SLOW.timeout);
  it('find-mob / broken-ai: the shown sentence is never accepted; fixing the marked word is', () => {
    for (const item of POOL.filter((i) => i.kind === 'sentence')) {
      for (let seed = 0; seed < 500; seed++) {
        const f = generateExercise(item, 'find-mob', ctx(seed, noisy));
        if (f.type !== 'find-mob') throw new Error('type');
        expect(matchesItem(f.words.join(' '), item)).toBe(false);
        expect(checkAnswer(f, { kind: 'find-mob', index: f.wrongIndex, value: f.answer }, item).correct).toBe(true);
        const b = generateExercise(item, 'broken-ai', ctx(seed, noisy));
        if (b.type !== 'broken-ai') throw new Error('type');
        expect(matchesItem(b.shown, item)).toBe(false);
      }
    }
  }, SLOW.timeout);
});

describe('trap spots for prefix and plural-suffix (pedagogy §2.2)', () => {
  const cave = word('w-in-cave', 'במערה', { tags: ['prefix', 'alef-ayin', 'he-alef-end'] });
  const deep = word('w-deep', 'לעומק', { tags: ['prefix', 'alef-ayin', 'kaf-kuf', 'male-haser'] });
  it('prefix: blanks the ב/כ/ל prefix, options with and without the swallowed ה', () => {
    for (const [item, p] of [[cave, 'ב'], [deep, 'ל']] as const) {
      for (let seed = 0; seed < 100; seed++) {
        const r = trapBlank(item, createRng(seed), 'prefix');
        expect(r.usedTag).toBe(true);
        expect(r.blank).toBe(0);
        expect(r.answer).toBe(p);
        expect(new Set(r.options)).toEqual(new Set([p, `${p}ה`]));
        expect(r.display[0]).toBe('_');
        expect(r.display.slice(1).join('')).toBe(normalizeWord(item.text).slice(1));
      }
    }
  });
  it('prefix: no spot for ו/מ/ש/ה prefixes, short words, or a ה right after the prefix', () => {
    for (const text of ['ובית', 'מהבית', 'שלי', 'הילד', 'לב', 'בהר']) {
      const r = trapBlank(word('w-x', text, { tags: ['prefix'] }), createRng(1), 'prefix');
      expect(r.usedTag).toBe(false);
    }
  });
  it('plural-suffix: blanks the ending as one tile, ים or ות', () => {
    const cases: [string, string, string[]][] = [
      ['פנסים', 'ים', ['ים', 'ות', 'ימ']],
      ['מערות', 'ות', ['ות', 'ים', 'וט']],
    ];
    for (const [text, ending, opts] of cases) {
      const item = word('w-p', text, { tags: ['plural-suffix'] });
      for (let seed = 0; seed < 100; seed++) {
        const r = trapBlank(item, createRng(seed), 'plural-suffix');
        expect(r.usedTag).toBe(true);
        expect(r.answer).toBe(ending);
        expect(r.blank).toBe(text.length - 2);
        expect(r.display).toEqual([...text.slice(0, -2)].concat('_'));
        expect(new Set(r.options)).toEqual(new Set(opts));
      }
    }
  });
  it('plural-suffix: an option that forms a variant is dropped; no spot on short or non-plural words', () => {
    const item = word('w-p', 'מכרות', { variants: ['מכרים'], tags: ['plural-suffix'] });
    const r = trapBlank(item, createRng(2), 'plural-suffix');
    expect(r.options).not.toContain('ים');
    expect(r.options).toContain('ות');
    for (const text of ['ים', 'זית', 'שולחן']) {
      expect(trapBlank(word('w-q', text, { tags: ['plural-suffix'] }), createRng(1), 'plural-suffix').usedTag).toBe(false);
    }
  });
});
