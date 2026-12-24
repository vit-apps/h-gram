/**
 * Named spelling misconceptions (spelling-advanced-pedagogy §1.3): each rule turns a correct text into the error a
 * child really makes, so a distractor can be named in the feedback. hebrew-expert (task HE-MIS).
 *
 * A rule is pure: (text, item) → the whole text with ONE spot changed, or null. It reads the nikud of `item.speak`
 * (aligned word by word with the text) to see the grammar: a merged article, a piel past, a hifil past, a doubled
 * consonant ו/י, a qubuts. A rule fires only where the nikud proves the pattern; when it is unsure it stays silent.
 * Sentences: focus words are tried first, then the others; the first valid spot wins.
 *
 * The validity filter (§1.3) is applied inside every rule, so MISCONCEPTIONS[id] never returns an invalid distractor:
 *   1. never the text or a variant (matchesItem);
 *   2. the changed word is not a real word (REAL_WORDS + every bank text and every bank-sentence word);
 *   3. it sounds like the answer (by construction: each rule only moves silent letters, final forms or spacing);
 *   4. one rule per distractor (misconceptionDistractors drops a text that an earlier rule already gave).
 * Decision: the "context only" cases of §1.3 (טייל → טיל, חבריו → חברו) are NOT produced here, because this function
 * feeds the context-free formats (pick-correct, find-mob, broken-ai). The context formats use `choice` sentences.
 * Tests: tests/content/misconceptions.test.ts. Wired into exercise generation through GenerateCtx.misconceptions.
 */
import type { ContentItem, SpellDistractor, SpellMisconception } from '../core/types';
import { FINALS, matchesItem, normalizeSentence, normalizeWord, toRegularForm } from '../core/hebrew';
import { SENTENCES } from './bank-sentences';
import { WORDS } from './bank-words';
import { citadelContent } from './citadel';
import { REAL_WORDS_EXTRA } from './real-words';

export type MisconceptionRule = (word: string, item: ContentItem) => string | null;

/** Words that are real Hebrew words, so they are never a context-free distractor (bank texts are added at runtime). */
export const REAL_WORDS: readonly string[] = REAL_WORDS_EXTRA;

/** The 21 rules in feedback order (pedagogy §1.3 table order). */
export const MISCONCEPTION_ORDER: readonly SpellMisconception[] = [
  'merge-he', 'split-prefix', 'smichut-he', 'final-mid', 'final-missing', 'hifil-yod', 'piel-no-yod', 'piel-extra-yod',
  'lamed-he-alef', 'hitpael-unswap', 'hitpael-unassimilate', 'nifal-haser', 'pual-haser', 'plural-gender',
  'plural-stem', 'vav-single', 'yod-double-wrong', 'holam-extra-vav', 'hiriq-extra-yod', 'kubuts-no-vav', 'poss-yod',
];

// ───────────────────────── nikud model ─────────────────────────

const SHEVA = '\u05B0';
const HATAF_SEGOL = '\u05B1';
const HATAF_PATAH = '\u05B2';
const HATAF_QAMATZ = '\u05B3';
const HIRIQ = '\u05B4';
const TSERE = '\u05B5';
const SEGOL = '\u05B6';
const PATAH = '\u05B7';
const QAMATZ = '\u05B8';
const HOLAM = '\u05B9';
const HOLAM_VAV = '\u05BA';
const QUBUTS = '\u05BB';
const DAGESH = '\u05BC';
const VOWELS = [SHEVA, HATAF_SEGOL, HATAF_PATAH, HATAF_QAMATZ, HIRIQ, TSERE, SEGOL, PATAH, QAMATZ, HOLAM, HOLAM_VAV, QUBUTS];
const LETTER_RE = /[\u05D0-\u05EA]/;
const MARK_RE = /[\u05B0-\u05BC\u05C1\u05C2\u05C7]/;

/** One letter of a pointed word: the letter and its marks (vowel, dagesh; shin/sin dots dropped). */
interface L { ch: string; m: string }

function parsePointed(s: string): L[] {
  const out: L[] = [];
  for (const c of s.normalize('NFD')) {
    if (LETTER_RE.test(c)) out.push({ ch: c, m: '' });
    else if (MARK_RE.test(c) && out.length > 0 && c !== '\u05C1' && c !== '\u05C2') {
      (out[out.length - 1] as L).m += c === '\u05C7' ? QAMATZ : c;
    }
  }
  return out;
}

const has = (l: L | undefined, mark: string): boolean => !!l && l.m.includes(mark);
const vowelOf = (l: L | undefined): string => (l ? [...l.m].filter((c) => VOWELS.includes(c)).join('') : '');
const bare = (l: L | undefined): boolean => !!l && l.m === '';
/** A ו that is a vowel letter: holam male (וֹ) or shuruk (וּ). */
const vowelVav = (l: L | undefined): boolean => !!l && l.ch === 'ו' && (l.m === HOLAM || l.m === HOLAM_VAV || l.m === DAGESH);
const isGuttural = (ch: string | undefined): boolean => !!ch && 'אהחער'.includes(ch);

// ───────────────────────── lexicon ─────────────────────────

let stemsCache: Set<string> | null = null;
let realCache: Set<string> | null = null;

