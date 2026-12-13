/**
 * Vocalized Hebrew (as printed in young children's books, usually כתיב חסר מנוקד)
 * → כתיב מלא, following the Academy's rules for unvocalized spelling (כללי הכתיב המלא).
 *
 * Conservative by design: where a rule depends on things the vowel points can't tell us
 * (root, stress, a prefix vs. a root letter), the letters are left as printed and the word is
 * flagged `review`. Every such decision also records the other reading as an alternative, so a
 * trusted word list (the built-in bank, or TRUSTED below) can pick the right one.
 *
 * Pure and DOM-free. One word in, no spaces.
 */

const SHEVA = '\u05B0';
const HATAF_SEGOL = '\u05B1';
const HATAF_PATAH = '\u05B2';
const HATAF_QAMATS = '\u05B3';
const HIRIQ = '\u05B4';
const TSERE = '\u05B5';
const SEGOL = '\u05B6';
const PATAH = '\u05B7';
const QAMATS = '\u05B8';
const HOLAM = '\u05B9';
const HOLAM_HASER_FOR_VAV = '\u05BA';
const QUBUTS = '\u05BB';
const DAGESH = '\u05BC'; // also shuruk and mappiq
const QAMATS_QATAN = '\u05C7';
const GERESH = '\u05F3';

const VOWELS = new Set([SHEVA, HATAF_SEGOL, HATAF_PATAH, HATAF_QAMATS, HIRIQ, TSERE, SEGOL, PATAH, QAMATS, HOLAM, HOLAM_HASER_FOR_VAV, QUBUTS, QAMATS_QATAN]);
const HATAFS = new Set([HATAF_SEGOL, HATAF_PATAH, HATAF_QAMATS]);
const LETTER_RE = /[\u05D0-\u05EA]/;
/** Marks that carry no spelling information here: cantillation, meteg, rafe, shin/sin dots, varika. */
const IGNORED_RE = /[\u0591-\u05AF\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\uFB1E]/;

/**
 * Prefix letters that may stand before a listed word (ה, ו, ב, ל, כ and common pairs).
 * A bare ש or מ is left out on purpose: שמיים minus ש is "מיים", which would wrongly hit מים.
 */
const PREFIXES = ['', 'ה', 'ו', 'ב', 'ל', 'כ', 'וה', 'וב', 'ול', 'וכ', 'מה', 'שה', 'ומה', 'ושה', 'כשה'];

/**
 * Full spellings we are sure of, used only to settle a decision the points leave open
 * (never to change a word the rules already decide). Matched with the prefixes above.
 */
const TRUSTED = new Set([
  // holam before a silent alef: no vav
  'לא', 'ראש', 'ראשי', 'זאת', 'צאן', 'שמאל', 'שמאלה', 'מאזניים',
  // holam before a silent alef: with vav (בֹּא)
  'בוא',
  // hiriq before a silent alef: no yod
  'ראשון', 'ראשונה', 'ראשונים', 'ראשונות', 'ראשית',
  // מִ + dagesh that is part of the word, not the prefix "from"
  'מיטה', 'מיטות', 'מילה', 'מילים', 'מילון', 'מילונים',
  // qamats qatan printed as a plain qamats
  'תוכנית', 'תוכניות', 'חוכמה', 'אוזניים', 'צוהריים', 'חודשים', 'אונייה',
]);

/** Whole-word exceptions to the rules (Academy lists them by name). Matched with the prefixes. */
const EXCEPTIONS = new Map([
  ['הינה', 'הנה'], // הִנֵּה is written without yod
  ['מיים', 'מים'], // מַיִם keeps one yod, unlike שמיים
  ['ירושליים', 'ירושלים'],
  ['מצריים', 'מצרים'],
  ['אפריים', 'אפרים'],
  // Consonantal vav is not doubled in the name דָּוִד (the Academy lists it as an exception).
  ['דווד', 'דוד'],
]);

/**
 * Doubled-vav results that are also spelled with one vav as a name (חַוָּה the farm → חווה,
 * the name → חוה; לֵוִי → לוי). The points can't tell which is meant: flag for review.
 */
const SINGLE_VAV_NAMES = new Set(['חווה', 'לווי']);

