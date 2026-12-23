#!/usr/bin/env node
// Generates design/content-review/content-review.md: the whole built-in bank as
// tables per biome (text | variants | grade | tags | hint), the words kept out of the event games, and the citadel's
// content (root families, homophone sets, scrolls, prefix splits, with the nikud fed to TTS), for the parent to review.
// Usage: node scripts/gen-content-review.mjs [output file]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const load = async (p) => (await runnerImport(resolve(root, p), { root, configFile: false, logLevel: 'error' })).module;

const { WORDS } = await load('src/content/bank-words.ts');
const { SENTENCES } = await load('src/content/bank-sentences.ts');
const { BIOMES } = await load('src/content/biomes.ts');
const { RECIPES } = await load('src/content/recipes.ts');

const BIOME_HE = { meadow: 'אחו', forest: 'יער', desert: 'מדבר', mountains: 'הרים', caves: 'מערות', fire: 'ממלכת האש' };
const GRADE_HE = { 2: 'ב׳', 3: 'ג׳', 4: 'ד׳', 5: 'ד׳ ומעלה', 6: 'ה׳–ו׳' };
const TAG_HE = {
  'tet-tav': 'ט/ת', 'kaf-kuf': 'כ/ק', 'samech-sin': 'ס/שׂ', 'alef-ayin': 'א/ע', 'het-chaf': 'ח/כ', 'vav-bet': 'ו/ב',
  'final-letters': 'אותיות סופיות', 'male-haser': 'כתיב מלא', 'he-alef-end': 'ה/א בסוף', 'double-vav-yod': 'וו/יי',
  prefix: 'אותיות שימוש', 'plural-suffix': 'ים/ות', basic: 'כללי',
  root: 'שורש', binyan: 'תבנית פועל', 'prefix-merge': 'ה׳ נבלעת', smichut: 'סמיכות', possessive: 'כינויי שייכות',
  homophone: 'מילים נשמעות אותו דבר', 'final-inflect': 'סופית שנפתחת', 'mater-edge': 'ו׳/י׳ במקרי קצה',
};

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');
const tags = (t) => t.map((x) => TAG_HE[x] ?? x).join(', ');
const recipeWord = new Map(RECIPES.map((r) => [r.wordId, r.id]));

const out = [
  '# בדיקת מאגר המילים והמשפטים',
  '',
  'קובץ זה נוצר אוטומטית (`node scripts/gen-content-review.mjs`). אין לערוך אותו ידנית.',
  'הכתיב הוא כתיב מלא. "גרסאות" הן כתיבים נוספים שהמשחק מקבל. ⚒ מסמן מילה של מתכון.',
  '',
  `סך הכול: ${WORDS.length} מילים, ${SENTENCES.length} משפטים.`,
  '',
];

for (const b of [...BIOMES].sort((a, z) => a.order - z.order)) {
  const ws = WORDS.filter((w) => w.biome === b.id);
  const ss = SENTENCES.filter((s) => s.biome === b.id);
  out.push(`## ${BIOME_HE[b.id] ?? b.id} (${ws.length} מילים, ${ss.length} משפטים)`, '');
  if (ws.length) {
    out.push('| מילה | גרסאות | כיתה | מלכודות כתיב | רמז |', '|---|---|---|---|---|');
    for (const w of ws) {
      const mark = recipeWord.has(w.id) ? ' ⚒' : '';
      out.push(`| ${cell(w.text)}${mark} | ${cell((w.variants ?? []).join(', '))} | ${GRADE_HE[w.grade]} | ${cell(tags(w.tags))} | ${cell(w.hint)} |`);
    }
    out.push('');
  }
  if (ss.length) {
    out.push('| משפט | כיתה | מלכודות כתיב | מילים במוקד |', '|---|---|---|---|');
    for (const s of ss) {
      out.push(`| ${cell(s.text)} | ${GRADE_HE[s.grade]} | ${cell(tags(s.tags))} | ${cell(s.focus.join(', '))} |`);
    }
    out.push('');
  }
}

// Texts that appear in more than one biome (each repeat costs a slot in the later biome).
const firstBy = new Map();
const repeats = [];
for (const i of [...WORDS, ...SENTENCES]) {
  const prev = firstBy.get(i.text);
  if (prev) repeats.push([i.text, prev, i]);
  else firstBy.set(i.text, i);
}
if (repeats.length) {
  out.push(`## חזרות בין עולמות (${repeats.length})`, '', '| טקסט | מופיע לראשונה | חוזר ב |', '|---|---|---|');
  for (const [t, a, b] of repeats) out.push(`| ${cell(t)} | ${BIOME_HE[a.biome]} (${a.id}) | ${BIOME_HE[b.biome]} (${b.id}) |`);
  out.push('');
}

// Words kept out of the event word games (crossword, secret word, letter chest).
const { NO_PUZZLE_REASONS } = await load('src/content/puzzle-exclusions.ts');
const byId = new Map(WORDS.map((w) => [w.id, w]));
const excluded = Object.entries(NO_PUZZLE_REASONS);
out.push(
  `## מילים שלא נכנסות למשחקי האירועים (${excluded.length})`, '',
  'מפת אוצר, המנעול הסודי והסוחר הנודד משתמשים רק במילים בודדות שכבר נענו נכון לפחות פעם אחת. המילים האלה לא ייכנסו אליהם.',
  '', '| מילה | עולם | סיבה |', '|---|---|---|',
);
for (const [id, why] of excluded) {
  const w = byId.get(id);
  out.push(`| ${cell(w?.text ?? id)} | ${BIOME_HE[w?.biome] ?? ''} | ${cell(why)} |`);
}
out.push('');