/** Every bank word text and every word of a bank sentence (citadel items included). Used to recognize stems. */
function stems(): Set<string> {
  if (!stemsCache) {
    const s = new Set<string>();
    const items: ContentItem[] = [...WORDS, ...SENTENCES, ...citadelContent().items];
    for (const i of items) {
      for (const t of [i.text, ...(i.variants ?? [])]) {
        const n = normalizeSentence(t);
        if (i.kind === 'word') s.add(n);
        for (const w of n.split(' ')) if (w) s.add(w);
      }
    }
    stemsCache = s;
  }
  return stemsCache;
}

/** Real words: the stems plus REAL_WORDS. */
function realWords(): Set<string> {
  realCache ??= new Set([...stems(), ...REAL_WORDS.map(normalizeWord)]);
  return realCache;
}

/** True when `w` is a real word (a lexicon word, or a bank phrase such as a compound). */
export function isRealWord(w: string): boolean {
  return realWords().has(normalizeSentence(w));
}

// ───────────────────────── token plumbing ─────────────────────────

interface Tok {
  /** The plain word, no nikud. */
  text: string;
  /** Its pointed letters, aligned 1:1 with `text`; null when speak is missing or doesn't align. */
  L: L[] | null;
  index: number;
  all: Tok[];
}

function tokenize(text: string, item: ContentItem): Tok[] {
  const ws = normalizeSentence(text).split(' ').filter(Boolean);
  const sp = text === item.text && item.speak ? item.speak.split(/\s+/).filter((x) => normalizeWord(x)) : [];
  const all: Tok[] = [];
  ws.forEach((w, index) => {
    let L: L[] | null = null;
    if (sp.length === ws.length) {
      const p = parsePointed(sp[index] as string);
      if (p.map((l) => l.ch).join('') === w) L = p;
    }
    all.push({ text: w, L, index, all });
  });
  return all;
}

/** Inner letters regular, the last one final. */
function finalize(letters: string[]): string {
  return letters.map((c, i) => (i === letters.length - 1 ? (FINALS[c] ?? c) : toRegularForm(c))).join('');
}

const chars = (t: Tok): string[] => [...t.text];
const insertAt = (t: Tok, i: number, s: string): string => finalize([...chars(t).slice(0, i), ...s, ...chars(t).slice(i)]);
const dropAt = (t: Tok, i: number): string => finalize([...chars(t).slice(0, i), ...chars(t).slice(i + 1)]);
const setAt = (t: Tok, i: number, s: string): string => finalize([...chars(t).slice(0, i), ...s, ...chars(t).slice(i + 1)]);

/** A token rule: the replacement for the token (or for `span` tokens from it), or null. */
type TokRule = (t: Tok, item: ContentItem) => string | { span: number; text: string } | null;

interface RuleOpts {
  /** Skip the real-word check of the changed word (merge-he: להים is the error even though הים is a word). */
  realWordInStemOk?: boolean;
}

const PREFIX_LETTERS = 'ובכלמשה';

/** True when the changed word (or phrase) is a real word, also behind the same 1–2 prefix letters as the original. */
function changedIsReal(orig: string, cand: string, opts: RuleOpts): boolean {
  if (isRealWord(cand)) return true;
  if (cand.includes(' ')) return false;
  if (opts.realWordInStemOk) return false;
  for (let k = 1; k <= 2; k++) {
    const p = orig.slice(0, k);
    if (cand.slice(0, k) !== p || ![...p].every((c) => PREFIX_LETTERS.includes(c))) break;
    if (stems().has(orig.slice(k)) && isRealWord(cand.slice(k))) return true;
  }
  return false;
}

/** Sentence order: focus words first, then the rest, each group left to right. */
function tokenOrder(toks: Tok[], item: ContentItem): Tok[] {
  if (item.kind !== 'sentence') return toks;
  const focus = new Set(item.focus.map(normalizeWord));
  return [...toks.filter((t) => focus.has(t.text)), ...toks.filter((t) => !focus.has(t.text))];
}

function rule(fn: TokRule, opts: RuleOpts = {}): MisconceptionRule {
  return (word, item) => {
    const toks = tokenize(word, item);
    for (const t of tokenOrder(toks, item)) {
      const r = fn(t, item);
      if (r === null) continue;
      const { span, text } = typeof r === 'string' ? { span: 1, text: r } : r;
      const orig = toks.slice(t.index, t.index + span).map((x) => x.text).join(' ');
      if (!text || text === orig) continue;
      if (changedIsReal(orig, text, opts)) continue;
      const out = [...toks.slice(0, t.index).map((x) => x.text), text, ...toks.slice(t.index + span).map((x) => x.text)].join(' ');
      if (normalizeSentence(out) === normalizeSentence(item.text) || matchesItem(out, item)) continue;
      return out;
    }
    return null;
  };
}

// ───────────────────────── prefix helpers ─────────────────────────

/** Words whose first letters look like a merged article in the nikud but are part of the word. */
const NOT_ARTICLE = new Set(['ברד', 'ברק', 'כאן', 'לעוף', 'לרוץ', 'לרום', 'כדור', 'כבאי', 'כבאים', 'בנאי', 'בזלת', 'ברזל']);

/**
 * Is the letter at p a ב/כ/ל that swallowed the article (בַּגַּן, לַיָּם, בָּאוֹהֶל, בֶּהָרִים)? Patah + dagesh;
 * qamatz before א/ע/ר/ה; patah before ה/ח; segol before ה/ח/ע with qamatz. A hataf after the vowel means no article.
 */
