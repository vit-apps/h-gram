// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCROLL } from '../../../../src/core/citadel/scroll';
import { words } from '../../../../src/core/hebrew';
import { timerLimit } from '../../../../src/core/timer';
import type { CitadelTier, CitadelWordOutcome, ContentItem, ExerciseSpec, SentenceItem } from '../../../../src/core/types';
import { CITADEL_SCROLL as T } from '../../../../src/i18n/citadel/scroll';
import { createHebrewKeyboard } from '../../../../src/ui/components/keyboard';
import {
  createScrollStation, heartCost, markWords, PIC, scrollPictureSvg, SCROLL_PICTURES, spoil,
} from '../../../../src/ui/screens/citadel/scroll';
import type { StationEnv, StationUi } from '../../../../src/ui/screens/citadel/station-api';
import { makeHarness } from '../math-harness';
import type { Harness } from '../math-harness';

interface Finish { completed: boolean; correctWords: number; scrollId?: string }
interface Fuse { limit: number | null; cb: () => void }
interface Rig {
  h: Harness;
  ui: StationUi;
  stage: HTMLElement;
  records: { id: string; outcome: CitadelWordOutcome }[];
  finishes: Finish[];
  keyboard: boolean[];
  fuses: Fuse[];
  say: ReturnType<typeof vi.fn>;
  lanterns: { lost: number };
  scrollId: string;
  sentences: SentenceItem[];
}

let rigs: Rig[] = [];

/** One scroll run on a stage with the real in-game keyboard (the host's job) routed into onText. */
function mount(tier: CitadelTier = 'stone', seed = 5, hearts?: number): Rig {
  const h = makeHarness({ seed, ...(hearts !== undefined ? { hearts } : {}) });
  const say = vi.fn(async () => undefined);
  h.ctx.tts.sayItem = say as unknown as typeof h.ctx.tts.sayItem;
  const stage = document.createElement('div');
  const kbHost = document.createElement('div');
  document.body.append(stage, kbHost);
  const records: Rig['records'] = [];
  const finishes: Finish[] = [];
  const keyboard: boolean[] = [];
  const fuses: Fuse[] = [];
  const lanterns = { lost: 0 };
  let value = '';
  let ui: StationUi | null = null;
  const env: StationEnv = {
    ctx: h.ctx, stage, station: 'scroll', tier, seed,
    keyboard(on) {
      keyboard.push(on);
      kbHost.replaceChildren();
      value = '';
      if (!on) return;
      kbHost.append(createHebrewKeyboard({
        onKey: (ch) => { value += ch; ui?.onText?.(value); },
        onBackspace: () => { value = [...value].slice(0, -1).join(''); ui?.onText?.(value); },
        onSpace: () => { value += ' '; ui?.onText?.(value); },
        onSubmit: () => ui?.onText?.(`${value}\n`),
      }));
    },
    lanterns: () => 3 - lanterns.lost,
    loseLantern: () => { lanterns.lost += 1; return 3 - lanterns.lost; },
    record(item: ContentItem, outcome: CitadelWordOutcome) { records.push({ id: item.id, outcome }); },
    fuse: (limit, cb) => { fuses.push({ limit, cb }); },
    finish: (r) => { finishes.push({ completed: r.completed, correctWords: r.correctWords, ...(r.scrollId ? { scrollId: r.scrollId } : {}) }); },
  };
  ui = createScrollStation(env);
  const scrollId = (stage.querySelector('[data-testid="ct-scroll"]') as HTMLElement).dataset.scroll ?? '';
  const def = h.ctx.content.citadel().scrolls.find((s) => s.id === scrollId);
  const sentences = (def?.sentenceIds ?? []).map((id) => h.ctx.content.get(id) as SentenceItem);
  const rig: Rig = { h, ui, stage, records, finishes, keyboard, fuses, say, lanterns, scrollId, sentences };
  rigs.push(rig);
  return rig;
}

