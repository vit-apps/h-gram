/**
 * מגילת הסיפור: the citadel station scroll, the citadel's boss (spelling-advanced-gameplay §3.6; plan 2026-12-23 §C,
 * task U-SCROLL).
 *
 * An ancient scroll guarded by the ink dragon. The child writes a story of 3 connected sentences, one at a time:
 * - the sentence is read aloud once by itself, and can be replayed twice (SCROLL.replays, per sentence). The fuse
 *   burns at 1.5 × the child's dictation limit (env.fuse; it obeys settings.timers). When it burns out, what is typed
 *   so far is checked as it stands. Typing uses the in-game Hebrew keyboard only (the host routes the text into
 *   onText; the ✔ key arrives as a trailing newline, and there is also a "check" button on the stage);
 * - the check is word by word (core diffWords): the wrong words turn red, and the child gets ONE fix pass, a
 *   proofreading step: the marked words one at a time, one try per word, tapping a marked word picks which comes next;
 * - only words still wrong after the fix pass count as misses. Each costs a HEART (the one place in the citadel
 *   where hearts are at stake; the shield absorbs the first, as everywhere) and drops an ink blot on the scroll. The
 *   cost is capped at SCROLL.maxWrongWords + 1 hearts per scroll: from the 3rd wrong word the scroll is lost anyway,
 *   so a bad first sentence can never empty the child's hearts;
 * - every sentence unrolls a third of the scroll and reveals a block picture (drawn here from a tiny pixel map, one
 *   per ScrollDef.picture key). Blots darken the third where they fell. The scroll is won with at most 2 wrong words
 *   in total (core scrollWon); the run ends at once when the 3rd wrong word is known (the dragon keeps the scroll).
 *
 * Lanterns are not used here (hearts are the stakes of this boss), so the run always settles as 3 lanterns left.
 */
import { bossPortraitSvg } from '../../../art/ui';
import { buildScroll, SCROLL, scrollWon } from '../../../core/citadel/scroll';
import { diffWords, letters, matchesItem, normalizeWord, words } from '../../../core/hebrew';
import { createRng } from '../../../core/rng';
import { timerLimit } from '../../../core/timer';
import type { ExerciseSpec, ScrollDef, ScrollPuzzle, SentenceItem } from '../../../core/types';
import { CITADEL_SCROLL as T } from '../../../i18n/citadel/scroll';
import { burstFrom, confettiRain, floatWord, PARTICLE_PALETTES } from '../../components/feedback';
import { createHearts } from '../../components/hearts';
import { h, markup, prefersReducedMotion, pulse } from '../../dom';
import { loseHeartNow } from '../../flow';
import type { StationEnv, StationFactory, StationTap, StationUi } from './station-api';
import './scroll.css';

// ───────────── the pictures ─────────────

/** Cells of a picture: 18 x 9 pixels, 6 columns per third of the scroll. */
export const PIC = { cols: 18, rows: 9, third: 6 } as const;

const PALETTE: Readonly<Record<string, string>> = {
  '.': '#8fd3ff', Y: '#ffd24a', y: '#e8cf86', g: '#5cb85c', G: '#3a8a3a', r: '#d9433b', R: '#8f2a24', b: '#3b6fd9',
  B: '#25509a', n: '#8a5a2b', N: '#54331a', k: '#2b2b33', w: '#f4f4f4', l: '#b8bac2', e: '#5b5d66', o: '#f39a2d',
  p: '#f08fb5',
};