function mergedArticleAt(L: L[], p: number): boolean {
  const l = L[p];
  const n = L[p + 1];
  if (!l || !n || !'בכל'.includes(l.ch)) return false;
  const v = vowelOf(l);
  const nv = vowelOf(n);
  if (nv === HATAF_PATAH && v === PATAH) return false;
  if (nv === HATAF_SEGOL || nv === HATAF_QAMATZ) return false;
  if (v === PATAH && has(n, DAGESH)) return true;
  if (v === QAMATZ && 'אערה'.includes(n.ch) && !has(n, DAGESH)) return true;
  if (v === PATAH && 'הח'.includes(n.ch) && !has(n, DAGESH) && nv !== HATAF_PATAH) return true;
  if (v === SEGOL && 'החע'.includes(n.ch) && (nv === QAMATZ || nv === HATAF_QAMATZ)) return true;
  return false;
}

/** The article ה (הַבַּיִת, הָאוֹר, הֶהָרִים) at p. */
function articleAt(L: L[], p: number): boolean {
  const l = L[p];
  const n = L[p + 1];
  if (!l || !n || l.ch !== 'ה') return false;
  const v = vowelOf(l);
  if (v === PATAH && (has(n, DAGESH) || 'הח'.includes(n.ch))) return true;
  if (v === QAMATZ && 'אערה'.includes(n.ch) && !has(n, DAGESH)) return true;
  if (v === SEGOL && 'החע'.includes(n.ch) && (vowelOf(n) === QAMATZ || vowelOf(n) === HATAF_QAMATZ)) return true;
  return false;
}

/** A non-article prefix letter at p (ו, ב/כ/ל with sheva or hiriq, מ with hiriq + dagesh or tsere, שֶׁ + dagesh). */
function plainPrefixAt(L: L[], p: number): boolean {
  const l = L[p];
  const n = L[p + 1];
  if (!l || !n) return false;
  const v = vowelOf(l);
  if (l.ch === 'ו') return p === 0 && (v === SHEVA || l.m === DAGESH);
  if ('בכל'.includes(l.ch)) return v === SHEVA || (v === HIRIQ && vowelOf(n).startsWith(SHEVA));
  if (l.ch === 'מ') return (v === HIRIQ && has(n, DAGESH)) || (v === TSERE && isGuttural(n.ch));
  if (l.ch === 'ש') return v === SEGOL && (has(n, DAGESH) || isGuttural(n.ch));
  return false;
}

/**
 * The prefix chain of a token: the longest run of prefix letters (nikud-checked) whose rest is a known word.
 * Returns the stem start and whether the last prefix is a merged article; null when the token has no prefix.
 */
function prefixChain(t: Tok): { stem: number; merged: boolean; article: boolean } | null {
  const L = t.L;
  if (!L || NOT_ARTICLE.has(t.text)) return null;
  let best: { stem: number; merged: boolean; article: boolean } | null = null;
  const walk = (p: number, merged: boolean, article: boolean): void => {
    if (p > 0 && p < L.length - 1 && stems().has(t.text.slice(p))) best = { stem: p, merged, article };
    if (p >= 3 || p >= L.length - 2) return;
    if (merged || article) return; // nothing comes after the article
    if (mergedArticleAt(L, p)) walk(p + 1, true, false);
    if (articleAt(L, p)) walk(p + 1, false, true);
    if (plainPrefixAt(L, p)) walk(p + 1, false, false);
  };
  walk(0, false, false);
  return best;
}

/** Where a verb form starts after the prefixes ו / שֶׁ / כְּשֶׁ (nikud only; verb forms are rarely in the lexicon). */
function verbStart(L: L[], allowArticle = false): number {
  let s = 0;
  if (L[0]?.ch === 'ו' && (vowelOf(L[0]) === SHEVA || L[0].m === DAGESH) && L.length > 4) s = 1;
  if (L[s]?.ch === 'כ' && vowelOf(L[s]) === SHEVA && L[s + 1]?.ch === 'ש' && vowelOf(L[s + 1]) === SEGOL) s += 2;
  else if (L[s]?.ch === 'ש' && vowelOf(L[s]) === SEGOL && (has(L[s + 1], DAGESH) || isGuttural(L[s + 1]?.ch))) s += 1;
  if (allowArticle && L[s]?.ch === 'ה' && vowelOf(L[s]) === PATAH && has(L[s + 1], DAGESH)) s += 1;
  return s;
}

const rest = (t: Tok, from: number): string => t.text.slice(from);
/** Letters and marks in a canonical order, to compare two pointed words. */
const pointedKey = (L: L[]): string => L.map((l) => l.ch + [...l.m].sort().join('')).join('');

// ───────────────────────── word lists (lexical knowledge) ─────────────────────────

/** Compounds (סמיכות) whose article sits on the second noun. */
const SMICHUT: readonly [string, string][] = [
  ['בית', 'הספר'], ['כדור', 'הארץ'], ['הר', 'הגעש'], ['מלך', 'האש'], ['אור', 'השמש'], ['אור', 'הירח'],
  ['גן', 'החיות'], ['גן', 'הילדים'], ['יום', 'ההולדת'], ['חוף', 'הים'], ['ארמון', 'המלך'], ['תקרת', 'המערה'],
  ['אור', 'הפנס'], ['שפת', 'הים'], ['ראש', 'ההר'], ['כף', 'היד'], ['ארוחת', 'הבוקר'], ['חדר', 'האוכל'],
];