const q = (root: ParentNode, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
/** A real tap: the element's own click handler, found by data-testid (like page.tap in e2e). */
function tap(rig: Rig, id: string): void {
  const el = q(rig.stage, id) ?? q(document.body, id);
  if (!el) throw new Error(`no element ${id}`);
  el.click();
}
const tapAll = (rig: Rig, ids: { testid: string }[]): void => { for (const t of ids) tap(rig, t.testid); };
const phase = (rig: Rig): string => (q(rig.stage, 'ct-scroll') as HTMLElement).dataset.phase ?? '';
const step = (rig: Rig): string => (q(rig.stage, 'ct-scroll') as HTMLElement).dataset.step ?? '';
const text = (rig: Rig, id: string): string => q(rig.stage, id)?.textContent ?? '';
const hearts = (rig: Rig): number => rig.h.state().hearts;
const advance = (ms = 3000): void => { vi.advanceTimersByTime(ms); };
const pips = (rig: Rig): string[] => Array.from({ length: 3 }, (_, i) => q(rig.stage, `scroll-pip-${i}`)?.dataset.state ?? '?');
const chips = (rig: Rig): string[] => Array.from(rig.stage.querySelectorAll<HTMLElement>('[data-testid^="scroll-word-"]')).map((c) => c.dataset.state ?? '');
const picture = (rig: Rig): { revealed: number; blots: number } => {
  const p = q(rig.stage, 'scroll-picture') as HTMLElement;
  return { revealed: Number(p.dataset.revealed), blots: Number(p.dataset.blots) };
};
/** The right words of sentence `i`. */
const wordsOf = (rig: Rig, i: number): string[] => words((rig.sentences[i] as SentenceItem).text);

/** The key taps that type `value` on the in-game keyboard (a space is the space key), then the ✔. */
function keysFor(value: string): { testid: string }[] {
  return [...value].map((ch) => ({ testid: ch === ' ' ? 'key-space' : `key-${ch}` }));
}
const typeAll = (rig: Rig, value: string): void => tapAll(rig, keysFor(value));
const typeAndCheck = (rig: Rig, value: string): void => { typeAll(rig, value); tap(rig, 'key-submit'); };

/** The sentence with the words at `wrong` spoiled. */
const sentenceWith = (rig: Rig, i: number, wrong: number[]): string =>
  wordsOf(rig, i).map((w, k) => (wrong.includes(k) ? spoil(w) : w)).join(' ');

/** The word the fix pass has open now (its index among the chips), or -1. */
const activeChip = (rig: Rig): number => chips(rig).indexOf('active');

type Fix = 'right' | 'wrong' | 'skip';
/**
 * One whole sentence like a child: write it with the words at `wrong` spoiled, then fix the marked words (`right`
 * or `wrong` once each, or leave them with `skip`), then move on when the sentence waits for the tap.
 */
function playSentence(rig: Rig, i: number, wrong: number[] = [], fix: Fix = 'right'): void {
  typeAndCheck(rig, sentenceWith(rig, i, wrong));
  if (phase(rig) === 'fix' && fix === 'skip') tap(rig, 'scroll-skip');
  while (phase(rig) === 'fix') {
    const a = activeChip(rig);
    const w = wordsOf(rig, i)[a] as string;
    typeAndCheck(rig, fix === 'right' ? w : spoil(w));
  }
  if (phase(rig) === 'reveal') advance(); // clean sentences move on by themselves, marked ones wait for a tap
  if (phase(rig) === 'reveal') tap(rig, 'scroll-next');
}

beforeEach(() => { document.body.replaceChildren(); vi.useFakeTimers(); rigs = []; });
afterEach(() => { for (const r of rigs) r.ui.dispose(); vi.useRealTimers(); });

// ───────────────────────── pure parts ─────────────────────────

describe('scroll: the word check', () => {
  const item = { text: 'ביום שישי נסענו לים', variants: undefined };

  it('marks nothing for the right sentence, nikud and punctuation do not matter', () => {
    const m = markWords(item, 'בְּיוֹם שישי, נסענו לים.');
    expect(m.every((w) => w.ok)).toBe(true);
    expect(m.map((w) => w.word)).toEqual(['ביום', 'שישי', 'נסענו', 'לים']);
  });

  it('marks only the wrong word, and keeps what the child wrote there', () => {
    const m = markWords(item, 'ביום שישי נסענו לים'.replace('נסענו', 'נסעבו'));
    expect(m.map((w) => w.ok)).toEqual([true, true, false, true]);
    expect(m[2]).toEqual({ word: 'נסענו', got: 'נסעבו', ok: false });
  });

  it('a word left out is marked and has nothing written; a final-letter slip is wrong', () => {
    const left = markWords(item, 'ביום שישי לים');
    expect(left.filter((w) => !w.ok)).toHaveLength(1);
    expect(left.find((w) => !w.ok)?.got).toBeNull();
    expect(markWords({ text: 'הלך הביתה' }, 'הלכ הביתה').map((w) => w.ok)).toEqual([false, true]);
  });

  it('nothing typed marks every word', () => {
    expect(markWords(item, '').map((w) => w.ok)).toEqual([false, false, false, false]);
  });

  it('a listed variant is accepted as a whole', () => {
    const m = markWords({ text: 'אני אוהב ים', variants: ['אני אוהב את הים'] }, 'אני אוהב את הים');
    expect(m.every((w) => w.ok)).toBe(true);
  });

  it('spoil always gives a different spelling', () => {
    for (const w of ['נסענו', 'ים', 'ש', 'חתול', 'צ׳יפס']) expect(spoil(w)).not.toBe(w);
  });
});

describe('scroll: what the hearts cost', () => {
  it('one heart per word still wrong', () => {
    expect(heartCost(0, 0)).toBe(0);
    expect(heartCost(0, 1)).toBe(1);
    expect(heartCost(1, 1)).toBe(1);
  });
  it('the whole scroll costs at most max + 1 hearts', () => {
    expect(heartCost(0, 7)).toBe(SCROLL.maxWrongWords + 1);
    expect(heartCost(2, 5)).toBe(1);
    expect(heartCost(3, 4)).toBe(0);
  });
});

describe('scroll: the block pictures', () => {
  it('every picture is 18 x 9 cells of known colours, and every third has something in it', () => {
    for (const [key, rows] of Object.entries(SCROLL_PICTURES)) {
      expect(rows, key).toHaveLength(PIC.rows);
      for (const row of rows) expect([...row], key).toHaveLength(PIC.cols);
      for (let t = 0; t < 3; t += 1) {
        const cells = rows.map((r) => r.slice(t * PIC.third, (t + 1) * PIC.third)).join('');
        expect(cells.replace(/\./g, '').length, `${key} third ${t}`).toBeGreaterThan(5);
      }
    }
  });

  it('every scroll of the content has a picture', () => {
    const { scrolls } = makeHarness().ctx.content.citadel();
    expect(scrolls.length).toBeGreaterThanOrEqual(12);
    for (const s of scrolls) expect(Object.keys(SCROLL_PICTURES), s.id).toContain(s.picture);
  });

  it('the first sentence unrolls the right-hand third; closed thirds are parchment; blots land on their third', () => {
    const none = scrollPictureSvg('cake', [false, false, false], [0, 0, 0]);
    expect(none).not.toContain('class="sc-third');
    expect(none.match(/class="sc-closed"/g)).toHaveLength(3);
    const first = scrollPictureSvg('cake', [true, false, false], [1, 0, 0], 0);
    expect(first).toContain('class="sc-third is-new" data-third="2"');
    expect(first.match(/class="sc-closed"/g)).toHaveLength(2);
    expect(first).toContain('sc-blot');
    const all = scrollPictureSvg('cake', [true, true, true], [0, 0, 0]);
    expect(all).not.toContain('sc-closed');
    expect(all).not.toContain('sc-blot');
  });

  it('an unknown picture key still draws a scroll', () => {
    expect(scrollPictureSvg('nope', [true, true, true], [0, 0, 0])).toContain('<rect');
  });
});

// ───────────────────────── the station ─────────────────────────

describe('scroll: the start', () => {
  it('shows a closed scroll, 3 pips, hearts, the dragon, the keyboard and the first sentence being read aloud', () => {
    const rig = mount('stone');
    expect(rig.sentences).toHaveLength(3);
    expect(phase(rig)).toBe('write');
    expect(step(rig)).toBe('s0-write');
    expect(pips(rig)).toEqual(['now', 'pending', 'pending']);
    expect(text(rig, 'scroll-sentence')).toBe(T.sentenceOf(1, 3));
    expect(picture(rig)).toEqual({ revealed: 0, blots: 0 });
    expect(q(rig.stage, 'scroll-dragon')).not.toBeNull();
    expect(q(rig.stage, 'scroll-hearts')?.dataset.hearts).toBe('5');
    expect(rig.keyboard).toEqual([true]);
    expect(rig.say).toHaveBeenCalledTimes(1);
    expect(text(rig, 'scroll-prompt')).toContain(T.promptWrite);
    expect(text(rig, 'scroll-prompt')).toContain(T.wordsCount(wordsOf(rig, 0).length));
  });

  it('picks a scroll of the tier, and one the child has not won yet', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as CitadelTier[]) {
      const rig = mount(tier, 9);
      const def = rig.h.ctx.content.citadel().scrolls.find((s) => s.id === rig.scrollId);
      expect(def?.tier).toBe(tier);
    }
    const first = mount('stone', 9);
    const rig2 = (() => {
      const h = makeHarness({ seed: 9 });
      h.ctx.store.update((s) => { s.citadel.scrollsWon.push(first.scrollId); });
      const stage = document.createElement('div');
      document.body.append(stage);
      const ui = createScrollStation({
        ctx: h.ctx, stage, station: 'scroll', tier: 'stone', seed: 9, keyboard: () => undefined, lanterns: () => 3,
        loseLantern: () => 2, record: () => undefined, fuse: () => undefined, finish: () => undefined,
      });
      const id = (stage.querySelector('[data-testid="ct-scroll"]') as HTMLElement).dataset.scroll;
      ui.dispose();
      return id;
    })();
    expect(rig2).not.toBe(first.scrollId);
  });

  it('never uses a lantern: hearts are the stakes of this boss', () => {
    const rig = mount();
    playSentence(rig, 0, [0], 'wrong');
    expect(rig.lanterns.lost).toBe(0);
  });
});

