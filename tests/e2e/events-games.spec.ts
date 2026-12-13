import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, latinLeaks, horizontalOverflow, trackErrors, type Game } from './fixtures';
import { scoreGuess } from '../../src/core/puzzles/secret-word';
import { FINALS, toRegularForm } from '../../src/core/hebrew';
import { NO_PUZZLE } from '../../src/content/puzzle-exclusions';
import { REGISTRY } from './helpers';
import { addOffer, inv, missed, openEvent, puzzleFor, seedKnownWords, seedWhere, takeChest } from './events-helpers';

/**
 * ADR-0042: the three word games, driven with REAL taps (cells, clues, tiles, our Hebrew keyboard),
 * at 360x640 and 412x915. Screenshots go to test-results/screens/event-*.png.
 */
const OUT = 'test-results/screens';
const VIEWPORTS = [
  { suffix: '@360', width: 360, height: 640 },
  { suffix: '@412', width: 412, height: 915 },
];
const FINAL_FORMS = new Set(Object.values(FINALS));

async function snap(page: Page, name: string, suffix: string): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/event-${name}${suffix}.png` });
}

/** Layout checks that apply to every event screen. */
async function layoutOk(page: Page, vp: { width: number; height: number }, what: string): Promise<void> {
  const ov = await horizontalOverflow(page);
  expect(ov.overflow, `${what}: horizontal overflow ${ov.culprits.join(' | ')}`).toBe(false);
  expect(await latinLeaks(page), `${what}: Latin text`).toEqual([]);
  // the phone keyboard must never open: no focusable text inputs on the event screens
  expect(await page.locator('#ui input, #ui textarea, #ui [contenteditable="true"]').count(), `${what}: text inputs`).toBe(0);
  // nothing the child must tap hangs below the screen
  const lowest = await page.evaluate(() => {
    let m = 0;
    document.querySelectorAll('#ui button').forEach((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      // buttons inside a scrolling area (the clue lists) may continue below the fold
      for (let a = b.parentElement; a && a.id !== 'ui'; a = a.parentElement) {
        const o = getComputedStyle(a).overflowY;
        if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight) return;
      }
      if (r.width && cs.visibility !== 'hidden' && cs.display !== 'none') m = Math.max(m, r.bottom);
    });
    return m;
  });
  expect(lowest, `${what}: lowest button`).toBeLessThanOrEqual(vp.height + 1);
}

async function setup(game: Game, kind: 'crossword' | 'secret-word' | 'letter-chest', source: 'daily' | 'boss', pick?: (p: any) => boolean): Promise<any> {
  await game.open();
  await seedKnownWords(game);
  const seed = pick ? await seedWhere(game, kind, pick) : 4242;
  const offer = await addOffer(game, kind, source, seed);
  const puzzle = await puzzleFor(game, offer);
  expect(puzzle.kind).toBe(kind);
  await openEvent(game, source);
  return puzzle;
}

for (const vp of VIEWPORTS) {
  test.describe(`event games ${vp.width}x${vp.height}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: vp.width, height: vp.height }); });

    // ───────────────────────── מפת אוצר ─────────────────────────
    test('crossword: real taps solve it, RTL grid, clues, chest, rewards', async ({ game, page }) => {
      test.setTimeout(120_000);
      const t = trackErrors(page);
      const before0 = { hearts: 5 };
      const puzzle = (await setup(game, 'crossword', 'daily')).crossword;
      const entries = puzzle.entries as { itemId: string; dir: 'across' | 'down'; row: number; col: number; length: number; answer: string; clue: string }[];
      expect(entries.length).toBeGreaterThanOrEqual(3);
      expect(entries.length).toBeLessThanOrEqual(5);
      expect(puzzle.width ?? 7).toBeLessThanOrEqual(7);
      expect(puzzle.height ?? 7).toBeLessThanOrEqual(7);

      const stBefore = await game.state();
      await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'event');
      await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', 'crossword');
      await expect(page.locator(tid('event-intro'))).toContainText('כתבו כל מילה לפי הרמז');
      await expect(page.locator('.screen-header, header').first()).toContainText('מפת אוצר');
      await snap(page, 'crossword-start', vp.suffix);
      await layoutOk(page, vp, 'crossword start');

      // standard Hebrew terms, each clue list with its own heading, clues numbered with digits
      await expect(page.locator(tid('cw-clues-across'))).toContainText('מאוזן');
      await expect(page.locator(tid('cw-clues-down'))).toContainText('מאונך');
      for (let i = 0; i < entries.length; i++) {
        const clueBtn = page.locator(tid(`cw-clue-${i}`));
        await expect(clueBtn).toContainText(entries[i]!.clue);
        await expect(clueBtn).toHaveText(/^\d+\. /);
        const list = entries[i]!.dir === 'across' ? 'cw-clues-across' : 'cw-clues-down';
        await expect(page.locator(`${tid(list)} ${tid(`cw-clue-${i}`)}`)).toHaveCount(1);
      }

      // RTL: an across word starts at its RIGHTMOST cell and the next letter is to its left
      const across = entries.find((e) => e.dir === 'across')!;
      const first = await page.locator(tid(`cw-cell-${across.row}-${across.col}`)).boundingBox();
      const second = await page.locator(tid(`cw-cell-${across.row}-${across.col - 1}`)).boundingBox();
      expect(first, 'first across cell').not.toBeNull();
      expect(second, 'second across cell').not.toBeNull();
      expect(first!.x, 'across words read right to left').toBeGreaterThan(second!.x);
      // down words read top to bottom
      const down = entries.find((e) => e.dir === 'down')!;
      const d1 = await page.locator(tid(`cw-cell-${down.row}-${down.col}`)).boundingBox();
      const d2 = await page.locator(tid(`cw-cell-${down.row + 1}-${down.col}`)).boundingBox();
      expect(d1!.y).toBeLessThan(d2!.y);
      // cells are comfortable finger targets
      expect(first!.width).toBeGreaterThanOrEqual(38);
      expect(first!.height).toBeGreaterThanOrEqual(38);
      // the board fits the screen width
      const board = await page.locator(tid('cw-board')).boundingBox();
      expect(board!.x).toBeGreaterThanOrEqual(0);
      expect(board!.x + board!.width).toBeLessThanOrEqual(vp.width + 1);

      // first entry: a WRONG word twice -> reveal button shows up after 2 wrong checks (not before)
      await page.locator(tid('cw-clue-0')).click();
      await expect(page.locator(tid('cw-sign'))).toContainText(entries[0]!.clue);
      await expect(page.locator(tid('cw-sign') + ' .hint-tab')).toContainText(/מאוזן|מאונך/);
      await expect(page.locator(tid('cw-reveal'))).toBeHidden();
      const wrongWord = Array.from(entries[0]!.answer).map(() => 'ק').join('');
      for (let n = 0; n < 2; n++) {
        await game.typeOnKeyboard(wrongWord);
        await page.locator(tid('key-submit')).click();
        await page.waitForTimeout(250);
        if (n === 0) await expect(page.locator(tid('cw-reveal'))).toBeHidden();
        const wrongCells = await page.locator('.cw-cell[data-state="wrong"]').count();
        expect(wrongCells, 'wrong letters are marked').toBeGreaterThan(0);
        // fix by erasing
        for (let k = 0; k < entries[0]!.length; k++) await page.locator(tid('key-backspace')).click();
      }
      await game.typeOnKeyboard(wrongWord);
      await page.locator(tid('key-submit')).click();
      await expect(page.locator(tid('cw-reveal'))).toBeVisible();
      expect((await game.state()).hearts, 'hearts are never at stake').toBe(before0.hearts);
      await snap(page, 'crossword-wrong', vp.suffix);
      await layoutOk(page, vp, 'crossword wrong+reveal');
      for (let k = 0; k < entries[0]!.length; k++) await page.locator(tid('key-backspace')).click();

      // now solve every entry by tapping its clue and typing the whole word
      for (let i = 0; i < entries.length; i++) {
        await page.locator(tid(`cw-clue-${i}`)).click();
        await game.typeOnKeyboard(entries[i]!.answer);
        await page.locator(tid('key-submit')).click();
        await expect(page.locator(tid(`cw-clue-${i}`))).toHaveAttribute('data-done', 'solved', { timeout: 5000 });
        if (i === 1) await snap(page, 'crossword-mid', vp.suffix);
        await page.waitForTimeout(150);
      }
      await snap(page, 'crossword-solved', vp.suffix);
      await expect(page.locator(tid('event-chest-open'))).toBeVisible({ timeout: 15_000 });
      await snap(page, 'chest-closed', vp.suffix);
      await layoutOk(page, vp, 'chest closed');
      await page.locator(tid('event-chest-open')).click();
      await expect(page.locator(tid('event-chest-opened'))).toBeVisible();
      await page.waitForTimeout(600);
      await snap(page, 'chest-open', vp.suffix);
      await layoutOk(page, vp, 'chest open');
      await expect(page.locator(tid('event-chest-clean'))).toBeVisible();
      await page.locator(tid('event-chest-done')).click();
      await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');

      // rewards: 1 emerald + 1 apple + a rare for a clean solve, offer consumed, words learned, hearts untouched
      const after = await game.state();
      expect(inv(after, 'emerald') - inv(stBefore, 'emerald')).toBe(1);
      expect(inv(after, 'apple') - inv(stBefore, 'apple')).toBe(1);
      expect(inv(after, 'iron') - inv(stBefore, 'iron'), 'clean solve gives a rare (iron with 1 biome)').toBeGreaterThanOrEqual(2);
      expect(after.events.pending).toEqual([]);
      expect(after.events.done.crossword).toBe(1);
      expect(after.hearts).toBe(5);
      expect(missed(after, entries[0]!.itemId) || after.night.pendingMisses.length > 0).toBe(false);
      for (const e of entries) {
        expect(after.progress[e.itemId].seen, `${e.answer} counted`).toBeGreaterThan(stBefore.progress[e.itemId].seen);
        expect(after.progress[e.itemId].correct).toBe(stBefore.progress[e.itemId].correct + 1);
      }
      expect(after.xp).toBeGreaterThan(stBefore.xp);
      expect(t.errors).toEqual([]);
    });

    test('crossword: a revealed word is a miss for the night, the event still finishes', async ({ game, page }) => {
      test.setTimeout(120_000);
      const puzzle = (await setup(game, 'crossword', 'daily')).crossword;
      const entries = puzzle.entries as { itemId: string; answer: string; length: number }[];
      const before = await game.state();
      const wrong = Array.from(entries[0]!.answer).map(() => 'ק').join('');
      await page.locator(tid('cw-clue-0')).click();
      for (let n = 0; n < 3; n++) {
        await game.typeOnKeyboard(wrong);
        await page.locator(tid('key-submit')).click();
        await page.waitForTimeout(200);
        if (n < 2) for (let k = 0; k < entries[0]!.length; k++) await page.locator(tid('key-backspace')).click();
      }
      await page.locator(tid('cw-reveal')).click();
      await expect(page.locator(tid('cw-clue-0'))).toHaveAttribute('data-done', 'revealed');
      for (let i = 1; i < entries.length; i++) {
        await page.locator(tid(`cw-clue-${i}`)).click();
        await game.typeOnKeyboard(entries[i]!.answer);
        await page.locator(tid('key-submit')).click();
        await expect(page.locator(tid(`cw-clue-${i}`))).toHaveAttribute('data-done', /solved|revealed/, { timeout: 5000 });
      }
      await takeChest(game);
      const after = await game.state();
      expect(missed(after, entries[0]!.itemId)).toBe(true);
      expect(after.progress[entries[0]!.itemId].wrong).toBe(before.progress[entries[0]!.itemId].wrong + 1);
      expect(inv(after, 'emerald') - inv(before, 'emerald'), 'finishing always opens a chest').toBe(1);
      expect(after.hearts).toBe(5);
    });

    // ───────────────────────── המנעול הסודי ─────────────────────────
    test('secret lock: tiles flip green/yellow/grey, keys are coloured, solve opens the chest', async ({ game, page }) => {
      test.setTimeout(120_000);
      const t = trackErrors(page);
      const puzzle = (await setup(game, 'secret-word', 'daily')).secret as { itemId: string; answer: string; clue: string };
      const answer = puzzle.answer;
      const n = Array.from(answer).length;
      expect([4, 5]).toContain(n);
      const stBefore = await game.state();

      await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', 'secret-word');
      await expect(page.locator(tid('event-intro'))).toContainText('נחשו את המילה הסודית');
      // the clue is visible from the start, as the wooden sign
      await expect(page.locator(tid('sw-clue'))).toContainText(puzzle.clue);
      await expect(page.locator(tid('sw-clue') + ' .hint-tab')).toHaveText('רמז');
      await expect(page.locator(tid('sw-tries'))).toContainText('6');
      // 6 rows x n columns
      await expect(page.locator('[data-testid^="sw-row-"]')).toHaveCount(6);
      await expect(page.locator(`${tid('sw-row-0')} .sw-tile`)).toHaveCount(n);
      await snap(page, 'secret-start', vp.suffix);
      await layoutOk(page, vp, 'secret start');
      // tiles are big enough
      const tile = await page.locator(tid('sw-tile-0-0')).boundingBox();
      expect(tile!.width).toBeGreaterThanOrEqual(34);

      // a too-short guess does not use a try
      await game.typeOnKeyboard('שש');
      await expect(page.locator(tid('key-submit')), 'the check key waits for a full word').toBeDisabled();
      await expect(page.locator(tid('sw-tries'))).toHaveAttribute('data-left', '6');
      await page.locator(tid('key-backspace')).click();
      await page.locator(tid('key-backspace')).click();

      // a real wrong guess: colours match the core scoring
      const regularAnswer = Array.from(answer).map(toRegularForm);
      const filler = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'ל', 'ר', 'ש', 'ק'].filter((c) => !regularAnswer.includes(c));
      // one right-place letter, one wrong-place letter (when possible), the rest absent
      const guessChars = Array.from({ length: n }, (_, i) => filler[i % filler.length]!);
      guessChars[0] = Array.from(answer)[0]!;
      guessChars[n - 1] = Array.from(answer)[1]!;
      let guess = guessChars.join('');
      // never accidentally the answer or a final-letter nudge
      if (guess === answer) guess = guess.slice(0, -1) + 'א';
      const last = Array.from(guess).pop()!;
      if (FINAL_FORMS.has(last)) guess = guess.slice(0, -1) + toRegularForm(last);
      await game.typeOnKeyboard(guess);
      await page.locator(tid('key-submit')).click();
      await expect(page.locator(`${tid('sw-row-0')} .sw-tile.is-hit, ${tid('sw-row-0')} .sw-tile.is-near, ${tid('sw-row-0')} .sw-tile.is-miss`)).toHaveCount(n, { timeout: 8000 });
      await page.waitForTimeout(200);
      const marks = scoreGuess(answer, guess);
      for (let c = 0; c < n; c++) {
        const state = await page.locator(tid(`sw-tile-0-${c}`)).getAttribute('data-state');
        expect(state, `tile ${c} of "${guess}" vs "${answer}"`).toBe(marks[c]);
      }
      await expect(page.locator(tid('sw-tries'))).toHaveAttribute('data-left', '5');
      // tiles carry a Hebrew accessible name (not colour only)
      const aria = await page.locator(tid('sw-tile-0-0')).getAttribute('aria-label');
      expect(['במקום הנכון', 'נמצאת במילה, במקום אחר', 'לא נמצאת במילה']).toContain(aria);
      // the on-screen keyboard keys are coloured too
      const coloured = await page.locator('.kb-key[class*="is-"], .kb-key[data-state]').count();
      expect(coloured, 'keyboard keys show hit/near/miss').toBeGreaterThan(0);
      await snap(page, 'secret-guess1', vp.suffix);
      await layoutOk(page, vp, 'secret after one guess');
      expect((await game.state()).hearts, 'hearts are never at stake').toBe(5);

      // solve it
      await game.typeOnKeyboard(answer);
      await page.locator(tid('key-submit')).click();
      await expect(page.locator(`${tid('sw-row-1')} .sw-tile.is-hit`)).toHaveCount(n, { timeout: 8000 });
      await snap(page, 'secret-solved', vp.suffix);
      await takeChest(game);

      const after = await game.state();
      expect(inv(after, 'emerald') - inv(stBefore, 'emerald')).toBe(1);
      expect(inv(after, 'apple') - inv(stBefore, 'apple')).toBe(1);
      expect(inv(after, 'iron') - inv(stBefore, 'iron'), 'solved in 2 guesses = clean = rare').toBeGreaterThanOrEqual(2);
      expect(after.events.done['secret-word']).toBe(1);
      expect(after.events.pending).toEqual([]);
      expect(after.progress[puzzle.itemId].correct).toBe(stBefore.progress[puzzle.itemId].correct + 1);
      expect(after.hearts).toBe(5);
      expect(t.errors).toEqual([]);
    });

    test('secret lock: six wrong tries reveal the word, hear it, it is a miss and tomorrow night it returns', async ({ game, page }) => {
      test.setTimeout(120_000);
      const puzzle = (await setup(game, 'secret-word', 'daily')).secret as { itemId: string; answer: string };
      const n = Array.from(puzzle.answer).length;
      const before = await game.state();
      const regular = Array.from(puzzle.answer).map(toRegularForm);
      const wrongLetter = ['ק', 'ז', 'צ', 'ס', 'ע'].find((c) => !regular.includes(c))!;
      for (let g = 0; g < 6; g++) {
        await game.typeOnKeyboard(wrongLetter.repeat(n));
        await page.locator(tid('key-submit')).click();
        await expect(page.locator(`${tid(`sw-row-${g}`)} .sw-tile.is-miss`)).toHaveCount(n, { timeout: 8000 });
        await page.waitForTimeout(150);
      }
      await expect(page.locator(tid('sw-reveal'))).toBeVisible();
      await expect(page.locator(tid('sw-answer'))).toHaveText(puzzle.answer);
      await snap(page, 'secret-lost', vp.suffix);
      await layoutOk(page, vp, 'secret lost');
      // the label rule: this hear button has not played yet, so it says "שמעו"
      await expect(page.locator(tid('sw-hear'))).toContainText('שמעו');
      await page.locator(tid('sw-hear')).click();
      await expect.poll(async () => (await game.spoken()).length).toBeGreaterThan(0);
      await page.locator(tid('sw-continue')).click();
      await takeChest(game);
      const after = await game.state();
      expect(missed(after, puzzle.itemId)).toBe(true);
      expect(inv(after, 'emerald'), 'unsolved: the emerald is still given (ADR-0042)').toBe(inv(before, 'emerald') + 1);
      expect(after.hearts).toBe(5);
    });

    test('secret lock: a regular letter at the end of a word that needs a final letter gets a gentle nudge and no lost try', async ({ game, page }) => {
      test.setTimeout(120_000);
      await game.open();
      await seedKnownWords(game);
      // make a 4-letter word that ends in a final letter the weakest one, so it is in the pick window
      const target = REGISTRY.byBiome('meadow').find((i) =>
        i.kind === 'word' && i.source === 'builtin' && !!i.hint && !(i.variants?.length) && !NO_PUZZLE.includes(i.id) &&
        /^[א-ת]{4}$/.test(i.text) && FINAL_FORMS.has(Array.from(i.text).pop()!));
      expect(target, 'the bank has a 4-letter word ending in a final letter').toBeTruthy();
      await game.page.evaluate(([id]) => {
        const hg = (window as any).__hgram;
        const st = hg.state();
        for (const k of Object.keys(st.progress)) st.progress[k].level = 3;
        st.progress[id as string].level = 0;
        st.progress[id as string].lastSeen = 1;
        hg.setState({ progress: st.progress });
      }, [target!.id] as const);
      const seed = await seedWhere(game, 'secret-word', (p) => p.kind === 'secret-word' && p.secret.itemId === target!.id);
      const offer = await addOffer(game, 'secret-word', 'daily', seed);
      const puzzle = (await puzzleFor(game, offer)) as any;
      const answer: string = puzzle.secret.answer;
      await openEvent(game);
      const chars = Array.from(answer);
      const regularEnd = [...chars.slice(0, -1), toRegularForm(chars[chars.length - 1]!)].join('');
      await game.typeOnKeyboard(regularEnd);
      await page.locator(tid('key-submit')).click();
      await page.waitForTimeout(500);
      await expect(page.locator(tid('sw-tries'))).toHaveAttribute('data-left', '6');
      await expect(page.locator('#overlay, #ui').locator('.toast').first()).toContainText('אות סופית');
      await snap(page, 'secret-final-nudge', vp.suffix);
    });

    // ───────────────────────── הסוחר הנודד ─────────────────────────
    test('word wheel: build the hidden words from tiles, a wrong build is friendly and never a miss', async ({ game, page }) => {
      test.setTimeout(120_000);
      const t = trackErrors(page);
      const chest = (await setup(game, 'letter-chest', 'daily')).chest as { letters: string[]; targets: { itemId: string; answer: string; accepted: string[]; clue: string; length: number }[] };
      const stBefore = await game.state();
      expect(chest.letters.length).toBeGreaterThanOrEqual(4);
      expect(chest.letters.length).toBeLessThanOrEqual(6);
      expect(chest.targets.length).toBeGreaterThanOrEqual(3);
      expect(chest.targets.length).toBeLessThanOrEqual(5);

      await expect(page.locator(tid('event-host'))).toHaveAttribute('data-kind', 'letter-chest');
      await expect(page.locator(tid('event-intro'))).toContainText('הסוחר פיזר אותיות');
      await expect(page.locator('[data-testid^="lc-tile-"]')).toHaveCount(chest.letters.length);
      await expect(page.locator('[data-testid^="lc-slot-"]')).toHaveCount(chest.targets.length);
      for (let i = 0; i < chest.targets.length; i++) {
        await expect(page.locator(tid(`lc-slot-${i}`))).toContainText(chest.targets[i]!.clue);
        await expect(page.locator(`${tid(`lc-slot-${i}`)} .lc-box`)).toHaveCount(chest.targets[i]!.length);
      }
      await snap(page, 'wheel-start', vp.suffix);
      await layoutOk(page, vp, 'word wheel start');
      const tileBox = await page.locator(tid('lc-tile-0')).boundingBox();
      expect(tileBox!.width).toBeGreaterThanOrEqual(40);
      expect(tileBox!.height).toBeGreaterThanOrEqual(40);

      const build = async (word: string): Promise<void> => {
        await page.locator(tid('lc-back')).click({ trial: true }).catch(() => undefined);
        // clear
        for (let k = 0; k < 8; k++) {
          const v = (await page.locator(tid('lc-build')).getAttribute('data-value')) ?? '';
          if (!v) break;
          await page.locator(tid('lc-back')).click();
        }
        const used = new Set<number>();
        for (const ch of Array.from(word)) {
          const reg = toRegularForm(ch);
          let idx = -1;
          for (let i = 0; i < chest.letters.length; i++) if (chest.letters[i] === reg && !used.has(i)) { idx = i; break; }
          expect(idx, `tile for ${reg} in ${word}`).toBeGreaterThanOrEqual(0);
          used.add(idx);
          await page.locator(tid(`lc-tile-${idx}`)).click();
        }
      };

      // a tile can be used once: tapping it again does nothing (button disabled)
      await page.locator(tid('lc-tile-0')).click();
      await expect(page.locator(tid('lc-tile-0'))).toBeDisabled();
      await page.locator(tid('lc-back')).click();
      await expect(page.locator(tid('lc-tile-0'))).toBeEnabled();

      // a build that matches no target: toast, no miss, nothing found
      const letters = chest.letters;
      const nonsense = letters.slice(0, 2).join('') ;
      await page.locator(tid('lc-tile-0')).click();
      await page.locator(tid('lc-tile-1')).click();
      await page.locator(tid('lc-submit')).click();
      const stillOpen = await page.locator('[data-testid^="lc-slot-"][data-state="found"]').count();
      if (nonsense && stillOpen === 0) {
        await expect(page.locator('.toast').first()).toBeVisible();
      }
      await snap(page, 'wheel-wrong', vp.suffix);
      await page.locator(tid('lc-back')).click();
      await page.locator(tid('lc-back')).click();

      // find each word by tapping tiles
      for (let i = 0; i < chest.targets.length; i++) {
        await build(chest.targets[i]!.answer);
        if (i === 0) await snap(page, 'wheel-built', vp.suffix);
        await page.locator(tid('lc-submit')).click();
        await expect(page.locator(tid(`lc-slot-${i}`))).toHaveAttribute('data-state', 'found', { timeout: 6000 });
        await expect(page.locator(`${tid(`lc-slot-${i}`)} .lc-box-glyph`).first()).not.toBeEmpty();
        // the found word is written out with its exact (final-letter) form
        const written = await page.locator(`${tid(`lc-slot-${i}`)} .lc-box-glyph`).allTextContents();
        expect(written.join('')).toBe(chest.targets[i]!.answer);
        if (i === 1) await snap(page, 'wheel-mid', vp.suffix);
      }
      await snap(page, 'wheel-done', vp.suffix);
      await takeChest(game);

      const after = await game.state();
      expect(inv(after, 'emerald') - inv(stBefore, 'emerald')).toBe(1);
      expect(after.events.done['letter-chest']).toBe(1);
      expect(chest.targets.some((x) => missed(after, x.itemId)), 'no helped word, no miss').toBe(false);
      for (const tg of chest.targets.filter((x) => (stBefore.progress[x.itemId]?.correct ?? 0) >= 1)) {
        expect(after.progress[tg.itemId].correct).toBe(stBefore.progress[tg.itemId].correct + 1);
      }
      expect(after.hearts).toBe(5);
      expect(t.errors).toEqual([]);
    });

    test('word wheel: the help button reveals a word and counts it as a miss', async ({ game, page }) => {
      test.setTimeout(90_000);
      const chest = (await setup(game, 'letter-chest', 'daily')).chest as { targets: { itemId: string; answer: string; known: boolean }[] };
      const before = await game.state();
      // help opens only after a real try or ~25 s (review finding: no free reveals at the start)
      await expect(page.locator(tid('lc-help'))).toBeDisabled();
      await expect(page.locator(tid('lc-help'))).toBeEnabled({ timeout: 30_000 });
      await page.locator(tid('lc-help')).click();
      await expect(page.locator('[data-testid^="lc-slot-"][data-state="revealed"]')).toHaveCount(1);
      // reveal the rest too, then the chest opens with a "with help" note
      for (let i = 1; i < chest.targets.length; i++) {
        const btn = page.locator(tid('lc-help'));
        if (await btn.isDisabled()) break;
        await btn.click();
      }
      await expect(page.locator(tid('event-chest-open'))).toBeVisible({ timeout: 15_000 });
      await page.locator(tid('event-chest-open')).click();
      await expect(page.locator(tid('event-chest-help'))).toBeVisible();
      await snap(page, 'chest-open-help', vp.suffix);
      await layoutOk(page, vp, 'chest with help');
      await page.locator(tid('event-chest-done')).click();
      const after = await game.state();
      const knownTargets = chest.targets.filter((x) => (before.progress[x.itemId]?.correct ?? 0) >= 1);
      for (const tg of knownTargets) expect(missed(after, tg.itemId), `${tg.answer} comes back at night`).toBe(true);
      expect(inv(after, 'emerald') - inv(before, 'emerald')).toBe(1);
      expect(after.hearts).toBe(5);
    });
  });
}