/** Names traditionally written defectively; a holam in them gets no vav. */
const DEFECTIVE_NAMES = new Set(['משה', 'יעקב', 'שלמה', 'נח', 'אהרן']);

export interface FullSpelling {
  /** The word in כתיב מלא, no nikud. */
  text: string;
  /** True when a rule was uncertain and the parent should double-check the spelling. */
  review: boolean;
  /** Other accepted spellings (e.g. הכל next to הכול). */
  variants?: string[];
}

interface Glyph { ch: string; vowel: string; extraVowels: number; dagesh: boolean; tail: string }
type Role = 'cons' | 'consO' | 'shuruk' | 'holamMale' | 'bare';

/**
 * Converts one vocalized word to כתיב מלא.
 * `known` (e.g. "is this a bank word") is consulted, together with TRUSTED, to pick between
 * readings and to clear `review`.
 */
export function toFullSpelling(word: string, known: (w: string) => boolean = () => false): FullSpelling {
  const glyphs = parseGlyphs(word);
  const plain = glyphs ? glyphs.map((g) => g.ch + g.tail).join('') : stripAll(word);
  if (!glyphs) return { text: plain, review: true };
  if (!glyphs.some((g) => g.vowel)) return { text: plain, review: false }; // only dots/dagesh: treat as unvocalized

  const ctx = new Converter(glyphs);
  const r = ctx.run();

  if (r.holamInserted && inLexicon(plain, DEFECTIVE_NAMES)) return { text: plain, review: false };

  const candidates = [...new Set([r.primary, ...r.alternatives].map(applyExceptions))];
  const primary = candidates[0] as string;
  const isSure = (w: string) => known(w) || inLexicon(w, TRUSTED);
  // The plain letters as printed count only when the rules were unsure (סִפֵּר must not become ספר).
  const pick = candidates.find(isSure) ?? (r.uncertain && known(plain) ? plain : undefined);
  const out: FullSpelling = pick !== undefined
    ? { text: pick, review: false }
    : { text: primary, review: r.uncertain };
  if (r.variants.length && out.text === primary) out.variants = r.variants.map(applyExceptions);
  if (pick === undefined && inLexicon(out.text, SINGLE_VAV_NAMES)) out.review = true;
  return out;
}

function stripAll(s: string): string {
  return Array.from(s.normalize('NFD')).filter((c) => LETTER_RE.test(c) || c === GERESH).join('');
}

/** Splits a word into letters with their points. Null when it holds anything unexpected. */
function parseGlyphs(word: string): Glyph[] | null {
  const out: Glyph[] = [];
  for (const c of word.normalize('NFD')) {
    const last = out[out.length - 1];
    if (LETTER_RE.test(c)) out.push({ ch: c, vowel: '', extraVowels: 0, dagesh: false, tail: '' });
    else if (!last) return null;
    else if (VOWELS.has(c)) { if (last.vowel) last.extraVowels++; else last.vowel = c; }
    else if (c === DAGESH) last.dagesh = true;
    else if (c === GERESH) last.tail += c;
    else if (!IGNORED_RE.test(c)) return null; // gershayim, digits, punctuation: don't guess
  }
  return out.length ? out : null;
}

function inLexicon(w: string, set: Set<string>): boolean {
  return PREFIXES.some((p) => w.startsWith(p) && set.has(w.slice(p.length)));
}

function applyExceptions(w: string): string {
  for (const p of PREFIXES) {
    if (!w.startsWith(p)) continue;
    const hit = EXCEPTIONS.get(w.slice(p.length));
    if (hit) return p + hit;
  }
  return w;
}

class Converter {
  private readonly n: number;
  private readonly roles: Role[];
  /** Output per glyph: letter (+ doubling) + inserted mater. */
  private readonly out: string[] = [];
  /** Alternative outputs per glyph, for the other reading of an uncertain decision. */
  private readonly alt = new Map<number, string>();
  private uncertain = false;
  private holamInserted = false;
  private readonly variants: string[] = [];

  constructor(private readonly g: Glyph[]) {
    this.n = g.length;
    this.roles = g.map((_, i) => this.roleOf(i));
  }