/** Compounds whose first word ends in a final letter (for final-missing); the second word may lack the article. */
const FINAL_COMPOUNDS: readonly [string, string][] = [
  ['מלך', 'האש'], ['גן', 'חיות'], ['גן', 'החיות'], ['גן', 'ילדים'], ['גן', 'הילדים'], ['יום', 'הולדת'],
  ['יום', 'ההולדת'], ['חוף', 'הים'], ['ארמון', 'המלך'], ['כף', 'היד'], ['שעון', 'מעורר'], ['עץ', 'התפוח'],
  ['ארון', 'הבגדים'], ['חלון', 'הראווה'], ['ראש', 'השנה'],
];

/** Masculine nouns with ־ות and feminine nouns with ־ים: the "expected" ending is the error. */
const PLURAL_GENDER: Record<string, string> = {
  'שולחנות': 'שולחנים', 'חלונות': 'חלונים', 'כיסאות': 'כיסאים', 'אוצרות': 'אוצרים', 'מטבעות': 'מטבעים',
  'מפתחות': 'מפתחים', 'מכרות': 'מכרים', 'לילות': 'לילים', 'קולות': 'קולים', 'מקומות': 'מקומים', 'חלומות': 'חלומים',
  'ארונות': 'ארונים', 'רחובות': 'רחובים', 'כוחות': 'כוחים', 'לוחות': 'לוחים', 'קירות': 'קירים', 'זנבות': 'זנבים',
  'עפרונות': 'עפרונים', 'מקלות': 'מקלים', 'אורות': 'אורים',
  'נמלים': 'נמלות', 'ביצים': 'ביצות', 'דבורים': 'דבורות', 'מילים': 'מילות', 'אבנים': 'אבנות', 'גחלים': 'גחלות',
  'תולעים': 'תולעות', 'יונים': 'יונות', 'תאנים': 'תאנות', 'צפרדעים': 'צפרדעות', 'ציפורים': 'ציפורות',
  'פעמים': 'פעמות',
};

/** Plurals whose stem changes; the error keeps the singular stem. `speak` pins the reading when the text is ambiguous. */
const PLURAL_STEM: { from: string; to: string; speak?: string }[] = [
  { from: 'בתים', to: 'ביתים' },
  { from: 'עפרונות', to: 'עיפרונות' },
  { from: 'ערים', to: 'עירים', speak: 'עָרִים' },
  { from: 'אחיות', to: 'אחותות' },
  { from: 'בנות', to: 'בתות' },
];

/** Words with a qamatz qatan written as ו in כתיב מלא (the ו has a holam dot in speak, so the nikud can't tell). */
const QAMATZ_QATAN = new Set(['אוזניים', 'חוכמה', 'תוכנית', 'עוצמה', 'צוהריים', 'קורבן', 'תוכנה', 'אומנות', 'יופי']);

/** Nouns and adjectives with the piel shape קִיטֵּל (the rule is about verbs). */
const NOT_PIEL = new Set(['כיסא', 'כיכר', 'אילם', 'עיוור', 'גיבן', 'פיסח', 'חירש', 'איטר', 'עיקש', 'פיקח', 'תוכי']);

/** Nouns with the pual shape C + וּ + dagesh (the rule is about verbs). */
const NOT_PUAL = new Set(['תוכי', 'סוכר', 'כולם', 'כולנו']);

/** Strip 1–3 leading prefix letters so a listed word is found behind ו/ה/ב/כ/ל/מ/ש. */
function behindPrefix(text: string, key: string): string | null {
  if (text === key) return '';
  for (let k = 1; k <= 3; k++) {
    const p = text.slice(0, k);
    if ([...p].every((c) => PREFIX_LETTERS.includes(c)) && text.slice(k) === key) return p;
  }
  return null;
}

const PAST_SUFFIXES = ['תי', 'נו', 'ת', 'תם', 'תן'];
const PIEL_PAST_SUFFIXES = ['', 'ה', 'ו', 'תי', 'ת', 'נו', 'תם', 'תן'];
const PARTICIPLE_SUFFIXES = ['', 'ת', 'ים', 'ות', 'ה'];

// ───────────────────────── the 21 rules ─────────────────────────

/** merge-he: write the article after ב/כ/ל instead of merging it (לים → להים, בגן → בהגן). */
const mergeHe: TokRule = (t) => {
  const c = prefixChain(t);
  if (!c || !c.merged) return null;
  return insertAt(t, c.stem, 'ה');
};

/** split-prefix: a space after a prefix (ובבית → ו בבית); כְּשֶׁ stays one unit (כש השלג). Not the article ה. */
/** Words that are one unit for a child although they began as prefix + word (שלי, ליד, מעל). */
const NOT_SPLIT = new Set([
  'שלי', 'שלך', 'שלו', 'שלה', 'שלנו', 'שלכם', 'שלכן', 'שלהם', 'שלהן', 'מעל', 'מתחת', 'ליד', 'לפני', 'לפי', 'כמו',
  'בלי', 'ביחד', 'בתוך', 'לתוך', 'מתוך', 'למעלה', 'למטה', 'לאט', 'בעצם', 'בגלל', 'כמה', 'למה', 'בשביל', 'לכן',
]);
const splitPrefix: TokRule = (t) => {
  const c = prefixChain(t);
  if (!c || !t.L || NOT_SPLIT.has(t.text)) return null;
  const L = t.L;
  if (c.article && c.stem === 1) return null;
  let cut = 1;
  if (L[0]?.ch === 'כ' && L[1]?.ch === 'ש' && c.stem >= 2) cut = 2;
  if (L[0]?.ch === 'ה') return null;
  return `${t.text.slice(0, cut)} ${t.text.slice(cut)}`;
};

