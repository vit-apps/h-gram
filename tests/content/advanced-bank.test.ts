import { describe, expect, it } from 'vitest';
import { SENTENCES } from '../../src/content/bank-sentences';
import { WORDS } from '../../src/content/bank-words';
import {
  FINAL_INFLECT_BASE, HOMOPHONE_WORDS, SENTENCES_FIRE_STEP_A, WORDS_FIRE_STEP_A,
} from '../../src/content/bank/fire-step-a';
import { hasNikud, matchesItem, stripNikud, toRegularForm, words } from '../../src/core/hebrew';
import type { ContentItem, SpellTag } from '../../src/core/types';

/**
 * Step-A content of spelling-advanced-pedagogy §13 (task HE-A): prefixes and the ה-merge (§5), irregular plurals
 * (§6.1), homophones row A (§7), mater edge pairs (§8) and finals in inflections (§9). Grade 5, fire biome,
 * existing ladders. Checks the §14 rules that apply to step A.
 */

const STEP_A: ContentItem[] = [...WORDS_FIRE_STEP_A, ...SENTENCES_FIRE_STEP_A];
const ALL: ContentItem[] = [...WORDS, ...SENTENCES];
const NEW_TAGS: SpellTag[] = ['prefix-merge', 'smichut', 'homophone', 'final-inflect', 'mater-edge'];
const reg = (s: string): string => Array.from(s).map(toRegularForm).join('');