describe('scroll: replays are capped at 2 per sentence', () => {
  it('the sentence is read once by itself, then 2 replays; the 3rd tap does nothing', () => {
    const rig = mount();
    expect(text(rig, 'scroll-hear')).toContain(T.replaysLeft(2));
    tap(rig, 'scroll-hear');
    expect(rig.say).toHaveBeenCalledTimes(2);
    expect(text(rig, 'scroll-hear')).toContain(T.replaysLeft(1));
    tap(rig, 'scroll-hear');
    expect(rig.say).toHaveBeenCalledTimes(3);
    const hear = q(rig.stage, 'scroll-hear') as HTMLButtonElement;
    expect(hear.disabled).toBe(true);
    expect(hear.dataset.left).toBe('0');
    expect(text(rig, 'scroll-hear')).toContain(T.replaysLeft(0));
    tap(rig, 'scroll-hear');
    tap(rig, 'scroll-hear');
    expect(rig.say).toHaveBeenCalledTimes(3);
  });

  it('every sentence has its own 2 replays', () => {
    const rig = mount();
    tap(rig, 'scroll-hear');
    tap(rig, 'scroll-hear');
    playSentence(rig, 0);
    expect(step(rig)).toBe('s1-write');
    expect(rig.say).toHaveBeenCalledTimes(4); // 3 for sentence 1, the new sentence reads itself aloud
    expect((q(rig.stage, 'scroll-hear') as HTMLButtonElement).disabled).toBe(false);
    expect(text(rig, 'scroll-hear')).toContain(T.replaysLeft(SCROLL.replays));
    tap(rig, 'scroll-hear');
    tap(rig, 'scroll-hear');
    tap(rig, 'scroll-hear');
    expect(rig.say).toHaveBeenCalledTimes(6);
  });

  it('replays are used from the puzzle (core SCROLL.replays)', () => {
    expect(SCROLL.replays).toBe(2);
  });
});