/** smichut-he: the article on the first noun of a compound (בית הספר → הבית ספר). */
const smichutHe: TokRule = (t) => {
  const next = t.all[t.index + 1];
  if (!next) return null;
  for (const [a, b] of SMICHUT) {
    if (t.text === a && next.text === b) return { span: 2, text: `ה${a} ${b.slice(1)}` };
  }
  return null;
};

/** final-mid: keep the final letter before a suffix (עצים → עץים, ארצנו → ארץנו). */
const FINAL_SUFFIXES = ['ים', 'ות', 'יים', 'ה', 'נו', 'י', 'יו', 'ך', 'כם', 'הם'];
/** Words that only look like a final-letter word plus a suffix (שמיים is not שם + יים; סופה is not סוף + ה). */
const NOT_FINAL_MID = new Set([
  'שמיים', 'סופה', 'סופות', 'חומה', 'חומות', 'נשימה', 'נשימות', 'משימה', 'משימות', 'שנים', 'ימים', 'מצלמה', 'מצלמות',
  'ממלכה', 'ממלכות', 'מדרכה', 'מדרכות', 'שמונה', 'שמה', 'שמות',
]);
const finalMid: TokRule = (t) => {
  const cs = chars(t);
  for (let i = 1; i < cs.length - 1; i++) {
    const c = cs[i] as string;
    const fin = FINALS[c];
    if (!fin) continue;
    const suffix = cs.slice(i + 1).join('');
    if (!FINAL_SUFFIXES.includes(suffix)) continue;
    const base = cs.slice(0, i).join('') + fin;
    const chain = prefixChain(t);
    const known = stems().has(base) || (!!chain && chain.stem < i && stems().has(base.slice(chain.stem)));
    if (!known || NOT_FINAL_MID.has(chain ? t.text.slice(chain.stem) : t.text) || NOT_FINAL_MID.has(t.text)) continue;
    return [...cs.slice(0, i), fin, ...cs.slice(i + 1)].join('');
  }
  return null;
};

/** final-missing: a regular letter at the end of the first word of a compound (גן חיות → גנ חיות). */
const finalMissing: TokRule = (t) => {
  const next = t.all[t.index + 1];
  if (!next) return null;
  for (const [a, b] of FINAL_COMPOUNDS) {
    if (next.text !== b) continue;
    const p = behindPrefix(t.text, a);
    if (p === null) continue;
    const last = a[a.length - 1] as string;
    const reg = toRegularForm(last);
    if (reg === last) continue;
    return `${p}${a.slice(0, -1)}${reg}`;
  }
  return null;
};

/** hifil-yod: keep the hifil י before ־תי/־נו (הדלקתי → הדליקתי, הגענו → הגיענו). */
const hifilYod: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const s = verbStart(L);
  if (L[s]?.ch !== 'ה' || vowelOf(L[s]) !== HIRIQ) return null;
  // strong: הִ C1ְ C2ַ C3ְ + suffix
  if (vowelOf(L[s + 1]) === SHEVA && vowelOf(L[s + 2]) === PATAH && vowelOf(L[s + 3]) === SHEVA
    && PAST_SUFFIXES.includes(rest(t, s + 4))) {
    return insertAt(t, s + 3, 'י');
  }
  // assimilated nun / hollow: הִ C2ַּ C3ְ + suffix (הִגַּעְנוּ, הִצַּלְנוּ, הִכַּרְתִּי)
  if (has(L[s + 1], DAGESH) && vowelOf(L[s + 1]) === PATAH && vowelOf(L[s + 2]) === SHEVA
    && PAST_SUFFIXES.includes(rest(t, s + 3))) {
    return insertAt(t, s + 2, 'י');
  }
  return null;
};

/** piel-no-yod: drop the י of the piel past (טיפסנו → טפסנו, קיבלתי → קבלתי). */
const pielNoYod: TokRule = (t) => {
  const L = t.L;
  if (!L || NOT_PIEL.has(t.text)) return null;
  const s = verbStart(L);
  const c1 = L[s];
  const y = L[s + 1];
  const c2 = L[s + 2];
  if (!c1 || !y || !c2 || c1.ch === 'י' || vowelOf(c1) !== HIRIQ || y.ch !== 'י' || !bare(y) || !has(c2, DAGESH)) return null;
  if ('וי'.includes(c2.ch)) return null; // טִייַּלְנוּ: the יי is a doubled consonant (yod-double-wrong), not the piel י
  const v2 = vowelOf(c2);
  const r = rest(t, s + 3);
  let ok = false;
  if (v2 === TSERE || v2 === PATAH || v2 === SHEVA) {
    const c3 = r[0];
    ok = !!c3 && !'וי'.includes(c3) && PIEL_PAST_SUFFIXES.includes(r.slice(1));
    // 3rd person singular masculine needs C3 with no vowel letters after it (קִיבֵּל, דִּיבֵּר)
  } else if (v2 === HIRIQ) {
    ok = ['יתי', 'ינו', 'יתם'].includes(r); // lamed-he: גִּילִּינוּ
  }
  return ok ? dropAt(t, s + 1) : null;
};

/** piel-extra-yod: add a piel י in the present (מדבר → מדיבר, מטפס → מטיפס). */
const pielExtraYod: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const s = verbStart(L, true);
  const m = L[s];
  const c1 = L[s + 1];
  const c2 = L[s + 2];
  if (!m || !c1 || !c2 || m.ch !== 'מ' || vowelOf(m) !== SHEVA) return null;
  if ('וי'.includes(c1.ch) || vowelOf(c1) !== PATAH || L.length < s + 4) return null;
  if (!(has(c2, DAGESH) || 'חע'.includes(c2.ch)) || 'וי'.includes(c2.ch)) return null;
  return insertAt(t, s + 2, 'י');
};