// ───────── The citadel (מצודת האתגרים): grade 6 content, track 'citadel', never in the word-island pools ─────────
const { citadelContent } = await load('src/content/citadel/index.ts');
const { MARKED } = await load('src/content/citadel/prefix-split.ts');
const citadel = citadelContent();
const anyById = new Map([...WORDS, ...SENTENCES, ...citadel.items].map((i) => [i.id, i]));
const TIER_HE = { stone: 'אבן', iron: 'ברזל', diamond: 'יהלום' };
const where = (id) => (String(id ?? '').startsWith('w-adv-') || String(id ?? '').startsWith('s-adv-') ? 'מצודה (תרגול)' : `מאגר (${id})`);
const rootDash = (r) => [...r].join('־');

out.push(
  '# המצודה: תוכן מתקדם (כיתות ה׳–ו׳)', '',
  `המילים והמשפטים כאן לא נכנסים לסבבי הכרייה, לבוסים או לאירועים. הם מופיעים רק בתחנות המצודה. ${citadel.items.length} פריטים חדשים,`,
  `${citadel.families.length} משפחות שורש, ${citadel.homophones.length} קבוצות של מילים שנשמעות אותו דבר, ${citadel.scrolls.length} מגילות, ${citadel.prefixSplits.length} משפטים עם חלוקה לאותיות שימוש.`,
  'הניקוד הוא מה שמוקרא בקול (הוא לא מוצג לילדים). חשוב לבדוק אותו.', '',
  `## משפחות שורש (${citadel.families.length})`, '',
  'כל מילה במשפחה מכילה את אותיות השורש לפי הסדר. "מתחזה" היא מילה שנראית דומה אבל לא שייכת לשורש (בדרגת היהלום דוחים אותה).', '',
  '| שורש | מילה | ניקוד | רמז | מקור |', '|---|---|---|---|---|',
);
const famById = new Map(citadel.families.map((f) => [f.id, f]));
for (const f of citadel.families) {
  const pair = f.soundPair ? ` (זוג צליל: ${rootDash(famById.get(f.soundPair)?.root ?? '')})` : '';
  f.members.forEach((m, n) => {
    out.push(`| ${n === 0 ? rootDash(f.root) + pair : ''} | ${cell(m.text)} | ${cell(m.speak)} | ${cell(m.clue)} | ${cell(where(m.itemId))} |`);
  });
  out.push(`| | ✗ ${cell(f.intruder.text)} | ${cell(f.intruder.speak)} | ${cell(f.intruder.clue)} | מתחזה |`);
}
out.push('');

out.push(
  `## מילים שנשמעות אותו דבר (${citadel.homophones.length} קבוצות)`, '',
  'בכל משפט יש מקום אחד לבחירה (מסומן ב־[ ]). רק התשובה מתאימה למשפט. כל האפשרויות הן מילים אמיתיות.', '',
  '| קבוצה | שלב | משפט | ניקוד | אפשרויות | מקור |', '|---|---|---|---|---|---|',
);
for (const h of citadel.homophones) {
  h.sentenceIds.forEach((id, n) => {
    const s = anyById.get(id);
    if (!s) { out.push(`| ${n === 0 ? cell(h.words.join(' / ')) : ''} | ${h.step} | ⚠ חסר: ${id} | | | |`); return; }
    const shown = s.text.split(' ').map((w, i) => (i === s.choice?.index ? `[${w}]` : w)).join(' ');
    out.push(`| ${n === 0 ? cell(h.words.join(' / ')) : ''} | ${n === 0 ? h.step : ''} | ${cell(shown)} | ${cell(s.speak)} | ${cell((s.choice?.options ?? []).join(' / '))} | ${cell(where(id))} |`);
  });
}
out.push('');

out.push(`## מגילות הסיפור (${citadel.scrolls.length})`, '');
for (const sc of citadel.scrolls) {
  const ss = sc.sentenceIds.map((id) => anyById.get(id));
  const n = ss.reduce((a, s) => a + (s ? s.text.split(' ').length : 0), 0);
  out.push(`### ${sc.id}: דרגת ${TIER_HE[sc.tier] ?? sc.tier} (${n} מילים, תמונה: ${sc.picture})`, '', '| משפט | ניקוד | מילים במוקד | מלכודות |', '|---|---|---|---|');
  for (const s of ss) {
    if (!s) { out.push('| ⚠ משפט חסר | | | |'); continue; }
    out.push(`| ${cell(s.text)} | ${cell(s.speak)} | ${cell(s.focus.join(', '))} | ${cell(tags(s.tags))} |`);
  }
  out.push('');
}

const cut = (m) => m.split(' ').map((w) => w.replace('|', '·')).join(' ');
out.push(
  `## חלוקה לאותיות שימוש (${citadel.prefixSplits.length} משפטים)`, '',
  'לגשר המשפטים: הנקודה (·) מפרידה בין אותיות השימוש לבין המילה. ה׳ שנבלעה אחרי ב/כ/ל לא נכתבת (ל·ים). ה׳ שהיא חלק מהמילה לא מופרדת (הגיעו, הרים).', '',
  '| משפט | חלוקה |', '|---|---|',
);
for (const p of citadel.prefixSplits) {
  out.push(`| ${cell(anyById.get(p.sentenceId)?.text ?? p.sentenceId)} | ${cell(cut(MARKED[p.sentenceId] ?? ''))} |`);
}
out.push('');

const file = process.argv[2] ? resolve(process.argv[2]) : resolve(root, 'design/content-review/content-review.md');
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, out.join('\n'), 'utf8');
console.log(`wrote ${file} (${WORDS.length} words, ${SENTENCES.length} sentences)`);