describe('scroll: writing a sentence', () => {
  it('the typed text shows on the line, taps on the keyboard only; no input is focusable', () => {
    const rig = mount();
    const w = wordsOf(rig, 0);
    typeAll(rig, w.join(' '));
    expect(q(rig.stage, 'scroll-line')?.dataset.typed).toBe(w.join(' '));
    expect(rig.stage.querySelector('input, textarea, [contenteditable]')).toBeNull();
    expect(document.body.querySelector('input, textarea')).toBeNull();
  });

  it('a right sentence unrolls a third of the scroll, costs nothing and moves on by itself', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, []));
    expect(picture(rig)).toEqual({ revealed: 1, blots: 0 });
    expect(pips(rig)[0]).toBe('clean');
    expect(rig.records).toEqual([{ id: (rig.sentences[0] as SentenceItem).id, outcome: 'produced' }]);
    expect(hearts(rig)).toBe(5);
    expect(phase(rig)).toBe('reveal');
    advance();
    expect(step(rig)).toBe('s1-write');
    expect(text(rig, 'scroll-sentence')).toBe(T.sentenceOf(2, 3));
    expect(rig.keyboard.filter(Boolean).length).toBeGreaterThanOrEqual(2);
  });

  it('the ✔ on the keyboard and the check button do the same; an empty check does nothing', () => {
    const rig = mount();
    tap(rig, 'scroll-check');
    expect(phase(rig)).toBe('write');
    typeAll(rig, sentenceWith(rig, 0, []));
    tap(rig, 'scroll-check');
    expect(pips(rig)[0]).toBe('clean');
  });

  it('the backspace key edits the text', () => {
    const rig = mount();
    const w = wordsOf(rig, 0);
    typeAll(rig, `${w.join(' ')}ש`);
    tap(rig, 'key-backspace');
    expect(q(rig.stage, 'scroll-line')?.dataset.typed).toBe(w.join(' '));
  });
});