/** The block pictures, by ScrollDef.picture. Every row is 18 cells; '.' is the sky. */
export const SCROLL_PICTURES: Readonly<Record<string, readonly string[]>> = {
  sandcastle: [
    '..YY..............', '..YY.......r......', '...........n......', '......y.y.y.y.....', '......yyyyyyy.....',
    '......yynnnyy.....', 'BBBBByyyyyyyyBBBBB', 'bBbBbyyyyyyyybBbBb', 'yyyyyyyyyyyyyyyyyy',
  ],
  notebook: [
    '..................', '...bbbbbbbbbbbb...', '...bwwwwwwwwwwb...', '...bwkkkkkkkkwb...', '...bwwwwwwwwwwb.oY',
    '...bwkkkkkkwwwb.oY', '...bwwwwwwwwwwb.oY', '...bbbbbbbbbbbb.kk', 'nnnnnnnnnnnnnnnnnn',
  ],
  puppy: [
    '..YY..............', '..YY..............', '......nn....nn....', '......nnnnnnnn....', '......nkwnnwkn....',
    '......nnnNNnnn....', '......nnnrrnnn....', 'ggggggnnnnnnnngggg', 'gGgGgGgGgGgGgGgGgG',
  ],
  garden: [
    '..YY..............', '..YY.......r...p..', '..........rrr.ppp.', '....r......r...p..', '...rrr..p......g.p',
    '....r..ppp..r..g..', 'gggGggggpggGrrGgg.', 'gGgGgGgGgGgGgGgGgG', 'nnnnnnnnnnnnnnnnnn',
  ],
  cake: [
    '..................', '......Y...Y...Y...', '......o...o...o...', '....pppppppppppp..', '....wwwwwwwwwwww..',
    '....rrrrrrrrrrrr..', '....wwwwwwwwwwww..', '...rrrrrrrrrrrrrr.', 'nnnnnnnnnnnnnnnnnn',
  ],
  football: [
    '...Y..............', '..YYY.........w...', '...Y........wwwww.', '..............w...', '....wkw.....w.....',
    '...wkkkw....w.....', '....wkw...........', 'GgGgGgGgGgGgGgGgGg', 'gGgGgGgGgGgGgGgGgG',
  ],
  bookshelf: [
    'nnnnnnnnnnnnnnnnnn', 'nrbgrbwrgbrNbgrbnn', 'nrbgrbwrgbrNbgrbnn', 'nnnnnnnnnnnnnnnnnn', 'nobYbrgbwrbgoYbrnn',
    'nobYbrgbwrbgoYbrnn', 'nnnnnnnnnnnnnnnnnn', 'nggbrwoYbgrbwgbrnn', 'nnnnnnnnnnnnnnnnnn',
  ],
  umbrella: [
    '....rrrrrrrr......', '..rrwwrrwwrrrr....', '.rrwwwrrwwwrrrr...', 'rrrrrrrrrrrrrrrr..', '........n.........',
    '........n......b..', '........n.....bbb.', '..bbbbbbn.bb..bbb.', 'bBbBbBbBbBbBbBbBbB',
  ],
  stage: [
    'RRRR..........RRRR', 'RRRR..........RRRR', 'RRR....YYYY....RRR', 'RR.....YYYY.....RR', 'R.......kk.......R',
    '........rr........', '......rrrrrr......', 'nnnnnnnnnnnnnnnnnn', 'NNNNNNNNNNNNNNNNNN',
  ],
  bicycle: [
    '..YY..............', '..YY..............', '..............n...', '.........nnnnnnn..', '.......n..n...n...',
    '..kkk..n.n....kkk.', '.k...k.nnn...k...k', '.k...knnnnnnnk...k', 'ggkkkggggggggkkkgg',
  ],
  volcano: [
    '..........r.o.....', '.........ororo....', '...ll.....oro.....', '..llll...eeeee....', '.........eeeee....',
    '........eNeeeNe...', '.......eeNeeeNee..', '......eeeeeeeeeee.', 'gggggggggggggggggg',
  ],
  house: [
    '..YY..............', '..YY.....RR.......', '........RRRR......', '.......RRRRRR.....', '......RRRRRRRR....',
    '......wwwwwwww....', '......wbbwwnnw....', '......wbbwwnnw....', 'gggggggggggggggggg',
  ],
};

/** The picture of a scroll the art key of which is unknown: a sun over grass. */
const FALLBACK_PICTURE: readonly string[] = [
  '..YY..............', '..YY..............', '..................', '..................', '..................',
  '..................', '..................', 'gggggggggggggggggg', 'gGgGgGgGgGgGgGgGgG',
];