/** lamed-he-alef: a verb ending in א spelled like one ending in ה, and the other way (קראתי → קריתי, שתינו → שתאנו). */
const NOT_LAMED_VERB = new Set(['צבא', 'פלא', 'חטא', 'צמא', 'כיסא', 'דשא']);
const lamedHeAlef: TokRule = (t) => {
  const L = t.L;
  if (!L || NOT_LAMED_VERB.has(t.text)) return null;
  const s = verbStart(L);
  const n = L.length;
  // ל"א past + suffix: קָרָאתִי, מָצָאנוּ, יָצָאנוּ, נִמְצֵאתִי → א becomes י
  for (const suf of PAST_SUFFIXES) {
    const a = n - suf.length - 1;
    if (a > s && rest(t, a + 1) === suf && L[a]?.ch === 'א' && bare(L[a]) && [QAMATZ, TSERE].includes(vowelOf(L[a - 1]))) {
      return setAt(t, a, 'י');
    }
  }
  // ל"א ending in א: qal past קָרָא, participle קוֹרֵא, nifal נִמְצָא → ה
  const last = L[n - 1];
  if (last?.ch === 'א' && bare(last)) {
    const len = n - s;
    const qalPast = len === 3 && vowelOf(L[s]) === QAMATZ && vowelOf(L[s + 1]) === QAMATZ;
    const participle = len === 4 && vowelVav(L[s + 1]) && L[s + 1]?.m !== DAGESH && vowelOf(L[s + 2]) === TSERE;
    const nifal = len === 4 && L[s]?.ch === 'נ' && vowelOf(L[s]) === HIRIQ && vowelOf(L[s + 1]) === SHEVA && vowelOf(L[s + 2]) === QAMATZ;
    if (qalPast || participle || nifal) return setAt(t, n - 1, 'ה');
  }
  // ל"א 3fs: קָרְאָה, נִמְצְאָה → ־תה
  if (n - s >= 4 && last?.ch === 'ה' && bare(last) && L[n - 2]?.ch === 'א' && vowelOf(L[n - 2]) === QAMATZ
    && vowelOf(L[n - 3]) === SHEVA && (vowelOf(L[s]) === QAMATZ || (L[s]?.ch === 'נ' && vowelOf(L[s]) === HIRIQ))) {
    return finalize([...chars(t).slice(0, n - 2), 'ת', 'ה']);
  }
  // ל"ה past + suffix: שָׁתִינוּ, קָנִיתִי → י becomes א
  for (const suf of ['תי', 'נו']) {
    const y = n - suf.length - 1;
    const c2 = L[y - 1];
    if (y - 1 > s && rest(t, y + 1) === suf && L[y]?.ch === 'י' && bare(L[y]) && vowelOf(c2) === HIRIQ
      && c2 && !'אי'.includes(c2.ch) && vowelOf(L[s]) === QAMATZ && y - s === 2) {
      return setAt(t, y, 'א');
    }
  }
  // ל"ה 3fs: קָנְתָה → קנאתה
  if (n - s === 4 && vowelOf(L[s]) === QAMATZ && vowelOf(L[s + 1]) === SHEVA && L[s + 1]?.ch !== 'י'
    && L[s + 2]?.ch === 'ת' && !has(L[s + 2], DAGESH) && vowelOf(L[s + 2]) === QAMATZ && last?.ch === 'ה') {
    return insertAt(t, s + 2, 'א');
  }
  return null;
};

/** Where a hitpael form's prefix letter is (הִ / מִ, also after לְ), or -1. */
function hitpaelAt(L: L[]): number {
  let s = verbStart(L);
  if (L[s]?.ch === 'ל' && vowelOf(L[s]) === SHEVA && L[s + 1]?.ch === 'ה') s += 1;
  const p = L[s];
  if (!p || !'המ'.includes(p.ch) || vowelOf(p) !== HIRIQ || vowelOf(L[s + 1]) !== SHEVA) return -1;
  const t = L[s + 2];
  const v = vowelOf(t);
  if (!t || !(v === PATAH || v === QAMATZ || (v === '' && vowelVav(L[s + 3])))) return -1;
  // the second root letter is doubled (dagesh), a guttural, or (מִסְתּוֹבֵב) comes after the holam ו
  const c2 = L[s + 3];
  if (!(has(c2, DAGESH) || isGuttural(c2?.ch) || vowelVav(c2))) return -1;
  return s;
}

/** hitpael-unswap: undo the letter swap (הסתכלתי → התסכלתי, הצטערתי → התצערתי). */
const hitpaelUnswap: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const s = hitpaelAt(L);
  if (s < 0) return null;
  const c1 = L[s + 1]?.ch;
  const x = L[s + 2]?.ch;
  if ((c1 === 'ס' || c1 === 'ש') && x === 'ת') return finalize([...chars(t).slice(0, s + 1), 'ת', c1, ...chars(t).slice(s + 3)]);
  if ((c1 === 'צ' && x === 'ט') || (c1 === 'ז' && x === 'ד')) return finalize([...chars(t).slice(0, s + 1), 'ת', c1, ...chars(t).slice(s + 3)]);
  return null;
};