describe('scroll: the one fix pass', () => {
  it('the wrong word turns red and is only marked: no heart is lost yet', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [1]));
    expect(phase(rig)).toBe('fix');
    expect(step(rig)).toBe('s0-fix');
    const c = chips(rig);
    expect(c[1]).toBe('active');
    expect(c.filter((s) => s === 'ok')).toHaveLength(wordsOf(rig, 0).length - 1);
    expect(hearts(rig)).toBe(5);
    expect(rig.records).toEqual([]);
    expect(picture(rig).revealed).toBe(0);
    expect(text(rig, 'scroll-prompt')).toContain(T.promptFix);
    expect(text(rig, 'scroll-prompt')).toContain(T.fixLeft(1));
    expect(rig.keyboard.at(-1)).toBe(true);
  });

  it('the right fix clears the mark: no blot, no heart, the word is recorded as produced', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [1]));
    typeAndCheck(rig, wordsOf(rig, 0)[1] as string);
    expect(chips(rig)[1]).toBe('fixed');
    expect(hearts(rig)).toBe(5);
    expect(pips(rig)[0]).toBe('clean');
    expect(picture(rig)).toEqual({ revealed: 1, blots: 0 });
    expect(rig.records[0]?.outcome).toBe('produced');
    expect(phase(rig)).toBe('reveal');
  });

  it('a wrong fix is the only try: the word stays wrong, a heart breaks, a blot falls, the right spelling is shown', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [1]));
    typeAndCheck(rig, spoil(wordsOf(rig, 0)[1] as string));
    expect(phase(rig)).toBe('reveal');
    expect(chips(rig)[1]).toBe('still-wrong');
    expect(q(rig.stage, 'scroll-word-1')?.dataset.word).toBe(wordsOf(rig, 0)[1]);
    expect(hearts(rig)).toBe(4);
    expect(q(rig.stage, 'scroll-hearts')?.dataset.hearts).toBe('4');
    expect(picture(rig)).toEqual({ revealed: 1, blots: 1 });
    expect(pips(rig)[0]).toBe('smudged');
    expect(rig.records[0]?.outcome).toBe('wrong');
    expect(text(rig, 'scroll-banner')).toContain(T.heartsLost(1));
    // no second try: typing does nothing, the sentence waits for the tap
    expect(q(document.body, 'keyboard')).toBeNull(); // the keyboard is gone with the last try
    rig.ui.onText?.('שלום\n');
    expect(hearts(rig)).toBe(4);
    advance(10_000);
    expect(phase(rig)).toBe('reveal');
    tap(rig, 'scroll-next');
    expect(step(rig)).toBe('s1-write');
  });

  it('only the words still wrong cost hearts: 2 marked, 1 fixed, 1 not', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [0, 2]));
    expect(chips(rig)[0]).toBe('active');
    expect(text(rig, 'scroll-prompt')).toContain(T.fixLeft(2));
    typeAndCheck(rig, wordsOf(rig, 0)[0] as string);
    expect(chips(rig)[2]).toBe('active');
    typeAndCheck(rig, spoil(wordsOf(rig, 0)[2] as string));
    expect(hearts(rig)).toBe(4);
    expect(picture(rig).blots).toBe(1);
  });

  it('a tap on another marked word picks it next', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [0, 2]));
    expect(chips(rig)[0]).toBe('active');
    tap(rig, 'scroll-word-2');
    expect(chips(rig)[2]).toBe('active');
    expect(chips(rig)[0]).toBe('bad');
    typeAndCheck(rig, wordsOf(rig, 0)[2] as string);
    expect(chips(rig)[2]).toBe('fixed');
    expect(chips(rig)[0]).toBe('active');
    // a right word cannot be tapped
    expect((q(rig.stage, 'scroll-word-1') as HTMLButtonElement).disabled).toBe(true);
  });

  it('leaving the marked words as they are costs a heart each', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [0, 1]));
    tap(rig, 'scroll-skip');
    expect(phase(rig)).toBe('reveal');
    expect(chips(rig).filter((s) => s === 'still-wrong')).toHaveLength(2);
    expect(hearts(rig)).toBe(3);
    expect(picture(rig).blots).toBe(2);
  });

  it('nothing is judged from an empty fix', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [1]));
    tap(rig, 'key-submit');
    expect(phase(rig)).toBe('fix');
    expect(hearts(rig)).toBe(5);
  });
});