// ───────────────────────── words the games may use ─────────────────────────

test('event words: only known single words of 3-6 letters with a hint, never tonight\'s mobs or NO_PUZZLE', async ({ game }) => {
  test.setTimeout(120_000);
  await game.open();
  await seedKnownWords(game);
  const night = REGISTRY.byBiome('meadow').filter((i) => i.kind === 'word' && i.source === 'builtin').slice(0, 3).map((i) => i.id);
  await game.page.evaluate((m) => { (window as any).__hgram.setState({ night: { active: false, mobs: m, lastNightDay: null, pendingMisses: [] } }); }, night);
  // not tonight's mobs only matters while a night waits: mark it active-free but keep the mobs listed
  const st0 = await game.state();
  expect(st0.night.mobs).toEqual(night);
  for (const kind of ['crossword', 'secret-word', 'letter-chest'] as const) {
    for (const seed of [11, 222, 3333]) {
      const offer = await addOffer(game, kind, 'daily', seed);
      const p: any = await puzzleFor(game, offer);
      const ids: string[] =
        p.kind === 'crossword' ? p.crossword.entries.map((e: any) => e.itemId)
          : p.kind === 'secret-word' ? [p.secret.itemId]
            : p.chest.targets.filter((t: any) => t.known).map((t: any) => t.itemId);
      for (const id of ids) {
        const it: any = REGISTRY.get(id);
        expect(it.kind).toBe('word');
        expect(it.hint, `${it.text} has a hint`).toBeTruthy();
        expect(it.text).toMatch(/^[א-ת]{3,6}$/);
        expect(NO_PUZZLE, `${it.text} is excluded`).not.toContain(id);
        expect(night, `${it.text} is a night mob`).not.toContain(id);
        expect(st0.progress[id].correct).toBeGreaterThanOrEqual(1);
        if (p.kind !== 'letter-chest') expect(it.variants ?? [], `${it.text} has variants`).toHaveLength(0);
      }
      await game.page.evaluate(() => { (window as any).__hgram.setState({ events: { lastDailyDay: null, pending: [], done: {} } }); });
    }
  }
});

// Leaving an event mid-puzzle asks first; the offer keeps waiting (review finding).
test('event: the back button asks before leaving, and the event keeps waiting', async ({ game, page }) => {
  await setup(game, 'secret-word', 'daily');
  await page.locator(`#ui ${tid('back')}`).first().click();
  await expect(page.locator(tid('event-leave'))).toBeVisible();
  await page.locator(tid('event-leave-stay')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'event');
  await page.locator(`#ui ${tid('back')}`).first().click();
  await page.locator(tid('event-leave-go')).click();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world');
  const ev = await page.evaluate(() => (window as any).__hgram.events());
  expect(ev.pending.some((o: { kind: string }) => o.kind === 'secret-word')).toBe(true);
});