/** hitpael-unassimilate: ת where it became ט or ד (הצטרפו → הצתרפו, הזדרזנו → הזתרזנו). */
const hitpaelUnassimilate: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const s = hitpaelAt(L);
  if (s < 0) return null;
  const c1 = L[s + 1]?.ch;
  const x = L[s + 2]?.ch;
  if ((c1 === 'צ' && x === 'ט') || (c1 === 'ז' && x === 'ד')) return setAt(t, s + 2, 'ת');
  return null;
};

/** nifal-haser: drop the י of the nifal infinitive or future (להיכנס → להכנס, ניפגש → נפגש). */
const nifalHaser: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const s = verbStart(L);
  // infinitive לְהִיכָּנֵס
  if (L[s]?.ch === 'ל' && vowelOf(L[s]) === SHEVA && L[s + 1]?.ch === 'ה' && vowelOf(L[s + 1]) === HIRIQ
    && L[s + 2]?.ch === 'י' && bare(L[s + 2]) && has(L[s + 3], DAGESH) && vowelOf(L[s + 3]) === QAMATZ) {
    return dropAt(t, s + 2);
  }
  // future אִיכָּנֵס / נִיפָּגֵשׁ / תִּיכָּנְסוּ: C1 then exactly C2 C3 (+ ו)
  const p = L[s];
  if (p && 'אנת'.includes(p.ch) && vowelOf(p) === HIRIQ && L[s + 1]?.ch === 'י' && bare(L[s + 1])
    && has(L[s + 2], DAGESH) && vowelOf(L[s + 2]) === QAMATZ) {
    const r = rest(t, s + 3);
    if (r.length === 2 || (r.length === 3 && r.endsWith('ו'))) return dropAt(t, s + 1);
  }
  return null;
};

/** pual-haser: drop the ו of the pual (תוקנו → תקנו, צולמה → צלמה). */
const pualHaser: TokRule = (t) => {
  const L = t.L;
  if (!L || NOT_PUAL.has(t.text)) return null;
  let s = verbStart(L);
  if (L[s]?.ch === 'מ' && vowelOf(L[s]) === SHEVA) s += 1; // participle מְתוּקָּן
  const c1 = L[s];
  const u = L[s + 1];
  const c2 = L[s + 2];
  if (!c1 || !u || !c2 || 'וי'.includes(c1.ch) || u.ch !== 'ו' || u.m !== DAGESH || !has(c2, DAGESH)) return null;
  const v2 = vowelOf(c2);
  if (!(v2 === PATAH || v2 === SHEVA || (v2 === QAMATZ && L[s - 1]?.ch === 'מ'))) return null;
  const r = rest(t, s + 3);
  const c3 = r[0];
  const suffixes = L[s - 1]?.ch === 'מ' ? PARTICIPLE_SUFFIXES : PIEL_PAST_SUFFIXES;
  if (!c3 || 'וי'.includes(c3) || !suffixes.includes(r.slice(1))) return null;
  return dropAt(t, s + 1);
};

/** plural-gender: the "expected" ending for the noun's gender (שולחנות → שולחנים, נמלים → נמלות). */
const pluralGender: TokRule = (t) => {
  for (const [from, to] of Object.entries(PLURAL_GENDER)) {
    const p = behindPrefix(t.text, from);
    if (p !== null) return p + to;
  }
  return null;
};

/** plural-stem: keep the singular stem (בתים → ביתים, עפרונות → עיפרונות). */
const pluralStem: TokRule = (t) => {
  for (const e of PLURAL_STEM) {
    const p = behindPrefix(t.text, e.from);
    if (p === null) continue;
    if (e.speak && (!t.L || pointedKey(t.L.slice(p.length)) !== pointedKey(parsePointed(e.speak)))) continue;
    return p + e.to;
  }
  return null;
};

/** vav-single: a single ו for a doubled consonant ו (תקווה → תקוה, קווים → קוים). */
const vavSingle: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  for (let i = 1; i < L.length - 1; i++) {
    if (L[i]?.ch === 'ו' && L[i + 1]?.ch === 'ו' && !vowelVav(L[i]) && !vowelVav(L[i + 1])) return dropAt(t, i + 1);
  }
  return null;
};

/** yod-double-wrong: double a י next to a vowel ו (טיול → טייול), or write one י for a doubled one (בניין → בנין). */
const yodDoubleWrong: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  for (let i = 1; i < L.length - 1; i++) {
    const y = L[i] as L;
    const n = L[i + 1] as L;
    if (y.ch !== 'י' || L[i - 1]?.ch === 'י') continue;
    // consonant י (dagesh, or after a silent sheva) right before a vowel ו: the child doubles it
    // (not the first letter of a word behind a prefix: בְּיוֹם, הַיּוֹם)
    const afterPrefix = i === 1 && (plainPrefixAt(L, 0) || articleAt(L, 0) || mergedArticleAt(L, 0));
    if (n.ch !== 'י' && vowelVav(n) && !afterPrefix && prefixChain(t)?.stem !== i
      && (has(y, DAGESH) || (bare(y) && vowelOf(L[i - 1]) === SHEVA))) return insertAt(t, i, 'י');
    // a doubled consonant יי: the child writes one
    if (n.ch === 'י' && L[i + 2] && !(vowelOf(y) === HIRIQ && bare(n)) && !(bare(y) && bare(n))) return dropAt(t, i + 1);
  }
  return null;
};