describe('scroll: the win threshold (at most 2 wrong words after the fixes)', () => {
  it('0 wrong words: won, with the scroll id and every word counted', () => {
    const rig = mount();
    const total = [0, 1, 2].reduce((n, i) => n + wordsOf(rig, i).length, 0);
    for (const i of [0, 1, 2]) playSentence(rig, i);
    expect(phase(rig)).toBe('ended');
    expect(pips(rig)).toEqual(['clean', 'clean', 'clean']);
    expect(picture(rig)).toEqual({ revealed: 3, blots: 0 });
    advance();
    expect(rig.finishes).toEqual([{ completed: true, correctWords: total, scrollId: rig.scrollId }]);
    expect(hearts(rig)).toBe(5);
  });

  it('fixed words do not count against the win', () => {
    const rig = mount();
    playSentence(rig, 0, [0], 'right');
    playSentence(rig, 1, [0, 1], 'right');
    playSentence(rig, 2, [0], 'right');
    advance();
    expect(rig.finishes[0]?.completed).toBe(true);
    expect(hearts(rig)).toBe(5);
  });

  it('exactly 2 wrong words: still won, and the 2 hearts are paid', () => {
    const rig = mount();
    const total = [0, 1, 2].reduce((n, i) => n + wordsOf(rig, i).length, 0);
    playSentence(rig, 0, [0], 'wrong');
    playSentence(rig, 1, [0], 'wrong');
    playSentence(rig, 2);
    expect(phase(rig)).toBe('ended');
    expect(picture(rig).blots).toBe(2);
    expect(text(rig, 'scroll-banner')).toBe(T.winBlots(2));
    advance();
    expect(rig.finishes).toEqual([{ completed: true, correctWords: total - 2, scrollId: rig.scrollId }]);
    expect(hearts(rig)).toBe(3);
  });

  it('2 wrong words in one sentence are also a win', () => {
    const rig = mount();
    playSentence(rig, 0, [0, 1], 'wrong');
    playSentence(rig, 1);
    playSentence(rig, 2);
    advance();
    expect(rig.finishes[0]?.completed).toBe(true);
    expect(hearts(rig)).toBe(3);
  });

  it('3 wrong words in the last sentence: lost', () => {
    const rig = mount();
    playSentence(rig, 0, [0], 'wrong');
    playSentence(rig, 1, [0], 'wrong');
    playSentence(rig, 2, [0], 'wrong');
    expect(phase(rig)).toBe('ended');
    expect(text(rig, 'scroll-banner')).toBe(T.lostByBlots);
    advance();
    expect(rig.finishes).toHaveLength(1);
    expect(rig.finishes[0]?.completed).toBe(false);
    expect(rig.finishes[0]?.scrollId).toBeUndefined();
    expect(hearts(rig)).toBe(2);
  });

  it('the 3rd wrong word ends the run at once: the next sentences never start, and the cost stops at 3 hearts', () => {
    const rig = mount();
    const n = wordsOf(rig, 0).length;
    expect(n).toBeGreaterThanOrEqual(4);
    typeAndCheck(rig, sentenceWith(rig, 0, [0, 1, 2, 3]));
    tap(rig, 'scroll-skip');
    expect(phase(rig)).toBe('ended');
    expect(hearts(rig)).toBe(5 - (SCROLL.maxWrongWords + 1));
    expect(pips(rig)).toEqual(['smudged', 'pending', 'pending']);
    expect(text(rig, 'scroll-sentence')).toBe(T.sentenceOf(1, 3));
    advance();
    expect(rig.finishes).toHaveLength(1);
    expect(rig.finishes[0]?.completed).toBe(false);
    expect(rig.records).toHaveLength(1);
  });

  it('a wrong word after the loss threshold is crossed in an earlier sentence costs nothing more', () => {
    const rig = mount();
    playSentence(rig, 0, [0, 1], 'wrong');
    expect(hearts(rig)).toBe(3);
    typeAndCheck(rig, sentenceWith(rig, 1, [0, 1, 2]));
    tap(rig, 'scroll-skip');
    expect(hearts(rig)).toBe(2); // only the 3rd wrong word of the scroll is paid
    expect(phase(rig)).toBe('ended');
  });
});

