import { describe, expect, it } from 'vitest';
import {
  buildLetterChest, CHEST, chestOutcome, chestWordStatus, matchChestWord,
} from '../../../src/core/puzzles/letter-chest';
import { letters, toRegularForm } from '../../../src/core/hebrew';
import { createRng } from '../../../src/core/rng';
import { WORDS } from '../../../src/content/bank-words';
import type { WordItem } from '../../../src/core/types';
import { word } from './fixtures';

const POOL: WordItem[] = [
  word('w-shalom', 'שלום', { hint: 'אומרים כשנפגשים' }),
  word('w-shum', 'שום', { hint: 'ירק עם ריח חזק' }),
  word('w-lum', 'לום', { hint: 'רמז' }),
  word('w-other', 'כלב', { hint: 'נובח' }),
];

const VARIANT_POOL: WordItem[] = [
  word('w-seed', 'אימאות', { hint: 'רמז' }),
  word('w-mom', 'אמא', { variants: ['אימא'], hint: 'רמז' }),
  word('w-ot', 'אות', { hint: 'רמז' }),
  word('w-tav', 'תאו', { hint: 'רמז' }),
];

function canBuild(lettersOnTiles: readonly string[], answer: string): boolean {
  const left = [...lettersOnTiles];
  for (const l of letters(answer).map(toRegularForm)) {
    const i = left.indexOf(l);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

describe('letter chest: building', () => {
  it('the seed is the longest target and every target can be built from the tiles', () => {
    const chest = buildLetterChest(POOL, createRng(1));
    expect(chest).not.toBeNull();
    if (!chest) return;
    expect(chest.targets[0]?.answer).toBe('שלום');
    expect(chest.targets.map((t) => t.itemId).sort()).toEqual(['w-lum', 'w-shalom', 'w-shum']);
    expect([...chest.letters].sort()).toEqual(['ו', 'ל', 'מ', 'ש']);
    for (const t of chest.targets) expect(canBuild(chest.letters, t.answer)).toBe(true);
  });

  it('tiles are regular forms only', () => {
    const chest = buildLetterChest(POOL, createRng(2));
    expect(chest?.letters.every((l) => toRegularForm(l) === l)).toBe(true);
  });

  it('null when no seed has at least 2 other words inside it', () => {
    expect(buildLetterChest([POOL[0] as WordItem, POOL[3] as WordItem], createRng(1))).toBeNull();
  });

  it('a wider-pool seed is used only when it holds a known word', () => {
    const wider = [POOL[0] as WordItem, POOL[2] as WordItem];
    const chest = buildLetterChest([POOL[1] as WordItem], createRng(1), wider);
    expect(chest?.targets[0]).toMatchObject({ itemId: 'w-shalom', known: false });
    expect(chest?.targets.find((t) => t.itemId === 'w-shum')?.known).toBe(true);
    expect(buildLetterChest([POOL[3] as WordItem], createRng(1), wider)).toBeNull();
  });

  it('extra targets can come from the wider pool when the known pool is short', () => {
    const chest = buildLetterChest([POOL[0] as WordItem], createRng(1), [POOL[1] as WordItem, POOL[2] as WordItem]);
    expect(chest?.targets.length).toBe(3);
  });

  it(`3–${CHEST.maxTargets} targets with distinct texts, ${CHEST.minLetters}–${CHEST.maxLetters} tiles, on the real banks`, () => {
    const real = WORDS.filter((w) => ['meadow', 'forest'].includes(w.biome) && /^[א-ת]{3,6}$/.test(w.text) && w.hint);
    let built = 0;
    for (let s = 1; s <= 100; s++) {
      const rng = createRng(s);
      const chest = buildLetterChest(rng.shuffle(real).slice(0, 40), rng, real);
      if (!chest) continue;
      built += 1;
      expect(chest.targets.length).toBeGreaterThanOrEqual(3);
      expect(chest.targets.length).toBeLessThanOrEqual(CHEST.maxTargets);
      expect(chest.letters.length).toBeGreaterThanOrEqual(CHEST.minLetters);
      expect(chest.letters.length).toBeLessThanOrEqual(CHEST.maxLetters);
      expect(new Set(chest.targets.map((t) => t.answer)).size).toBe(chest.targets.length);
      for (const t of chest.targets) expect(canBuild(chest.letters, t.answer)).toBe(true);
    }
    expect(built).toBeGreaterThanOrEqual(90);
  });

  it('is deterministic per seed', () => {
    expect(buildLetterChest(POOL, createRng(9))).toEqual(buildLetterChest(POOL, createRng(9)));
  });
});

describe('letter chest: matching', () => {
  const chest = buildLetterChest(POOL, createRng(1));
  if (!chest) throw new Error('fixture chest');
  const idx = (id: string) => chest.targets.findIndex((t) => t.itemId === id);

  it('auto-finalizes the last letter (שלום from ש ל ו מ)', () => {
    expect(matchChestWord(chest, ['ש', 'ל', 'ו', 'מ'])).toBe(idx('w-shalom'));
    expect(matchChestWord(chest, 'שומ')).toBe(idx('w-shum'));
  });

  it('a non-target build returns -1; an already found target too', () => {
    expect(matchChestWord(chest, ['ל', 'ו', 'ש'])).toBe(-1);
    expect(chestWordStatus(chest, ['ל', 'ו', 'ש'], [])).toEqual({ kind: 'none' });
    expect(matchChestWord(chest, 'שום', [idx('w-shum')])).toBe(-1);
    expect(chestWordStatus(chest, 'שום', [idx('w-shum')])).toEqual({ kind: 'already', index: idx('w-shum') });
  });

  it('a variant of a target is accepted', () => {
    const vc = buildLetterChest(VARIANT_POOL, createRng(1));
    expect(vc).not.toBeNull();
    if (!vc) return;
    const mom = vc.targets.findIndex((t) => t.itemId === 'w-mom');
    expect(mom).toBeGreaterThanOrEqual(0);
    expect(vc.targets[mom]?.accepted).toEqual(['אמא', 'אימא']);
    expect(matchChestWord(vc, ['א', 'י', 'מ', 'א'])).toBe(mom);
    expect(matchChestWord(vc, 'אמא')).toBe(mom);
  });

  it('outcomes: found = correct, revealed = miss, revealed but never seen = practice', () => {
    expect(chestOutcome({ found: true, revealed: false, known: true })).toBe('correct');
    expect(chestOutcome({ found: false, revealed: true, known: true })).toBe('miss');
    expect(chestOutcome({ found: false, revealed: true, known: false })).toBe('practice');
  });
});