describe('step-A bank content (pedagogy §13)', () => {
  it('is wired into the bank (every step-A item is a bank item)', () => {
    const ids = new Set(ALL.map((i) => i.id));
    expect(STEP_A.filter((i) => !ids.has(i.id)).map((i) => i.id)).toEqual([]);
  });

  it('has the planned volume: about 100 words and 30 sentences', () => {
    expect(WORDS_FIRE_STEP_A.length).toBeGreaterThanOrEqual(90);
    expect(WORDS_FIRE_STEP_A.length).toBeLessThanOrEqual(120);
    expect(SENTENCES_FIRE_STEP_A.length).toBeGreaterThanOrEqual(25);
    expect(SENTENCES_FIRE_STEP_A.length).toBeLessThanOrEqual(40);
  });

  it('is grade 5, fire, built-in, with ids continuing the fire numbering', () => {
    for (const i of STEP_A) {
      expect(i.grade, i.id).toBe(5);
      expect(i.biome, i.id).toBe('fire');
      expect(i.source, i.id).toBe('builtin');
      expect(i.track, i.id).toBeUndefined();
      expect(i.id, i.id).toMatch(i.kind === 'word' ? /^w-fire-\d+$/ : /^s-fire-\d+$/);
    }
  });

  it('ids are unique across the whole bank', () => {
    const ids = ALL.map((i) => i.id);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('stripNikud(speak) === text, word by word, and every word is pointed', () => {
    const bad: string[] = [];
    for (const i of STEP_A) {
      const sp = (i.speak ?? '').split(' ');
      const tx = i.text.split(' ');
      if (sp.length !== tx.length) bad.push(`${i.id}: word count`);
      sp.forEach((w, k) => {
        if (stripNikud(w) !== tx[k]) bad.push(`${i.id}: ${w} ≠ ${tx[k]}`);
        if (!hasNikud(w)) bad.push(`${i.id}: ${w} has no nikud`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('every step-A item carries at least one tag, and every new tag is present', () => {
    for (const i of STEP_A) expect(i.tags.length, i.id).toBeGreaterThan(0);
    for (const t of NEW_TAGS) {
      expect(STEP_A.filter((i) => i.tags.includes(t)).length, t).toBeGreaterThanOrEqual(8);
    }
  });

  it('most step-A items carry a new tag or the plural/prefix tag they train', () => {
    const trained: SpellTag[] = [...NEW_TAGS, 'plural-suffix', 'prefix', 'final-letters'];
    const bad = STEP_A.filter((i) => !i.tags.some((t) => trained.includes(t))).map((i) => i.id);
    expect(bad).toEqual([]);
  });

  // §1.2 exclusion list.
  const EXCLUDED = ['הכול', 'הכל', 'ייכנס', 'יכנס', 'להירדם', 'להיאבק', 'בריכה', 'שיער', 'צהריים', 'צוהריים'];
  const PREFIX_CLUSTER = /^(?:ו|ה|ב|כ|ל|מ|ש|כש|וכש|וה|וב|ול|ומ|וש|שב|של|שה|מה)/;

  it('no step-A item uses an excluded word (§1.2), with or without a prefix', () => {
    const bad: string[] = [];
    for (const i of STEP_A) {
      for (const w of words(i.text)) {
        for (const x of EXCLUDED) {
          if (w === x || (w.endsWith(x) && PREFIX_CLUSTER.test(w.slice(0, w.length - x.length)))) {
            bad.push(`${i.id}: ${w}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('no item in the whole bank drills an excluded word with a full-spelling trap tag', () => {
    const drill: SpellTag[] = ['male-haser', 'mater-edge'];
    const bad = ALL.filter((i) => i.tags.some((t) => drill.includes(t))
      && words(i.text).some((w) => EXCLUDED.includes(w))).map((i) => i.id);
    expect(bad).toEqual([]);
  });

  it('no prefixed step-A word has a stem that starts with ו (§1.2)', () => {
    const KNOWN = ['והורד', 'לוורד', 'הווילון', 'ווילון', 'וורד', 'וורוד', 'לוורוד', 'והוויכוח'];
    const bad: string[] = [];
    for (const i of STEP_A) for (const w of words(i.text)) if (KNOWN.includes(w)) bad.push(`${i.id}: ${w}`);
    // A prefix-tagged word: after its prefix letters (one to three), the stem never starts with ו.
    for (const i of WORDS_FIRE_STEP_A.filter((x) => x.tags.includes('prefix'))) {
      if (/^[ובכלמשה]{1,3}וו/.test(i.text) || /^וו/.test(i.text)) bad.push(`${i.id}: ${i.text}`);
    }
    expect(bad).toEqual([]);
  });

  it('prefix-merge words (whole bank): a ב/כ/ל after optional ו/ש swallowed the ה (patach, qamats or segol under it)', () => {
    const bad: string[] = [];
    for (const i of WORDS.filter((x) => x.tags.includes('prefix-merge'))) {
      const m = /^(ו|ש|וש)?([בכל])/.exec(i.text);
      if (!m) { bad.push(`${i.id}: ${i.text} does not start with ב/כ/ל`); continue; }
      const sp = i.speak ?? '';
      // Find the prefix letter in speak (skip the optional ו/ש and its marks).
      const lettersSeen: { ch: string; marks: string }[] = [];
      for (const ch of sp) {
        if (/[א-ת]/.test(ch)) lettersSeen.push({ ch, marks: '' });
        else if (lettersSeen.length) lettersSeen[lettersSeen.length - 1]!.marks += ch;
      }
      const p = lettersSeen[(m[1] ?? '').length];
      if (!p || !/[ֶַָ]/.test(p.marks)) bad.push(`${i.id}: ${sp}`);
      if (!i.tags.includes('prefix')) bad.push(`${i.id}: no prefix tag`);
    }
    expect(bad).toEqual([]);
  });

  it('contrast prefix words keep the ה after ו/מ/ש/כש (no ה-merge there)', () => {
    const bad = WORDS_FIRE_STEP_A.filter((i) => i.tags.includes('prefix') && !i.tags.includes('prefix-merge')
      && !/^(?:ו|וכש|ומ|מ|ש|כש)ה/.test(i.text) && i.text !== 'וגם').map((i) => i.id);
    expect(bad).toEqual([]);
  });

  it('final-inflect words: the base ends in a final letter, and its regular form sits inside the word', () => {
    const bad: string[] = [];
    const tagged = WORDS.filter((i) => i.tags.includes('final-inflect'));
    for (const i of tagged) {
      const base = FINAL_INFLECT_BASE[i.text];
      if (!base) { bad.push(`${i.id}: no base`); continue; }
      const last = base[base.length - 1] ?? '';
      if (!/[ךםןףץ]/.test(last)) bad.push(`${i.id}: base ${base} has no final`);
      if (/[ךםןףץ]/.test(i.text.slice(0, -1))) bad.push(`${i.id}: a final letter inside ${i.text}`);
      if (!i.text.startsWith(reg(base).slice(0, 1))) bad.push(`${i.id}: ${i.text} vs ${base}`);
      if (!reg(i.text).includes(toRegularForm(last))) bad.push(`${i.id}: ${toRegularForm(last)} missing`);
    }
    expect(bad).toEqual([]);
    expect(Object.keys(FINAL_INFLECT_BASE).filter((t) => !tagged.some((i) => i.text === t))).toEqual([]);
  });

  it('no word anywhere in the bank has a final letter before its last letter', () => {
    const bad = ALL.flatMap((i) => words(i.text).filter((w) => /[ךםןףץ]/.test(w.slice(0, -1))).map((w) => `${i.id}: ${w}`));
    expect(bad).toEqual([]);
  });

  it('homophone sentences: a choice slot whose options are real words, and only the answer fits', () => {
    const hs = SENTENCES_FIRE_STEP_A.filter((s) => s.tags.includes('homophone'));
    expect(hs.length).toBeGreaterThanOrEqual(10);
    const bad: string[] = [];
    for (const s of hs) {
      const c = s.choice;
      if (!c) { bad.push(`${s.id}: no choice`); continue; }
      const ws = words(s.text);
      const answer = ws[c.index];
      if (!answer || !c.options.includes(answer)) bad.push(`${s.id}: answer not in options`);
      if (c.options.length < 2 || c.options.length > 3) bad.push(`${s.id}: ${c.options.length} options`);
      if (new Set(c.options).size !== c.options.length) bad.push(`${s.id}: duplicate options`);
      if (!s.focus.includes(answer ?? '')) bad.push(`${s.id}: answer is not a focus word`);
      for (const o of c.options) {
        if (!HOMOPHONE_WORDS.includes(o)) bad.push(`${s.id}: ${o} is not a listed real word`);
        if (o === answer) continue;
        const swapped = ws.map((w, k) => (k === c.index ? o : w)).join(' ');
        if (matchesItem(swapped, s)) bad.push(`${s.id}: ${swapped} is accepted`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every homophone pair of row A (§7) has a sentence for each of its two words', () => {
    const pairs = [['עם', 'אם'], ['עט', 'את'], ['לו', 'לא'], ['כל', 'קול'], ['כן', 'קן'], ['אור', 'עור']];
    const answers = SENTENCES_FIRE_STEP_A.filter((s) => s.choice).map((s) => words(s.text)[s.choice!.index]);
    for (const p of pairs) for (const w of p) expect(answers, w).toContain(w);
  });

  it('only homophone sentences carry a choice slot', () => {
    expect(SENTENCES.filter((s) => s.choice && !s.tags.includes('homophone')).map((s) => s.id)).toEqual([]);
  });

  // Nouns (עט, קן, אור, קול) are fine as word items: their hint names the meaning. Function words have no hint
  // that tells them apart by ear, so they are trained only in a sentence.
  it('no function-word homophone appears as a context-free word item', () => {
    const FUNCTION = ['עם', 'אם', 'את', 'לו', 'לא', 'כל', 'כן'];
    const bad = WORDS.filter((w) => FUNCTION.includes(w.text)).map((w) => w.id);
    expect(bad).toEqual([]);
  });

  it('smichut sentences: the ה of the compound sits on the second noun', () => {
    const SMICHUT = ['בית הספר', 'גן החיות', 'יום ההולדת', 'ארון הבגדים', 'חוף הים', 'חדר האוכל', 'שם המשפחה'];
    const bad: string[] = [];
    for (const s of SENTENCES.filter((x) => x.tags.includes('smichut'))) {
      const n = normalizeCompound(s.text);
      if (!SMICHUT.some((c) => n.includes(c))) bad.push(`${s.id}: no listed compound`);
      for (const c of SMICHUT) {
        const [a, b] = c.split(' ') as [string, string];
        const wrong = `ה${a} ${b.slice(1)}`;
        if (n.includes(wrong)) bad.push(`${s.id}: ${wrong}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('mater-edge items contain a ו/י edge spot (יי, וו, יו after a consonant, or a short word without a mater)', () => {
    const NO_MATER = ['מצוין', 'זאת', 'קו', 'עכשיו', 'היה', 'מספר', 'שמלה', 'כולם', 'חוכמה', 'חופשי'];
    const bad = ALL.filter((i) => i.tags.includes('mater-edge')
      && !/יי|וו|יו/.test(i.text) && !words(i.text).some((w) => NO_MATER.includes(w))).map((i) => i.id);
    expect(bad).toEqual([]);
  });

  it('sentences are 3–8 words with verbatim focus words', () => {
    const bad: string[] = [];
    for (const s of SENTENCES_FIRE_STEP_A) {
      const ws = words(s.text);
      if (ws.length < 3 || ws.length > 8) bad.push(`${s.id}: ${ws.length}`);
      for (const f of s.focus) if (!ws.includes(f)) bad.push(`${s.id}: ${f}`);
    }
    expect(bad).toEqual([]);
  });
});

/** Strip prefix letters before a compound's first noun (בבית הספר → בית הספר) for the smichut check. */
function normalizeCompound(text: string): string {
  return words(text).map((w) => w.replace(/^(?:ב|ל|מ|ו|ש|כש)(?=(?:בית|גן|יום|ארון|חוף|חדר|שם)$)/, '')).join(' ');
}

describe('review fixes 2026-12-24 (hebrew-expert): audible ה-merge examples', () => {
  it('no prefix-merge word puts its prefix before a chataf letter (bare ל/ב reads the same there)', () => {
    const bad = WORDS_FIRE_STEP_A.filter((i) => i.tags.includes('prefix-merge') && /^[וש]?[בכל]ַ?[א-ת]ּ?[ֱֲֳ]/.test(i.speak ?? ''))
      .map((i) => `${i.id}: ${i.speak}`);
    expect(bad).toEqual([]);
  });
});