/** Merged horizontal runs of one third of a picture as SVG rects. */
function thirdRects(rows: readonly string[], third: number): string {
  const from = third * PIC.third;
  let out = '';
  rows.forEach((row, y) => {
    let x = from;
    while (x < from + PIC.third) {
      const ch = row[x] ?? '.';
      let end = x + 1;
      while (end < from + PIC.third && (row[end] ?? '.') === ch) end += 1;
      out += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${PALETTE[ch] ?? PALETTE['.']}"/>`;
      x = end;
    }
  });
  return out;
}

/** Where blot `k` of a third falls (cell units, relative to the third): spread out, never on top of each other. */
function blotSpot(k: number): { x: number; y: number } {
  return { x: 0.6 + ((k * 2.3) % 3.6), y: 1.2 + ((k * 3.1) % 5) };
}

/**
 * The scroll picture as SVG. `revealed[s]` and `blots[s]` are per SENTENCE s; sentence s unrolls the third `2 - s`
 * of the picture (the story reads right to left, so the first sentence opens the right-hand third). A closed third
 * is plain parchment. `fresh` is the sentence that unrolled just now (it gets the unroll animation class).
 */
export function scrollPictureSvg(key: string, revealed: readonly boolean[], blots: readonly number[], fresh = -1): string {
  const rows = SCROLL_PICTURES[key] ?? FALLBACK_PICTURE;
  let body = '';
  for (let s = 0; s < 3; s += 1) {
    const t = 2 - s;
    if (revealed[s]) {
      let ink = '';
      for (let k = 0; k < (blots[s] ?? 0); k += 1) {
        const p = blotSpot(k);
        const x = t * PIC.third + p.x;
        ink += `<rect class="sc-blot" x="${x.toFixed(2)}" y="${p.y.toFixed(2)}" width="1.6" height="1.3" fill="#171226"/>`
          + `<rect class="sc-blot" x="${(x + 0.4).toFixed(2)}" y="${(p.y - 0.5).toFixed(2)}" width="0.8" height="2.3" fill="#171226"/>`;
      }
      body += `<g class="sc-third${s === fresh ? ' is-new' : ''}" data-third="${t}">${thirdRects(rows, t)}${ink}</g>`;
    } else {
      const x = t * PIC.third;
      body += `<g class="sc-closed" data-third="${t}"><rect x="${x}" y="0" width="${PIC.third}" height="${PIC.rows}" fill="#d9c18a"/>`
        + `<rect x="${x + 1}" y="2" width="${PIC.third - 2}" height="0.5" fill="#b89f6a"/>`
        + `<rect x="${x + 1}" y="4" width="${PIC.third - 3}" height="0.5" fill="#b89f6a"/>`
        + `<rect x="${x + 1}" y="6" width="${PIC.third - 2}" height="0.5" fill="#b89f6a"/></g>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PIC.cols} ${PIC.rows}" shape-rendering="crispEdges" `
    + `aria-hidden="true" focusable="false">${body}</svg>`;
}

// ───────────── the check (pure) ─────────────

/** One word of the sentence as the child sees it in the check. */
export interface WordMark {
  /** The right spelling (normalized: no nikud, no punctuation). */
  word: string;
  /** What the child wrote at this place (null: nothing). */
  got: string | null;
  ok: boolean;
}

/**
 * Word by word check of the typed sentence against the item (core diffWords; matchesItem accepts the item's variants
 * as a whole). Nothing typed marks every word.
 */
export function markWords(item: Pick<SentenceItem, 'text' | 'variants'>, typed: string): WordMark[] {
  const exp = words(item.text);
  const got = words(typed);
  if (matchesItem(typed, item)) return exp.map((word) => ({ word, got: word, ok: true }));
  const bad = new Set(diffWords(item.text, typed));
  return exp.map((word, i) => {
    if (!bad.has(i)) return { word, got: word, ok: true };
    // the words line up one to one only when the child wrote as many words as there are; else no word is "theirs" here
    const attempt = got.length === exp.length ? got[i] ?? null : null;
    return { word, got: attempt === word ? null : attempt, ok: false };
  });
}

/** Hearts a sentence costs: one per word still wrong after the fix, capped so the whole scroll costs at most max + 1. */
export function heartCost(wrongBefore: number, wrongNow: number): number {
  return Math.max(0, Math.min(wrongNow, SCROLL.maxWrongWords + 1 - wrongBefore));
}

/** The wrong spelling a test hook types: the last letter of the word swapped for another one. */
export function spoil(word: string): string {
  const ls = letters(word);
  if (ls.length === 0) return 'ש';
  const last = ls[ls.length - 1] as string;
  ls[ls.length - 1] = last === 'ש' ? 'ת' : 'ש';
  return ls.join('');
}

// ───────────── the station ─────────────

/** How long results stay before the run moves on, in ms. A sentence with blots waits for the child's tap. */
const PAUSE = { clean: 1700, end: 2400 } as const;
/** Longest text the child can type for one sentence. */
const MAX_TYPED = 160;
const MAX_WORD = 24;

type Phase = 'write' | 'fix' | 'reveal' | 'ended';
type ChipState = 'ok' | 'bad' | 'fixed' | 'still-wrong';
interface Chip { word: string; attempt: string | null; state: ChipState }

/** Which scroll: of this tier, one the child has not won yet if there is one; the seed picks among them. */
function pickScroll(env: StationEnv): ScrollDef | null {
  const all = env.ctx.content.citadel().scrolls.filter((s) => s.tier === env.tier);
  if (all.length === 0) return null;
  const won = new Set(env.ctx.store.get().citadel.scrollsWon);
  const fresh = all.filter((s) => !won.has(s.id));
  const pool = fresh.length > 0 ? fresh : all;
  return pool[Math.floor(createRng(env.seed).next() * pool.length)] as ScrollDef;
}

export const createScrollStation: StationFactory = (env): StationUi => {
  const { ctx } = env;
  const scroll = pickScroll(env);
  const puzzle: ScrollPuzzle | null = scroll ? buildScroll(scroll, env.tier, createRng(env.seed)) : null;
  const items: SentenceItem[] = [];
  for (const id of puzzle?.sentenceIds ?? []) {
    const it = ctx.content.get(id);
    if (it && it.kind === 'sentence') items.push(it);
  }
  const total = items.length;

  let alive = true;
  let phase: Phase = 'write';
  let idx = -1;
  let typed = '';
  let typedWord = '';
  let burnt = false;
  let replays = 0;
  let chips: Chip[] = [];
  let pending: number[] = [];
  let active = -1;
  let wrongTotal = 0;
  let correctWords = 0;
  let lastLine = -1;
  const sentenceBlots: number[] = [];
  const revealed: boolean[] = [false, false, false];
  const blots: number[] = [0, 0, 0];
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const later = (fn: () => void, ms: number): void => {
    const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, prefersReducedMotion() ? Math.min(ms, 400) : ms);
    timers.add(t);
  };
  const clearTimers = (): void => { for (const t of timers) clearTimeout(t); timers.clear(); };

  // ───────────── DOM ─────────────

  const pictureEl = h('div', { class: 'sc-picture', testid: 'scroll-picture', role: 'img', 'data-revealed': '0', 'data-blots': '0' });
  const dragonEl = h('div', { class: 'sc-dragon', testid: 'scroll-dragon', role: 'img', 'aria-label': T.dragonLabel, 'data-mood': 'idle' },
    markup(bossPortraitSvg('ink-dragon'), 'sc-dragon-art'));
  const hearts = createHearts(ctx.store.get().hearts, { testid: 'scroll-hearts' });
  hearts.el.classList.add('sc-hearts');
  const pips = Array.from({ length: Math.max(total, 1) }, (_, i) =>
    h('span', { class: 'sc-pip', testid: `scroll-pip-${i}`, 'data-state': 'pending', role: 'img', 'aria-label': T.pips.pending }));
  const sentenceLabel = h('span', { class: 'sc-count', testid: 'scroll-sentence' });
  const side = h('div', { class: 'sc-side' }, dragonEl, hearts.el);
  const top = h('div', { class: 'sc-top' }, pictureEl, side);
  const status = h('div', { class: 'sc-status' }, sentenceLabel, h('div', { class: 'sc-pips' }, pips));
  const prompt = h('p', { class: 'sc-prompt', testid: 'scroll-prompt' });
  const lineEl = h('div', { class: 'sc-line', testid: 'scroll-line', role: 'group', 'aria-label': T.lineLabel });
  const wordsEl = h('div', { class: 'sc-words', testid: 'scroll-words', role: 'group', 'aria-label': T.wordsLabel });
  const banner = h('div', { class: 'sc-banner', testid: 'scroll-banner', role: 'status', 'aria-live': 'polite' });
  const hearBtn = h('button', {
    type: 'button', class: 'sc-btn sc-hear', testid: 'scroll-hear', 'aria-label': T.hearAria, 'data-left': '0',
    onclick: () => hear(),
  }, h('span', { class: 'sc-btn-ico', 'aria-hidden': 'true' }, '🔊'), h('span', { class: 'sc-hear-text' }));
  const checkBtn = h('button', {
    type: 'button', class: 'sc-btn sc-check', testid: 'scroll-check', 'aria-label': T.check, onclick: () => { ctx.audio.sfx('tap'); submitWrite(false); },
  }, T.check);
  const skipBtn = h('button', {
    type: 'button', class: 'sc-btn sc-skip', testid: 'scroll-skip', 'aria-label': T.skipFix, onclick: () => { ctx.audio.sfx('tap'); skipFix(); },
  }, T.skipFix);
  const nextBtn = h('button', {
    type: 'button', class: 'sc-btn sc-next', testid: 'scroll-next', 'aria-label': T.next, onclick: () => { ctx.audio.sfx('tap'); next(); },
  }, T.next);
  const actions = h('div', { class: 'sc-actions' }, hearBtn, checkBtn, skipBtn, nextBtn);
  const root = h('div', {
    class: 'ct-scroll', testid: 'ct-scroll', 'data-tier': env.tier, 'data-phase': phase, 'data-step': 'start',
    'data-scroll': scroll?.id ?? '',
  }, top, status, prompt, lineEl, wordsEl, banner, actions);
  env.stage.replaceChildren(root);

  // ───────────── helpers ─────────────

  const item = (): SentenceItem => items[idx] as SentenceItem;

  function speak(): void {
    try { void Promise.resolve(ctx.tts.sayItem(item())).catch(() => undefined); } catch { /* speech is optional */ }
  }

  function hear(): void {
    if (replays <= 0 || (phase !== 'write' && phase !== 'fix')) return;
    replays -= 1;
    ctx.audio.sfx('tap');
    speak();
    paintActions();
  }

  function say(text: string, cls = ''): void {
    banner.textContent = text;
    banner.className = `sc-banner ${cls}`.trim();
    if (text) pulse(banner, 'sc-banner-pop', 500);
  }

  function setPhase(p: Phase): void {
    phase = p;
    root.dataset.phase = p;
    root.dataset.step = p === 'ended' ? 'ended' : `s${Math.max(idx, 0)}-${p}`;
    paintActions();
  }

  function paintActions(): void {
    const listening = phase === 'write' || phase === 'fix';
    hearBtn.hidden = !listening;
    hearBtn.disabled = replays <= 0;
    hearBtn.dataset.left = String(replays);
    (hearBtn.querySelector('.sc-hear-text') as HTMLElement).textContent = replays > 0 ? `${T.hear} · ${T.replaysLeft(replays)}` : T.replaysLeft(0);
    checkBtn.hidden = phase !== 'write';
    skipBtn.hidden = phase !== 'fix';
    nextBtn.hidden = phase !== 'reveal';
  }

  function paintStatus(): void {
    sentenceLabel.textContent = T.sentenceOf(Math.min(idx + 1, total), total);
    pips.forEach((p, i) => {
      const r = sentenceBlots[i];
      const state = r === undefined ? (i === idx && phase !== 'ended' ? 'now' : 'pending') : r === 0 ? 'clean' : 'smudged';
      p.dataset.state = state;
      p.setAttribute('aria-label', T.pips[state]);
    });
  }

  function paintPicture(fresh = -1): void {
    const done = revealed.filter(Boolean).length;
    const ink = blots.reduce((a, b) => a + b, 0);
    pictureEl.replaceChildren(markup(scrollPictureSvg(scroll?.picture ?? '', revealed, blots, fresh), 'sc-picture-art'));
    pictureEl.dataset.revealed = String(done);
    pictureEl.dataset.blots = String(ink);
    pictureEl.setAttribute('aria-label', T.pictureLabel(done, ink));
  }

  function paintLine(): void {
    const empty = typed.length === 0;
    lineEl.classList.toggle('is-empty', empty);
    lineEl.textContent = empty ? T.emptyLine : typed;
    lineEl.dataset.typed = typed;
  }

  function chipLabel(c: Chip, i: number): string {
    if (i === active && phase === 'fix') return T.wordLabel('active', typedWord || T.missingWord);
    if (c.state === 'ok' || c.state === 'fixed') return T.wordLabel(c.state, c.word);
    if (c.state === 'still-wrong') return T.wordLabel('still-wrong', c.word);
    return T.wordLabel('bad', c.attempt ?? T.missingWord);
  }

  function paintChips(): void {
    wordsEl.replaceChildren(...chips.map((c, i) => {
      const isActive = phase === 'fix' && i === active;
      const state = isActive ? 'active' : c.state;
      const pickable = phase === 'fix' && c.state === 'bad' && !isActive;
      const content: (HTMLElement | string)[] = [];
      if (isActive) content.push(h('span', { class: 'sc-chip-word' }, typedWord || T.missingWord));
      else if (c.state === 'bad') content.push(h('span', { class: 'sc-chip-word' }, c.attempt ?? T.missingWord));
      else if (c.state === 'still-wrong') {
        content.push(h('span', { class: 'sc-chip-attempt' }, c.attempt ?? T.missingWord), h('span', { class: 'sc-chip-word' }, c.word));
      } else content.push(h('span', { class: 'sc-chip-word' }, c.word));
      return h('button', {
        type: 'button', class: ['sc-chip', isActive && 'is-typing'], testid: `scroll-word-${i}`, 'data-state': state,
        ...(c.state === 'ok' || c.state === 'fixed' || c.state === 'still-wrong' ? { 'data-word': c.word } : {}),
        'aria-label': chipLabel(c, i), disabled: !pickable, tabindex: '-1',
        onclick: () => selectWord(i),
      }, ...content);
    }));
  }

  function paintStep(): void {
    const writing = phase === 'write';
    lineEl.hidden = !writing;
    wordsEl.hidden = writing;
    if (writing) {
      prompt.textContent = `${T.promptWrite} · ${T.wordsCount(words(item().text).length)}`;
      paintLine();
    } else if (phase === 'fix') {
      prompt.textContent = `${T.promptFix} · ${T.fixLeft(pending.length)}`;
      paintChips();
    } else {
      paintChips();
    }
    paintStatus();
    paintActions();
  }

  const fuseLimit = (it: SentenceItem): number => {
    const dictation: ExerciseSpec = { type: 'dictation', itemId: it.id, answer: it.text, speak: true };
    return Math.round(timerLimit(ctx.store.get(), dictation) * (puzzle?.limitFactor ?? SCROLL.limitFactor));
  };

  // ───────────── the flow ─────────────

  function startSentence(): void {
    idx += 1;
    typed = '';
    typedWord = '';
    burnt = false;
    replays = puzzle?.replays ?? SCROLL.replays;
    chips = [];
    pending = [];
    active = -1;
    say('');
    setPhase('write');
    // every sentence starts a new text: the host clears what it routed so far (a no-op while the keyboard is up)
    env.keyboard(true);
    env.fuse(fuseLimit(item()), onBurnt);
    paintStep();
    speak();
    ctx.audio.sfx('tile-flip');
  }

  function onBurnt(): void {
    if (phase !== 'write') return;
    burnt = true;
    say(T.fuseBurnt, 'sc-banner-bad');
    submitWrite(true);
  }

  function lineLine(pool: readonly string[]): string {
    let i = Math.floor(ctx.rng.next() * pool.length);
    if (i === lastLine) i = (i + 1) % pool.length;
    lastLine = i;
    return pool[i] as string;
  }

  function submitWrite(force: boolean): void {
    if (phase !== 'write') return;
    if (!typed.trim() && !force) return;
    env.fuse(null, () => undefined);
    const marks = markWords(item(), typed);
    chips = marks.map((m) => ({ word: m.word, attempt: m.got === m.word ? null : m.got, state: m.ok ? 'ok' : 'bad' }));
    pending = chips.flatMap((c, i) => (c.state === 'bad' ? [i] : []));
    if (pending.length === 0) {
      finalizeSentence();
      return;
    }
    active = pending[0] as number;
    typedWord = '';
    setPhase('fix');
    env.keyboard(true);
    if (!burnt) say(T.someMarked, 'sc-banner-info');
    ctx.audio.sfx('wrong');
    pulse(wordsEl, 'sc-shake', 520);
    paintStep();
  }

  function selectWord(i: number): void {
    if (phase !== 'fix' || i === active || chips[i]?.state !== 'bad') return;
    ctx.audio.sfx('tap');
    active = i;
    typedWord = '';
    env.keyboard(true);
    paintStep();
  }

  function commitFix(): void {
    if (phase !== 'fix') return;
    const attempt = normalizeWord(typedWord);
    const c = chips[active];
    if (!c || !attempt) return;
    c.attempt = attempt;
    const right = attempt === c.word;
    c.state = right ? 'fixed' : 'still-wrong';
    pending = pending.filter((i) => i !== active);
    typedWord = '';
    if (right) {
      ctx.audio.sfx('correct');
      say(T.fixedOk, 'sc-banner-good');
    } else {
      ctx.audio.sfx('wrong');
      say('', '');
    }
    if (pending.length === 0) {
      paintChips();
      finalizeSentence();
      return;
    }
    active = pending[0] as number;
    env.keyboard(true);
    paintStep();
  }

  function skipFix(): void {
    if (phase !== 'fix') return;
    for (const i of pending) (chips[i] as Chip).state = 'still-wrong';
    pending = [];
    active = -1;
    finalizeSentence();
  }

  /** The sentence is final: hearts, blots, the picture, the record, then the next step. */
  function finalizeSentence(): void {
    env.fuse(null, () => undefined);
    env.keyboard(false);
    for (const c of chips) if (c.state === 'bad') c.state = 'still-wrong';
    const wrongN = chips.filter((c) => c.state === 'still-wrong').length;
    const cost = heartCost(wrongTotal, wrongN);
    wrongTotal += wrongN;
    correctWords += chips.length - wrongN;
    sentenceBlots[idx] = wrongN;
    revealed[idx] = true;
    blots[idx] = wrongN;
    active = -1;

    const it = item();
    env.record(it, wrongN === 0 ? 'produced' : !typed.trim() && wrongN === chips.length ? 'timeout' : 'wrong');

    let lost = 0;
    let shielded = false;
    for (let k = 0; k < cost; k += 1) {
      const r = loseHeartNow(ctx);
      if (r.lost) { lost += 1; ctx.audio.sfx('heart-lose'); } else if (r.shieldUsed) shielded = true;
    }
    hearts.set(ctx.store.get().hearts);
    if (lost > 0) hearts.animateLoss();

    const last = idx + 1 >= total;
    const over = !scrollWon(wrongTotal) || ctx.store.get().hearts <= 0;
    setPhase(over || last ? 'ended' : 'reveal');
    paintPicture(idx);
    paintStep();

    if (wrongN === 0) {
      ctx.audio.sfx('place');
      void burstFrom(root, pictureEl, { count: 18, palette: PARTICLE_PALETTES.gold });
      say(lineLine(T.allRight), 'sc-banner-good');
    } else {
      pulse(dragonEl, 'sc-dragon-roar', 700);
      pulse(root, 'sc-shake', 520);
      dragonEl.dataset.mood = 'angry';
      const parts = [T.sentenceBlots(wrongN)];
      if (lost > 0) parts.push(T.heartsLost(lost));
      if (shielded) parts.push(T.shieldSaved);
      say(parts.join(' · '), 'sc-banner-bad');
    }

    if (over) {
      dragonEl.dataset.mood = 'angry';
      root.classList.add('is-lost');
      say(ctx.store.get().hearts <= 0 && scrollWon(wrongTotal) ? T.lostByHearts : T.lostByBlots, 'sc-banner-bad');
      clearTimers();
      later(() => env.finish({ completed: false, correctWords }), PAUSE.end);
    } else if (last) {
      dragonEl.dataset.mood = 'beaten';
      root.classList.add('is-won');
      ctx.audio.sfx('victory');
      confettiRain(root, 50);
      floatWord(root, T.win, 'sc-float');
      say(wrongTotal === 0 ? T.win : T.winBlots(wrongTotal), 'sc-banner-gold');
      clearTimers();
      later(() => env.finish({ completed: true, correctWords, scrollId: puzzle?.scrollId ?? '' }), PAUSE.end);
    } else if (wrongN === 0) {
      later(next, PAUSE.clean);
    }
  }

  function next(): void {
    if (phase !== 'reveal') return;
    clearTimers();
    dragonEl.dataset.mood = 'idle';
    startSentence();
  }

  // ───────────── the station contract ─────────────

  /** What the next key should be for the current text (the text typed so far must be a prefix of it, else a backspace). */
  const targetText = (): string => (phase === 'fix' ? chips[active]?.word ?? '' : words(item().text).join(' '));
  const typedNow = (): string => (phase === 'fix' ? typedWord : typed);
  const keyOf = (ch: string): string => (ch === ' ' ? 'key-space' : `key-${ch}`);

  const ui: StationUi = {
    onText(value) {
      if (phase !== 'write' && phase !== 'fix') return;
      const send = value.endsWith('\n');
      const raw = send ? value.slice(0, -1) : value;
      if (phase === 'write') {
        typed = raw.replace(/\s+/g, ' ').replace(/^ /, '').slice(0, MAX_TYPED);
        paintLine();
        if (send) submitWrite(false);
      } else {
        typedWord = raw.replace(/\s+/g, '').slice(0, MAX_WORD);
        paintChips();
        if (send) commitFix();
      }
    },

    autoAnswer(correct) {
      if (phase === 'reveal') { next(); return; }
      if (phase === 'write') {
        const exp = words(item().text);
        const sentence = correct ? exp : exp.map((w, i) => (i === 0 ? spoil(w) : w));
        ui.onText?.(`${sentence.join(' ')}\n`);
        return;
      }
      if (phase === 'fix') {
        const c = chips[active];
        if (!c) return;
        ui.onText?.(`${correct ? c.word : spoil(c.word)}\n`);
      }
    },

    solution(): StationTap[] {
      if (phase === 'reveal') return [{ testid: 'scroll-next' }];
      if (phase !== 'write' && phase !== 'fix') return [];
      const want = [...targetText()];
      const have = [...typedNow()];
      let common = 0;
      while (common < have.length && common < want.length && have[common] === want[common]) common += 1;
      return [
        ...Array.from({ length: have.length - common }, () => ({ testid: 'key-backspace' })),
        ...want.slice(common).map((ch) => ({ testid: keyOf(ch) })),
        { testid: 'key-submit' },
      ];
    },

    /** The next tap of a wrong answer: one wrong letter, then the ✔ key; past a sentence, "next". */
    wrongTap(): StationTap | null {
      if (phase === 'reveal') return { testid: 'scroll-next' };
      if (phase !== 'write' && phase !== 'fix') return null;
      const want = [...targetText()];
      const have = [...typedNow()];
      if (have.some((ch, i) => ch !== want[i])) return { testid: 'key-submit' };
      const nextCh = want[have.length];
      return { testid: nextCh === 'ש' ? 'key-ת' : 'key-ש' };
    },

    dispose() {
      alive = false;
      clearTimers();
      env.fuse(null, () => undefined);
      env.keyboard(false);
      ctx.tts.cancel();
      env.stage.replaceChildren();
    },
  };

  paintPicture();
  if (!puzzle || total === 0) {
    // no scroll of this tier (never with the built-in content): end quietly instead of showing an empty stage
    setPhase('ended');
    later(() => env.finish({ completed: false, correctWords: 0 }), 0);
    return ui;
  }
  startSentence();
  return ui;
};