  run() {
    for (let i = 0; i < this.n; i++) this.out.push(this.glyph(i));
    this.checkSparse();
    const primary = this.out.join('');
    const alternatives: string[] = [];
    for (const [i, a] of this.alt) alternatives.push(this.out.map((s, j) => (j === i ? a : s)).join(''));
    if (this.alt.size > 1) alternatives.push(this.out.map((s, j) => this.alt.get(j) ?? s).join(''));
    return { primary, alternatives, uncertain: this.uncertain, holamInserted: this.holamInserted, variants: this.variants };
  }

  // ───── classification ─────

  private roleOf(i: number): Role {
    const g = this.g[i] as Glyph;
    if (g.ch !== 'ו' && g.ch !== 'י') return 'cons';
    const prevHasVowel = i > 0 && (this.g[i - 1] as Glyph).vowel !== '';
    if (g.ch === 'י') return g.vowel || g.dagesh ? 'cons' : 'bare';
    if (g.vowel === HOLAM_HASER_FOR_VAV) return 'consO';
    if (g.vowel === HOLAM && !g.dagesh) return prevHasVowel ? 'consO' : 'holamMale';
    if (!g.vowel && g.dagesh) return prevHasVowel ? 'cons' : 'shuruk'; // וּ, or a doubled וּ (צִוּוּי)
    if (!g.vowel) return 'bare';
    return 'cons';
  }

  private at(i: number): Glyph | undefined { return this.g[i]; }
  private isLast(i: number): boolean { return i === this.n - 1; }
  private isVavMater(i: number): boolean {
    const g = this.at(i);
    return !!g && g.ch === 'ו' && ['shuruk', 'holamMale', 'bare'].includes(this.roles[i] as Role);
  }
  private isYodMater(i: number): boolean { return this.at(i)?.ch === 'י' && this.roles[i] === 'bare'; }
  /** The vowel a consonant is pronounced with: its own point, or a following וּ / וֹ. */
  private effVowel(i: number): string {
    const g = this.at(i);
    if (!g) return '';
    if (g.vowel) return g.vowel === HOLAM_HASER_FOR_VAV ? HOLAM : g.vowel;
    if (this.roles[i + 1] === 'shuruk') return QUBUTS;
    if (this.roles[i + 1] === 'holamMale') return HOLAM;
    return '';
  }
  /** A silent alef: no point of its own and not carrying a following וּ / וֹ. */
  private isSilentAlef(i: number): boolean {
    const g = this.at(i);
    return !!g && g.ch === 'א' && !g.vowel && !this.isVavMater(i + 1);
  }

  private flag(i: number, alternative: string): void {
    this.uncertain = true;
    this.alt.set(i, alternative);
  }

  // ───── per-glyph rules ─────

  private glyph(i: number): string {
    const g = this.g[i] as Glyph;
    if (g.extraVowels > 0) this.uncertain = true;
    const letter = g.ch + g.tail;
    if (g.ch === 'ו') return this.vav(i);
    const base = g.ch === 'י' && this.roles[i] === 'cons' ? this.yod(i) : letter;

    switch (g.vowel) {
      case HIRIQ: return base + this.hiriq(i, base);
      case HOLAM: return base + this.holam(i, base);
      case QUBUTS: return base + this.kubutz(i);
      case QAMATS_QATAN: return base + this.qamatsQatan(i);
      case HATAF_QAMATS: return this.hatafQamats(i, base);
      case QAMATS: {
        // A plain qamats before a shva may really be a qamats qatan (חָכְמָה → חוכמה). Only a
        // trusted list decides that; the default keeps the letters.
        const next = this.at(i + 1);
        if (next && !this.isLast(i + 1) && next.vowel === SHEVA && !this.isVavMater(i + 1)) this.alt.set(i, base + 'ו');
        return base;
      }
      default:
        return base;
    }
  }

