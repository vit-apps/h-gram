/**
 * בלש השגיאות: the citadel station detective (spelling-advanced-gameplay §3.3; plan 2026-12-23 §C, task U-DETECTIVE).
 *
 * A villager's note of 2 to 4 sentences with ink errors. The child taps a word to accuse it and fixes it on the
 * in-game Hebrew keyboard (no focusable inputs, ever). A tap on a correct word, a decoy included, blows out a lantern.
 * Stone and iron show the count ("יש כאן 2 טעויות"); the case closes when every error is caught. Diamond hides the
 * count: the child presses "הפתק מתוקן", the missed errors are revealed and cost one lantern.
 *
 * Fix attempts: the first wrong fix of a word is free (a hint), the second blows out a lantern and shows the
 * answer. Mastery: one record per sentence that has errors ('produced' when all its errors were fixed at the
 * first try, else 'wrong'); a correct word that was accused is not recorded (it is no spelling of the child's).
 */
import type { AppCtx } from '../../../app/contracts';
import { CITADEL_DETECTIVE as T } from '../../../i18n/citadel/detective';
import { misconceptionDistractors } from '../../../content/misconceptions';
import { citadelPool } from '../../../core/citadel';
import { buildDetective, DETECTIVE } from '../../../core/citadel/detective';
import { normalizeWord } from '../../../core/hebrew';
import { createRng } from '../../../core/rng';
import type { CitadelTier, ContentItem, DetectivePuzzle, SentenceItem } from '../../../core/types';
import { stoneButton } from '../../components/button';
import { burstFrom, confettiRain, PARTICLE_PALETTES } from '../../components/feedback';
import { createHebrewKeyboard, keyboardSetSubmit } from '../../components/keyboard';
import { h, pulse } from '../../dom';
import type { StationFactory, StationTap } from './station-api';
import './detective.css';

/** How long the "case closed" stamp stays before the run is handed to the host. */
export const CASE_CLOSED_MS = 1100;
/** How long the revealed errors stay before the run is handed to the host. */
export const REVEAL_MS = 2200;
/** The longest word a child can type (a bound for the edit panel). */
const MAX_TYPED = 24;
/** Wrong fix attempts of one word before a lantern is lost and the answer is shown. */
const FREE_ATTEMPTS = 1;
/** The weakest sentences the note is picked from (the builder picks a theme among them). */
const WINDOW = 16;

type WordKind = 'error' | 'decoy' | 'plain';
type WordState = 'open' | 'caught' | 'helped' | 'cleared' | 'missed';

interface Word {
  s: number;
  w: number;
  kind: WordKind;
  /** The text shown now (the planted error until it is fixed). */
  shown: string;
  /** The correct token, punctuation included. */
  right: string;
  /** The correct letters only (what the child types). */
  target: string;
  state: WordState;
  /** Wrong fix attempts so far. */
  wrongTries: number;
  el: HTMLButtonElement;
  label: HTMLElement;
}

const isSentence = (c: ContentItem): c is SentenceItem => c.kind === 'sentence';

/** The sentences a note is built from: the child's own weakest first, padded from the whole bank when too few. */
export function noteSentences(ctx: AppCtx, tier: CitadelTier): SentenceItem[] {
  const need = DETECTIVE[tier].sentences;
  const all = ctx.content.all();
  const own = citadelPool(ctx.store.get(), all, ctx.now()).filter(isSentence).slice(0, WINDOW);
  if (own.length >= need) return own;
  const have = new Set(own.map((s) => s.id));
  const more = all.filter(isSentence).filter((s) => s.source !== 'parent' && !have.has(s.id)).sort((a, b) => a.grade - b.grade || (a.id < b.id ? -1 : 1));
  return [...own, ...more.slice(0, Math.max(need, WINDOW - own.length))];
}

/** The core word of a token: no punctuation around it, no nikud. */
function coreOf(token: string): string {
  return normalizeWord(token);
}