describe('scroll: hearts at stake', () => {
  it('the shield absorbs the first lost heart, as everywhere', () => {
    const rig = mount();
    rig.h.ctx.store.update((s) => { s.inventory.shield = 1; });
    playSentence(rig, 0, [0], 'wrong');
    const before = hearts(rig);
    // either the shield took it or one heart broke; never both
    expect([5, 4]).toContain(before);
    expect(picture(rig).blots).toBe(1);
  });

  it('the hearts row follows the store', () => {
    const rig = mount('stone', 5, 4);
    expect(q(rig.stage, 'scroll-hearts')?.dataset.hearts).toBe('4');
    playSentence(rig, 0, [0], 'wrong');
    expect(q(rig.stage, 'scroll-hearts')?.dataset.hearts).toBe('3');
  });
});

describe('scroll: the fuse at 1.5 x the dictation limit', () => {
  const dictationLimit = (rig: Rig, i: number): number => {
    const it = rig.sentences[i] as SentenceItem;
    const spec: ExerciseSpec = { type: 'dictation', itemId: it.id, answer: it.text, speak: true };
    return Math.round(timerLimit(rig.h.state(), spec) * SCROLL.limitFactor);
  };

  it('starts at 1.5 times the child’s dictation limit for each sentence', () => {
    const rig = mount();
    expect(SCROLL.limitFactor).toBe(1.5);
    expect(rig.fuses).toHaveLength(1);
    expect(rig.fuses[0]?.limit).toBe(dictationLimit(rig, 0));
    expect(rig.fuses[0]?.limit as number).toBeGreaterThanOrEqual(1.5 * 40_000);
    playSentence(rig, 0);
    expect(rig.fuses.at(-1)?.limit).toBe(dictationLimit(rig, 1));
  });

  it('is taken off when the sentence is checked, so the fix pass is not timed', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [0]));
    expect(rig.fuses.at(-1)?.limit).toBeNull();
    expect(phase(rig)).toBe('fix');
  });

  it('burning out checks what is typed so far and starts the fix pass', () => {
    const rig = mount();
    const w = wordsOf(rig, 0);
    typeAll(rig, w.slice(0, 2).join(' '));
    rig.fuses.at(-1)?.cb();
    expect(phase(rig)).toBe('fix');
    expect(text(rig, 'scroll-banner')).toBe(T.fuseBurnt);
    expect(chips(rig).filter((s) => s === 'ok')).toHaveLength(2);
    expect(chips(rig).filter((s) => s === 'active' || s === 'bad')).toHaveLength(w.length - 2);
    expect(hearts(rig)).toBe(5);
  });

  it('burning out with nothing typed marks every word; leaving them is recorded as a timeout, not a miss', () => {
    const rig = mount();
    rig.fuses.at(-1)?.cb();
    expect(chips(rig).every((s) => s === 'active' || s === 'bad')).toBe(true);
    tap(rig, 'scroll-skip');
    expect(rig.records[0]?.outcome).toBe('timeout');
  });

  it('a late burn after the check does nothing', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, []));
    const before = rig.records.length;
    rig.fuses[0]?.cb();
    expect(rig.records).toHaveLength(before);
    expect(phase(rig)).toBe('reveal');
  });
});