  /** Vav: consonantal vav in the middle of a word is doubled (תקווה, הוורד), unless next to a vav mater. */
  private vav(i: number): string {
    const g = this.g[i] as Glyph;
    const role = this.roles[i];
    let s = 'ו';
    if (role === 'consO') {
      // consonantal vav followed by o (עָוֹן, מִצְוֹת): the o is written as a second vav.
      if (g.vowel === HOLAM) this.uncertain = true; // a holam on vav after a vowel is unusual
      return 'וו';
    }
    if (role === 'cons' && i > 0 && !this.isLast(i) && !this.isVavMater(i - 1) && !this.isVavMater(i + 1)) {
      s = 'וו';
      if (g.vowel === SHEVA && !g.dagesh) this.alt.set(i, 'ו'); // שוויון, לוויין double; keep the other reading
    }
    if (role === 'cons' && i > 0 && this.isVavMater(i - 1) && !this.isLast(i)) this.flag(i, 'וו'); // וּוֶרֶד: rare
    if (role === 'cons' && g.vowel === HIRIQ) s += this.hiriq(i, s);
    if (role === 'cons' && g.vowel === QUBUTS) s += this.kubutz(i);
    return s;
  }

  /** Consonantal yod in the middle of a word is doubled (עייף, קיים, קנייה), with the listed exceptions. */
  private yod(i: number): string {
    const g = this.g[i] as Glyph;
    if (i === 0 || this.isLast(i)) return 'י';
    const prev = this.g[i - 1] as Glyph;
    const next = this.g[i + 1] as Glyph;
    // next to a mater (חיים, חיות, תליון) or another yod: single
    if (prev.ch === 'י' || next.ch === 'י' || this.isVavMater(i - 1) || this.isVavMater(i + 1)) return 'י';
    // yod with a silent shva closes a diphthong (לַיְלָה): single
    if (g.vowel === SHEVA && !g.dagesh) return 'י';
    // -ayi- before the last letter: segolates stay single (בית, זית, עין), the dual ending doubles (שמיים)
    if (g.vowel === HIRIQ && this.isLast(i + 1) && !next.vowel) return next.ch === 'ם' ? 'יי' : 'י';
    // after a shva: a prefix (לְיַד, מְיֻחָד) is single; otherwise the rules are not uniform (בניין, אריה)
    if (prev.vowel === SHEVA) {
      if (i > 1) this.flag(i, 'יי');
      return 'י';
    }
    // the article: הַיֶּלֶד → הילד
    if (i === 1 && prev.ch === 'ה' && [PATAH, QAMATS, SEGOL].includes(prev.vowel)) return 'י';
    // another one-letter prefix, or a root letter? (שַׁיָּרָה / שֶׁיֵּשׁ)
    if (i === 1 && 'ובכלמש'.includes(prev.ch)) { this.flag(i, 'יי'); return 'י'; }
    // before a final ה: -ִיָּה doubles (קנייה, עלייה); after other vowels it is not uniform (חיה, חוויה)
    if (this.isLast(i + 1) && next.ch === 'ה' && !next.vowel && !next.dagesh && this.effVowel(i - 1) !== HIRIQ) {
      this.flag(i, 'יי');
      return 'י';
    }
    return 'יי';
  }

  /** Hiriq: a yod is written in an open syllable, also before a dagesh chazak (סיפור, כיסא, מיטה). */
  private hiriq(i: number, base: string): string {
    if (this.isLast(i)) return '';
    const g = this.g[i] as Glyph;
    const next = this.g[i + 1] as Glyph;
    if (next.ch === 'י') return ''; // already written (תינוק) or a consonantal yod follows (קנייה)
    const nv = next.vowel;
    const ne = this.effVowel(i + 1);
    if (this.isLast(i + 1) && (!ne || nv === SHEVA)) return ''; // closed final syllable: דג, עם
    if (this.isSilentAlef(i + 1)) { this.flag(i, base + 'י'); return ''; } // ראשון
    if (nv === SHEVA && !next.dagesh) return ''; // closed syllable: מספר, תקווה
    if (HATAFS.has(nv)) { this.flag(i, base + 'י'); return ''; }
    if (!ne) { this.flag(i, base + 'י'); return ''; } // the next letter has no point: partial nikud
    if (next.dagesh) {
      // מִ + dagesh: usually the prefix "from" (מכאן, משם), sometimes the word itself (מיטה, מילה)
      if (g.ch === 'מ' && this.isWordStart(i)) { this.flag(i, base + 'י'); return ''; }
      // hif'il of roots with a first nun/yod: הִכִּיר, הִגִּיעַ, הִצִּיל → no yod
      if (g.ch === 'ה' && this.isWordStart(i) && nv === HIRIQ) return '';
      // a future prefix before an assimilated nun: יִפֹּל, תִּתֵּן (nif'al ייכנס does take a yod)
      if (i === 0 && 'יתנ'.includes(g.ch) && [HOLAM, TSERE, PATAH, SEGOL].includes(ne)) { this.flag(i, base + 'י'); return ''; }
    }
    return 'י';
  }