export const createDetectiveStation: StationFactory = (env) => {
  const { ctx, stage } = env;
  const rng = createRng(env.seed);
  const sentences = noteSentences(ctx, env.tier);
  const puzzle: DetectivePuzzle = buildDetective(sentences, misconceptionDistractors, env.tier, rng);
  const hidden = !puzzle.countShown;

  // ───────── state ─────────
  const words = new Map<string, Word>();
  const lines: Word[][] = [];
  let selected: Word | null = null;
  let typed = '';
  let ended = false;
  let fixedCount = 0;
  const recorded = new Set<number>();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const keyOf = (s: number, w: number): string => `${s}:${w}`;
  const errorAt = (s: number, w: number) => puzzle.errors.find((e) => e.s === s && e.w === w);

  // ───────── DOM ─────────
  const msg = h('p', { class: 'dt-msg', testid: 'dt-msg', role: 'status', 'aria-live': 'polite' }, T.hint);
  const counter = h('div', { class: 'dt-counter', testid: 'dt-counter', role: 'status', 'aria-live': 'polite' });
  const prompt = h('p', { class: 'dt-prompt', testid: 'dt-prompt' },
    hidden ? T.promptDiamond : puzzle.decoys.length > 0 ? T.promptIron : T.prompt);

  const note = h('div', { class: 'dt-note', testid: 'dt-note', dir: 'rtl' }, h('h2', { class: 'dt-note-title' }, T.noteTitle));
  puzzle.shown.forEach((tokens, s) => {
    const line: Word[] = [];
    const row = h('p', { class: 'dt-line', testid: `dt-line-${s}` });
    tokens.forEach((shown, w) => {
      const err = errorAt(s, w);
      const isDecoy = puzzle.decoys.some((d) => d.s === s && d.w === w);
      const right = err ? err.right : shown;
      const label = h('span', { class: 'dt-w' }, shown);
      const el = h('button', {
        type: 'button', class: 'dt-word', tabindex: '-1', testid: `dt-word-${s}-${w}`,
        'aria-label': T.wordLabel(shown, 'open'),
        onclick: () => onWord(word),
      }, label);
      const word: Word = { s, w, kind: err ? 'error' : isDecoy ? 'decoy' : 'plain', shown, right, target: coreOf(right), state: 'open', wrongTries: 0, el, label };
      el.dataset.state = 'open';
      if (isDecoy) el.dataset.decoy = '1';
      words.set(keyOf(s, w), word);
      line.push(word);
      row.append(el, ' ');
    });
    lines.push(line);
    note.append(row);
  });
  const stamp = h('div', { class: 'dt-case-stamp', testid: 'dt-case-closed', 'aria-hidden': 'true', hidden: true }, T.caseClosed);
  note.append(stamp);

  // the edit panel and the keyboard, docked at the bottom of the stage
  const editWas = h('span', { class: 'dt-edit-was', testid: 'dt-edit-was' });
  const editText = h('div', { class: 'dt-edit-text', testid: 'dt-edit-text', role: 'status', 'aria-label': T.editText }, T.editEmpty);
  const cancelBtn = stoneButton({ testid: 'dt-cancel', label: T.cancel, aria: T.cancelLabel, variant: 'dark', onClick: () => deselect() });
  const edit = h('div', { class: 'dt-edit', testid: 'dt-edit', hidden: true },
    h('div', { class: 'dt-edit-head' }, h('span', { class: 'dt-edit-heading' }, T.editHeading), cancelBtn),
    h('div', { class: 'dt-edit-was-row' }, T.editWas, ' ', editWas),
    editText);
  const kb = createHebrewKeyboard({
    onKey: (ch) => typeChar(ch),
    onBackspace: () => backspace(),
    onSubmit: () => submitFix(),
    sfx: () => ctx.audio.sfx('key'),
  });
  keyboardSetSubmit(kb, false);
  const kbSlot = h('div', { class: 'dt-kb', hidden: true }, kb);
  const doneBtn = hidden
    ? stoneButton({ testid: 'dt-done', label: T.done, aria: T.doneLabel, variant: 'green', big: true, onClick: () => finishNote() })
    : null;
  const dock = h('div', { class: 'dt-dock' }, edit, kbSlot, doneBtn);

  const root = h('div', { class: ['ct-detective', `is-${env.tier}`], testid: 'ct-detective', 'data-tier': env.tier, 'data-hidden-count': hidden ? '1' : '0' },
    prompt, counter, note, msg, dock);
  stage.replaceChildren(root);
  if (puzzle.sentenceIds.length === 0) { msg.textContent = T.empty; }
  renderCounter();

  // ───────── helpers ─────────
  function say(text: string): void { msg.textContent = text; }

  function later(fn: () => void, ms: number): void {
    timers.push(setTimeout(fn, ms));
  }

  function renderCounter(): void {
    counter.textContent = hidden ? T.fixedSoFar(fixedCount) : `${T.errorCount(puzzle.errors.length)}. ${T.caught(fixedCount, puzzle.errors.length)}`;
    counter.dataset.found = String(fixedCount);
    if (!hidden) counter.dataset.total = String(puzzle.errors.length);
  }

  const openErrors = (): Word[] => [...words.values()].filter((x) => x.kind === 'error' && x.state === 'open');

  function setState(word: Word, state: WordState): void {
    word.state = state;
    word.el.dataset.state = state;
    for (const c of ['is-caught', 'is-helped', 'is-cleared', 'is-missed', 'is-selected']) word.el.classList.remove(c);
    if (state !== 'open') word.el.classList.add(`is-${state}`);
    word.el.setAttribute('aria-label', T.wordLabel(word.shown, state === 'caught' || state === 'helped' ? 'caught' : state === 'open' ? 'open' : state));
  }

  /** Show the right word in place of the error and stamp it. */
  function showRight(word: Word, state: 'caught' | 'helped' | 'missed'): void {
    word.shown = word.right;
    word.label.textContent = word.right;
    setState(word, state);
    const text = state === 'caught' ? T.stampCaught : state === 'missed' ? T.stampMissed : T.stampHelped;
    word.el.append(h('span', { class: 'dt-stamp', 'aria-hidden': 'true' }, text));
  }

  // ───────── mastery ─────────
  /** One record per sentence with errors, once every one of its errors is settled. */
  function settle(s: number, force = false): void {
    if (recorded.has(s)) return;
    const errs = (lines[s] ?? []).filter((x) => x.kind === 'error');
    if (errs.length === 0) return;
    const resolved = errs.every((x) => x.state !== 'open');
    const touched = errs.some((x) => x.wrongTries > 0);
    if (!resolved && !(force && touched)) return;
    recorded.add(s);
    const item = ctx.content.get(puzzle.sentenceIds[s] ?? '');
    if (!item) return;
    const clean = errs.every((x) => x.state === 'caught' && x.wrongTries === 0);
    env.record(item, clean ? 'produced' : 'wrong');
  }

  // ───────── the end of the run ─────────
  function closeCase(): void {
    ended = true;
    deselect(true);
    dock.classList.add('is-over');
    stamp.hidden = false;
    pulse(stamp, 'is-slam', 700);
    ctx.audio.sfx('case-closed');
    confettiRain(stage, 30);
    say(T.allCaught);
    later(() => env.finish({ completed: true, correctWords: fixedCount }), CASE_CLOSED_MS);
  }

  /** Show every open error as missed (the child sees what they should have found). */
  function revealOpen(recordMisses: boolean): void {
    ended = true;
    deselect(true);
    dock.classList.add('is-over');
    let i = 0;
    for (const word of openErrors()) {
      showRight(word, 'missed');
      word.el.style.setProperty('--i', String(i++));
    }
    if (recordMisses) for (let s = 0; s < lines.length; s++) settle(s, true);
  }

  function failRun(): void {
    // the lanterns are out: the host ends the run; the open errors are shown and what was done is recorded
    for (let s = 0; s < lines.length; s++) settle(s, true);
    revealOpen(false);
    say(T.lanternsOut);
    later(() => env.finish({ completed: false, correctWords: fixedCount }), REVEAL_MS);
  }

  /** A lantern is lost. Returns true when the run is over. */
  function loseOne(): boolean {
    ctx.audio.sfx('wrong');
    pulse(stage, 'is-shake', 450);
    const left = env.loseLantern();
    if (left <= 0) { failRun(); return true; }
    return false;
  }

  /** Diamond: "הפתק מתוקן". */
  function finishNote(): void {
    if (ended) return;
    const missed = openErrors();
    if (missed.length === 0) { for (let s = 0; s < lines.length; s++) settle(s); closeCase(); return; }
    revealOpen(true);
    say(T.missedAtEnd);
    // one lantern for the whole miss: three missed errors must not end the run by themselves
    const left = env.loseLantern();
    ctx.audio.sfx('wrong');
    pulse(stage, 'is-shake', 450);
    later(() => env.finish({ completed: left > 0, correctWords: fixedCount }), REVEAL_MS);
  }

  // ───────── taps ─────────
  function onWord(word: Word): void {
    if (ended || word.state !== 'open') return;
    if (selected === word) { deselect(); return; }
    if (word.kind === 'error') { select(word); return; }
    // an accusation of a correct word
    deselect(true);
    setState(word, 'cleared');
    pulse(word.el, 'is-wobble', 500);
    say(word.kind === 'decoy' ? T.rightWordTricky : T.rightWord);
    loseOne();
  }

  function select(word: Word): void {
    if (selected) selected.el.classList.remove('is-selected');
    selected = word;
    typed = '';
    word.el.classList.add('is-selected');
    word.el.setAttribute('aria-label', T.wordLabel(word.shown, 'selected'));
    editWas.textContent = word.shown;
    edit.hidden = false;
    kbSlot.hidden = false;
    if (doneBtn) doneBtn.hidden = true;
    renderTyped();
    say(T.selected);
    ctx.audio.sfx('tap');
    // the dock grows below the note: keep the accused word in view
    word.el.scrollIntoView?.({ block: 'nearest' });
  }

  function deselect(quiet = false): void {
    if (selected) {
      selected.el.classList.remove('is-selected');
      selected.el.setAttribute('aria-label', T.wordLabel(selected.shown, 'open'));
    }
    selected = null;
    typed = '';
    edit.hidden = true;
    kbSlot.hidden = true;
    if (doneBtn && !ended) doneBtn.hidden = false;
    if (!quiet && !ended) say(T.hint);
  }

  function renderTyped(): void {
    editText.textContent = typed === '' ? T.editEmpty : typed;
    editText.dataset.typed = typed;
    keyboardSetSubmit(kb, typed.length > 0);
  }

  function typeChar(ch: string): void {
    if (ended || !selected || typed.length >= MAX_TYPED) return;
    typed += ch;
    renderTyped();
  }

  function backspace(): void {
    if (ended || !selected || typed === '') return;
    typed = Array.from(typed).slice(0, -1).join('');
    renderTyped();
  }

  function submitFix(): void {
    const word = selected;
    if (ended || !word || typed === '') return;
    if (normalizeWord(typed) === word.target) {
      fixedCount += 1;
      const el = word.el;
      deselect(true);
      showRight(word, 'caught');
      ctx.audio.sfx('correct');
      void burstFrom(stage, el, { palette: PARTICLE_PALETTES.gold, count: 14 });
      pulse(el, 'is-bounce', 600);
      say(T.caughtLine);
      renderCounter();
      settle(word.s);
      if (!hidden && openErrors().length === 0) closeCase();
      return;
    }
    word.wrongTries += 1;
    pulse(editText, 'is-shake', 450);
    ctx.audio.sfx('wrong');
    if (word.wrongTries <= FREE_ATTEMPTS) { say(T.wrongFix); return; }
    // the second wrong fix: the answer is shown, a lantern is lost
    deselect(true);
    showRight(word, 'helped');
    say(T.revealed);
    settle(word.s);
    if (loseOne()) return;
    if (!hidden && openErrors().length === 0) closeCase();
  }

  // ───────── the test bridge (same handlers as real taps) ─────────
  const keyTap = (ch: string): StationTap => ({ testid: `key-${ch}` });
  const nextError = (): Word | null => openErrors()[0] ?? null;

  function fixTaps(word: Word): StationTap[] {
    const want = Array.from(word.target);
    const have = selected === word ? Array.from(typed) : [];
    let k = 0;
    while (k < have.length && k < want.length && have[k] === want[k]) k += 1;
    return [
      ...(selected === word ? [] : [{ testid: `dt-word-${word.s}-${word.w}` }]),
      ...have.slice(k).map(() => ({ testid: 'key-backspace' })),
      ...want.slice(k).map(keyTap),
      { testid: 'key-submit' },
    ];
  }

  function wrongWord(): Word | null {
    const plain = [...words.values()].filter((x) => x.kind !== 'error' && x.state === 'open');
    return plain.find((x) => x.kind === 'decoy') ?? plain[0] ?? null;
  }

  return {
    onText(value) {
      if (ended || !selected) return;
      typed = Array.from(value).slice(0, MAX_TYPED).join('');
      renderTyped();
    },
    autoAnswer(correct) {
      if (ended) return;
      if (correct) {
        const word = selected ?? nextError();
        if (word) {
          if (selected !== word) onWord(word);
          typed = '';
          for (const ch of Array.from(word.target)) typeChar(ch);
          submitFix();
        } else if (hidden) finishNote();
        return;
      }
      const w = wrongWord();
      if (w) { onWord(w); return; }
      const word = selected ?? nextError();
      if (!word) return;
      if (selected !== word) onWord(word);
      typed = '';
      typeChar('ז');
      submitFix();
    },
    solution() {
      if (ended) return [];
      const word = selected ?? nextError();
      if (word) return fixTaps(word);
      return hidden ? [{ testid: 'dt-done' }] : [];
    },
    wrongTap() {
      const w = ended ? null : wrongWord();
      return w ? { testid: `dt-word-${w.s}-${w.w}` } : null;
    },
    dispose() {
      ended = true;
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
      stage.replaceChildren();
    },
  };
};