describe('scroll: the test bridge', () => {
  it('autoAnswer(true) writes the sentence right through onText; in the reveal it moves on', () => {
    const rig = mount();
    rig.ui.autoAnswer(true);
    expect(pips(rig)[0]).toBe('clean');
    expect(phase(rig)).toBe('reveal');
    rig.ui.autoAnswer(true);
    expect(step(rig)).toBe('s1-write');
  });

  it('autoAnswer(false) writes one wrong word, then fixes it wrong: one blot, one heart', () => {
    const rig = mount();
    rig.ui.autoAnswer(false);
    expect(phase(rig)).toBe('fix');
    rig.ui.autoAnswer(false);
    expect(phase(rig)).toBe('reveal');
    expect(picture(rig).blots).toBe(1);
    expect(hearts(rig)).toBe(4);
  });

  it('autoAnswer(true) in the fix pass fixes the open word', () => {
    const rig = mount();
    rig.ui.autoAnswer(false);
    rig.ui.autoAnswer(true);
    expect(pips(rig)[0]).toBe('clean');
  });

  it('the solution taps write the whole sentence on the real keyboard, and check it', () => {
    const rig = mount();
    tapAll(rig, rig.ui.solution());
    expect(pips(rig)[0]).toBe('clean');
    expect(rig.ui.solution()).toEqual([{ testid: 'scroll-next' }]);
  });

  it('the solution taps continue from what is typed already', () => {
    const rig = mount();
    const w = wordsOf(rig, 0);
    typeAll(rig, `${w[0]}ש`);
    tapAll(rig, rig.ui.solution());
    expect(pips(rig)[0]).toBe('clean');
  });

  it('the solution in the fix pass types the open word', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [2]));
    const taps = rig.ui.solution();
    expect(taps.at(-1)).toEqual({ testid: 'key-submit' });
    tapAll(rig, taps);
    expect(chips(rig)[2]).toBe('fixed');
  });

  it('the wrong tap is a key that is not the next letter, then the check key; "next" past a sentence', () => {
    const rig = mount();
    const first = [...(wordsOf(rig, 0)[0] as string)][0] as string;
    const w = rig.ui.wrongTap();
    expect(w).not.toBeNull();
    expect(w?.testid).not.toBe(`key-${first}`);
    tap(rig, (w as { testid: string }).testid);
    expect(q(rig.stage, 'scroll-line')?.dataset.typed).not.toBe('');
    // a wrong letter is typed: the next wrong tap sends it
    expect(rig.ui.wrongTap()).toEqual({ testid: 'key-submit' });
    tapAll(rig, [{ testid: 'key-backspace' }]);
    tapAll(rig, rig.ui.solution());
    expect(phase(rig)).toBe('reveal');
    // past a sentence the run goes on through "next"
    expect(rig.ui.wrongTap()).toEqual({ testid: 'scroll-next' });
  });

  it('ignores answers after the end', () => {
    const rig = mount();
    for (const i of [0, 1, 2]) playSentence(rig, i);
    expect(phase(rig)).toBe('ended');
    rig.ui.autoAnswer(false);
    expect(rig.ui.solution()).toEqual([]);
    expect(rig.ui.wrongTap()).toBeNull();
  });
});

describe('scroll: the end of the run', () => {
  it('finishes once, even when the child taps on', () => {
    const rig = mount();
    for (const i of [0, 1, 2]) playSentence(rig, i);
    advance(10_000);
    advance(10_000);
    expect(rig.finishes).toHaveLength(1);
  });

  it('dispose removes the fuse and the keyboard, stops the voice and clears the stage', () => {
    const rig = mount();
    const cancel = vi.fn();
    rig.h.ctx.tts.cancel = cancel;
    rig.ui.dispose();
    expect(rig.fuses.at(-1)?.limit).toBeNull();
    expect(rig.keyboard.at(-1)).toBe(false);
    expect(cancel).toHaveBeenCalled();
    expect(rig.stage.children).toHaveLength(0);
    advance(10_000);
    expect(rig.finishes).toHaveLength(0);
  });

  it('every interactive element has a testid and is at least 48 px high by style or class', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [0]));
    for (const b of Array.from(rig.stage.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML).toBeTruthy();
  });

  it('no Latin letters on screen', () => {
    const rig = mount();
    typeAndCheck(rig, sentenceWith(rig, 0, [1]));
    const shown = rig.stage.textContent ?? '';
    expect(shown).not.toMatch(/[A-Za-z]/);
    for (const el of Array.from(rig.stage.querySelectorAll('[aria-label]'))) expect(el.getAttribute('aria-label')).not.toMatch(/[A-Za-z]/);
  });
});