  /** Word start, or right after a one-letter prefix (הַ, וְ, בְּ, לְ, כְּ). */
  private isWordStart(i: number): boolean {
    if (i === 0) return true;
    return i === 1 && 'הובלכש'.includes((this.g[0] as Glyph).ch) && (this.g[0] as Glyph).vowel !== '';
  }

  /** Holam haser: written with vav (דוב, חורף), except before a silent alef or a final ה, and in כל. */
  private holam(i: number, base: string): string {
    if (this.isLast(i)) { this.uncertain = true; return ''; }
    const g = this.g[i] as Glyph;
    const next = this.g[i + 1] as Glyph;
    if (next.ch === 'ו') return ''; // the vav is already there (point printed on the letter before it)
    if (g.ch === 'כ' && next.ch === 'ל' && this.isLast(i + 1)) {
      if (i === 0) return ''; // כֹּל → כל
      this.variants.push(this.out.join('') + base + next.ch); // הכול, also הכל
      this.holamInserted = true;
      return 'ו';
    }
    if (this.isLast(i + 1) && next.ch === 'ה' && !next.vowel && !next.dagesh) return ''; // פה, כה, איפה
    if (this.isSilentAlef(i + 1)) {
      if (i === 0 && 'יתנא'.includes(g.ch)) return ''; // יֹאכַל, תֹּאמַר
      this.flag(i, base + 'ו'); // לא, ראש, זאת – but בוא
      return '';
    }
    if (g.ch === 'א' && i > 0 && !this.effVowel(i - 1) && !this.isVavMater(i - 1) && !this.isYodMater(i - 1)) {
      this.flag(i, base + 'ו'); // a holam printed over the alef of ראש-like words: don't trust it
      return '';
    }
    this.holamInserted = true;
    return 'ו';
  }

  /** Kubutz: always written with vav (שולחן, סוכה). */
  private kubutz(i: number): string {
    if (this.isLast(i)) { this.uncertain = true; return ''; }
    return this.at(i + 1)?.ch === 'ו' ? '' : 'ו';
  }

  /** An explicit qamats qatan: written with vav (תוכנית), except כׇּל. */
  private qamatsQatan(i: number): string {
    if (this.isLast(i)) return '';
    const g = this.g[i] as Glyph;
    const next = this.g[i + 1] as Glyph;
    if (g.ch === 'כ' && next.ch === 'ל' && this.isLast(i + 1)) return '';
    return next.ch === 'ו' ? '' : 'ו';
  }

  /**
   * Hataf qamats: written with vav (חודשים, אונייה). After a qamats (צָהֳרַיִם) the vav belongs to
   * that qamats, which is a qamats qatan: one vav, after the earlier letter. Flagged either way.
   */
  private hatafQamats(i: number, base: string): string {
    this.uncertain = true;
    const prev = this.at(i - 1);
    if (prev && prev.vowel === QAMATS) {
      this.out[i - 1] += 'ו';
      this.alt.delete(i - 1);
      return base;
    }
    return this.isLast(i) || this.at(i + 1)?.ch === 'ו' ? base : base + 'ו';
  }

  /** Partial nikud: an inner letter with no point and no reason to have none. */
  private checkSparse(): void {
    for (let i = 0; i < this.n - 1; i++) {
      const g = this.g[i] as Glyph;
      if (this.effVowel(i)) continue;
      if (g.ch === 'ו' && this.roles[i] !== 'cons') continue;
      if (this.isYodMater(i)) continue;
      if ((g.ch === 'א' || g.ch === 'ה') && !g.dagesh) continue;
      this.uncertain = true;
      return;
    }
  }
}