/** holam-extra-vav: add ו to a holam written without it (זאת → זואת, ראש → רואש). */
const holamExtraVav: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  for (let i = 0; i < L.length - 1; i++) {
    const l = L[i] as L;
    if (l.ch !== 'ו' && has(l, HOLAM) && L[i + 1]?.ch !== 'ו') return insertAt(t, i + 1, 'ו');
  }
  return null;
};

/** hiriq-extra-yod: add י to a hiriq in a closed syllable or a short function word (מכתב → מיכתב, עם → עים). */
const hiriqExtraYod: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  const c = prefixChain(t);
  const from = c ? c.stem : 0;
  for (let i = from; i < L.length - 1; i++) {
    const l = L[i] as L;
    const n = L[i + 1] as L;
    if (l.ch === 'י' || l.ch === 'ו' || vowelOf(l) !== HIRIQ || n.ch === 'י' || n.ch === 'ו') continue;
    const closed = vowelOf(n) === SHEVA && i + 1 < L.length - 1;
    const shortWord = L.length === 2 && i === 0 && vowelOf(n) === '';
    if (closed || shortWord) return insertAt(t, i + 1, 'י');
  }
  return null;
};

/** kubuts-no-vav: drop the ו written for a qubuts or a qamatz qatan (קופסה → קפסה, אוזניים → אזניים). */
const kubutsNoVav: TokRule = (t) => {
  const L = t.L;
  if (!L) return null;
  for (const w of QAMATZ_QATAN) {
    const p = behindPrefix(t.text, w);
    if (p !== null) {
      const i = p.length + w.indexOf('ו');
      return dropAt(t, i);
    }
  }
  for (let i = 1; i < L.length - 1; i++) {
    const u = L[i] as L;
    const n = L[i + 1] as L;
    if (u.ch !== 'ו' || u.m !== DAGESH || 'וי'.includes(n.ch)) continue;
    if (vowelOf(n).startsWith(SHEVA) || has(n, DAGESH)) {
      if (i + 1 === L.length - 1 && !has(n, DAGESH)) continue;
      return dropAt(t, i);
    }
  }
  return null;
};

/** poss-yod: drop the silent י of a plural / dual suffix (ידיים → ידים, עינייך → עיניך). */
/** Words ending in a silent יו that is not a suffix. */
const NOT_POSS = ['סתיו', 'עכשיו'];
const possYod: TokRule = (t) => {
  const L = t.L;
  if (!L || NOT_POSS.some((w) => behindPrefix(t.text, w) !== null)) return null;
  const n = L.length;
  // ־ַיִים / ־ַיִךְ : X + יִ + י + ם/ך
  if (n >= 4 && L[n - 3]?.ch === 'י' && vowelOf(L[n - 3]) === HIRIQ && L[n - 2]?.ch === 'י' && bare(L[n - 2])
    && 'םך'.includes(L[n - 1]?.ch ?? '') && vowelOf(L[n - 4]) === PATAH) {
    return dropAt(t, n - 2);
  }
  // ־ָיו : X + ָ + י + ו
  if (n >= 4 && L[n - 2]?.ch === 'י' && bare(L[n - 2]) && L[n - 1]?.ch === 'ו' && bare(L[n - 1]) && vowelOf(L[n - 3]) === QAMATZ) {
    return dropAt(t, n - 2);
  }
  return null;
};

export const MISCONCEPTIONS: Record<SpellMisconception, MisconceptionRule> = {
  'merge-he': rule(mergeHe, { realWordInStemOk: true }),
  'split-prefix': rule(splitPrefix),
  'smichut-he': rule(smichutHe),
  'final-mid': rule(finalMid),
  'final-missing': rule(finalMissing),
  'hifil-yod': rule(hifilYod),
  'piel-no-yod': rule(pielNoYod),
  'piel-extra-yod': rule(pielExtraYod),
  'lamed-he-alef': rule(lamedHeAlef),
  'hitpael-unswap': rule(hitpaelUnswap),
  'hitpael-unassimilate': rule(hitpaelUnassimilate),
  'nifal-haser': rule(nifalHaser),
  'pual-haser': rule(pualHaser),
  'plural-gender': rule(pluralGender),
  'plural-stem': rule(pluralStem),
  'vav-single': rule(vavSingle),
  'yod-double-wrong': rule(yodDoubleWrong),
  'holam-extra-vav': rule(holamExtraVav),
  'hiriq-extra-yod': rule(hiriqExtraYod),
  'kubuts-no-vav': rule(kubutsNoVav),
  'poss-yod': rule(possYod),
};

/** Every valid distractor for the item, one per rule, in rule order. Empty when no rule applies. */
export function misconceptionDistractors(item: ContentItem): SpellDistractor[] {
  const out: SpellDistractor[] = [];
  const seen = new Set<string>();
  for (const id of MISCONCEPTION_ORDER) {
    const text = MISCONCEPTIONS[id](item.text, item);
    if (text === null) continue;
    const key = normalizeSentence(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text, rule: id });
  }
  return out;
}

/**
 * The rule to name after a miss on `item` (spelling-advanced-pedagogy §1.4): the rule of the written answer when it is
 * one of the item's named distractors, else the item's first named rule (its main trap). Null for a word with no
 * named rule: the feedback then shows no rule line.
 */
export function spellRuleFor(item: ContentItem, wrote: string): SpellMisconception | null {
  const all = misconceptionDistractors(item);
  if (all.length === 0) return null;
  const w = normalizeSentence(wrote);
  return all.find((d) => normalizeSentence(d.text) === w)?.rule ?? all[0]!.rule;
}
