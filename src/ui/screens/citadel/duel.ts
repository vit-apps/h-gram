/**
 * דו־קרב המילים: the citadel station duel (spelling-advanced-gameplay §3.2; plan 2026-12-23 §C, task U-DUEL).
 *
 * A best of 5 against the mirror knight. Each round is a context sentence with a gap and the two spellings of one
 * sound (core buildDuel): the meaning decides. A right word is a hit that knocks the knight back a block; the 3rd hit
 * knocks him out of the ring. A wrong word costs a lantern (env.loseLantern; hearts are never at stake) and the right
 * spelling is shown. Stone: the sentence is read aloud, tap 1 of 2 swords. Iron: not read aloud, and a sentence that
 * holds both words of the pair has a 2nd gap. Diamond: the gap word is typed on the in-game keyboard (the host routes
 * the typed text into onText; the word is judged as soon as it is complete, so no submit tap is needed).
 *
 * The 5 rounds are always played (a run is about a minute, and a 5-0 is the flawless win: a slow-motion knockback).
 * The run ends early only when the last lantern goes out.
 */
import { ART } from '../../../art/index';
import { skinPreviewSvg } from '../../../art/ui';
import { buildDuel, DUEL } from '../../../core/citadel/duel';
import { createRng } from '../../../core/rng';
import type { ContentItem, DuelRound, SentenceItem } from '../../../core/types';
import { CITADEL_DUEL as T } from '../../../i18n/citadel/duel';
import { burstFrom, confettiRain, floatWord, PARTICLE_PALETTES } from '../../components/feedback';
import { h, markup, prefersReducedMotion, pulse } from '../../dom';
import type { StationEnv, StationFactory, StationTap, StationUi } from './station-api';
import './duel.css';

/** How long a result stays before the next round (the skip button ends it at once), in ms. */
const PAUSE = { hit: 1000, miss: 2600, flawless: 2800, end: 1500 } as const;

type Phase = 'ask' | 'reveal' | 'ended';
type GapState = 'wait' | 'open' | 'right' | 'wrong';
type Gap = DuelRound['gaps'][number];

const isSentence = (c: ContentItem): c is SentenceItem => c.kind === 'sentence' && !!c.choice;

/** The context sentences of the duel: every sentence with a `choice`, bank and citadel content alike. */
function duelSentences(env: StationEnv): SentenceItem[] {
  const seen = new Set<string>();
  const out: SentenceItem[] = [];
  for (const c of [...env.ctx.content.all(), ...env.ctx.content.citadel().items]) {
    if (seen.has(c.id) || !isSentence(c)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

export const createDuelStation: StationFactory = (env): StationUi => {
  const { ctx, tier } = env;
  const typedTier = tier === 'diamond';
  const rounds: DuelRound[] = buildDuel(duelSentences(env), ctx.content.citadel().homophones, tier, createRng(env.seed));
  const total = rounds.length;

  let alive = true;
  let phase: Phase = 'ask';
  let idx = -1;
  let gapIdx = 0;
  let hits = 0;
  let misses = 0;
  let streak = 0;
  /** Hits on the knight since he last stepped into the ring (the 3rd one knocks him out). */
  let knightHits = 0;
  let knightOut = false;
  let lastLine = -1;
  let typed = '';
  let gapStates: GapState[] = [];
  const results: ('hit' | 'miss')[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const later = (fn: () => void, ms: number): void => {
    const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, prefersReducedMotion() ? Math.min(ms, 400) : ms);
    timers.add(t);
  };
  const clearTimers = (): void => { for (const t of timers) clearTimeout(t); timers.clear(); };

  // ───────────── DOM ─────────────

  const skin = ctx.store.get().profile.skin;
  const knightEl = h('div', { class: 'cd-fighter cd-knight', testid: 'duel-knight' }, markup(skinPreviewSvg(skin), 'cd-avatar'));
  const youEl = h('div', { class: 'cd-fighter cd-you', testid: 'duel-you' }, markup(skinPreviewSvg(skin), 'cd-avatar'));
  const lane = h('div', { class: 'cd-lane' },
    h('div', { class: 'cd-floor', 'aria-hidden': 'true' }), youEl, knightEl,
    h('span', { class: 'cd-name cd-name-you' }, T.you), h('span', { class: 'cd-name cd-name-knight' }, T.knight));
  const ring = h('div', { class: 'cd-ring', testid: 'duel-ring', role: 'img', 'data-hits': '0', 'data-knight': 'in' }, lane);
  const roundLabel = h('span', { class: 'cd-round', testid: 'duel-round' });
  const scoreLabel = h('span', { class: 'cd-score', testid: 'duel-score' }, T.score(0, 0));
  const pips = Array.from({ length: total }, (_, i) =>
    h('span', { class: 'cd-pip', testid: `duel-pip-${i}`, 'data-state': 'pending', role: 'img', 'aria-label': T.pips.pending }));
  const status = h('div', { class: 'cd-status' }, roundLabel, h('div', { class: 'cd-pips' }, pips), scoreLabel);
  const prompt = h('p', { class: 'cd-prompt', testid: 'duel-prompt' });
  const sentenceEl = h('div', { class: 'cd-sentence', testid: 'duel-sentence', role: 'group', 'aria-label': T.sentenceLabel });
  const swordsEl = h('div', { class: 'cd-swords', testid: 'duel-swords' });
  const banner = h('div', { class: 'cd-banner', testid: 'duel-banner', role: 'status', 'aria-live': 'polite' });
  const hearBtn = h('button', {
    type: 'button', class: 'cd-btn cd-hear', testid: 'duel-hear', 'aria-label': T.hear,
    onclick: () => { ctx.audio.sfx('tap'); speak(); },
  }, h('span', { class: 'cd-btn-ico', 'aria-hidden': 'true' }, '🔊'), h('span', null, T.hear));
  const nextBtn = h('button', {
    type: 'button', class: 'cd-btn cd-next', testid: 'duel-next', 'aria-label': T.next, hidden: true,
    onclick: () => { ctx.audio.sfx('tap'); next(); },
  }, T.next);
  // iron is read silently: no speaker button there
  const actions = h('div', { class: 'cd-actions' }, tier === 'iron' ? null : hearBtn, nextBtn);
  const root = h('div', { class: 'ct-duel', testid: 'ct-duel', 'data-tier': tier, 'data-phase': phase },
    ring, status, prompt, sentenceEl, typedTier ? null : swordsEl, banner, actions);
  env.stage.replaceChildren(root);

  // ───────────── helpers ─────────────

  const round = (): DuelRound => rounds[idx] as DuelRound;
  const itemOf = (): ContentItem | undefined => ctx.content.get(round().sentenceId);

  function speak(): void {
    const it = itemOf();
    if (!it) return;
    try { void Promise.resolve(ctx.tts.sayItem(it)).catch(() => undefined); } catch { /* speech is optional */ }
  }

  function setPhase(p: Phase): void {
    phase = p;
    root.dataset.phase = p;
    nextBtn.hidden = p !== 'reveal';
  }

  function say(text: string, cls = ''): void {
    banner.textContent = text;
    banner.className = `cd-banner ${cls}`.trim();
    if (text) pulse(banner, 'cd-banner-pop', 500);
  }

  function hitLine(): string {
    let i = Math.floor(ctx.rng.next() * T.hitLines.length);
    if (i === lastLine) i = (i + 1) % T.hitLines.length;
    lastLine = i;
    return T.hitLines[i] as string;
  }

  function paintStatus(): void {
    roundLabel.textContent = T.roundOf(Math.min(idx + 1, total), total);
    scoreLabel.textContent = T.score(hits, misses);
    pips.forEach((p, i) => {
      const state = results[i] ?? (i === idx && phase === 'ask' ? 'now' : 'pending');
      p.dataset.state = state;
      p.setAttribute('aria-label', T.pips[state]);
    });
    ring.setAttribute('aria-label', T.ringLabel(hits, total));
    ring.dataset.hits = String(hits);
  }

  function placeKnight(): void {
    ring.dataset.knight = knightOut ? 'out' : 'in';
    ring.style.setProperty('--kpos', String(Math.min(knightHits, DUEL.knockout - 1)));
  }

  function cellOf(word: string, i: number): HTMLElement {
    const gk = round().gaps.findIndex((g) => g.index === i);
    if (gk < 0) return h('span', { class: 'cd-word' }, word);
    const g = round().gaps[gk] as Gap;
    const st = gapStates[gk] ?? 'wait';
    const filled = st === 'right' || st === 'wrong';
    const shown = filled ? g.answer : st === 'open' && typedTier ? typed : '';
    return h('span', {
      class: 'cd-gap', testid: `duel-gap-${gk}`, 'data-state': st, 'data-word': filled ? g.answer : '',
      'aria-label': filled ? T.gapLabel(g.answer) : T.gapEmpty,
    }, shown || ' ');
  }

  function paintSentence(): void {
    sentenceEl.replaceChildren(...round().words.map((w, i) => cellOf(w, i)));
  }

  function paintSwords(): void {
    swordsEl.replaceChildren();
    const g = round().gaps[gapIdx];
    if (typedTier || phase !== 'ask' || !g) return;
    g.options.forEach((opt, i) => {
      swordsEl.appendChild(h('button', {
        type: 'button', class: ['cd-sword', [...opt].length > 5 && 'cd-sword-long'], testid: `duel-sword-${i}`,
        'data-word': opt, 'aria-label': T.swordLabel(opt), onclick: () => pick(i),
      }, h('span', { class: 'cd-sword-ico', 'aria-hidden': 'true' }, markup(ART.icon('sword'))),
      h('span', { class: 'cd-sword-word' }, opt)));
    });
  }

  function paintPrompt(): void {
    prompt.textContent = typedTier ? T.promptTyped : gapIdx > 0 ? T.promptSecond : tier === 'iron' ? T.promptRead : T.prompt;
  }

  // ───────────── the flow ─────────────

  function startRound(): void {
    idx += 1;
    gapIdx = 0;
    typed = '';
    gapStates = round().gaps.map((_, k) => (k === 0 ? 'open' : 'wait'));
    if (knightOut) {
      knightOut = false;
      knightHits = 0;
      ring.classList.remove('cd-slowmo');
      placeKnight();
      say(T.knightBack, 'cd-banner-info');
    } else {
      say('');
    }
    setPhase('ask');
    // every round starts a new word: the host clears what it routed so far (a no-op while the keyboard is up)
    if (typedTier) env.keyboard(true);
    paintStatus();
    paintPrompt();
    paintSentence();
    paintSwords();
    if (round().readAloud) speak();
    ctx.audio.sfx('tile-flip');
  }

  function next(): void {
    if (phase !== 'reveal') return;
    clearTimers();
    if (idx + 1 >= total) conclude(); else startRound();
  }

  function hit(): void {
    const final = idx + 1 >= total;
    hits += 1;
    streak += 1;
    knightHits += 1;
    results[idx] = 'hit';
    const it = itemOf();
    if (it) env.record(it, typedTier ? 'produced' : 'chosen');
    const flawlessEnd = final && misses === 0;
    // the 3rd hit knocks him out; the last hit of a won duel does too (in slow motion when it was a 5-0)
    if (knightHits >= DUEL.knockout || (final && hits >= DUEL.knockout)) {
      knightOut = true;
      ring.classList.toggle('cd-slowmo', flawlessEnd);
    }
    placeKnight();
    setPhase('reveal');
    paintStatus();
    ctx.audio.sfx(knightOut ? 'mob-defeat' : 'correct');
    pulse(youEl, 'cd-lunge', 450);
    pulse(knightEl, 'cd-hit', 600);
    void burstFrom(root, knightEl, { count: knightOut ? 30 : 14, palette: PARTICLE_PALETTES.gold });
    floatWord(root, streak >= 3 ? T.hitStreak(streak) : hitLine(), 'cd-float');
    say(knightOut ? T.knockout : hitLine(), 'cd-banner-good');
    later(next, flawlessEnd ? PAUSE.flawless : PAUSE.hit);
  }

  function miss(): void {
    misses += 1;
    streak = 0;
    results[idx] = 'miss';
    const asked = round().gaps[gapIdx] as Gap;
    gapStates = gapStates.map((s, k) => (s === 'right' || k < gapIdx ? s : 'wrong'));
    const it = itemOf();
    if (it) env.record(it, 'wrong');
    const left = env.loseLantern();
    setPhase(left <= 0 ? 'ended' : 'reveal');
    paintStatus();
    paintSentence();
    paintSwords();
    pulse(ring, 'shake', 520);
    pulse(knightEl, 'cd-lunge-knight', 500);
    pulse(youEl, 'cd-hurt', 500);
    if (left <= 0) {
      ring.classList.add('cd-knight-wins');
      say(T.lanternsOut, 'cd-banner-bad');
      clearTimers();
      later(() => env.finish({ completed: false, correctWords: hits }), PAUSE.end);
      return;
    }
    say(T.missLine(asked.answer), 'cd-banner-bad');
    later(next, PAUSE.miss);
  }

  function conclude(): void {
    setPhase('ended');
    paintStatus();
    if (misses === 0 && hits === total) {
      say(T.flawless, 'cd-banner-gold');
      ctx.audio.sfx('victory');
      confettiRain(root, 60);
    } else if (hits >= DUEL.knockout) {
      say(T.win, 'cd-banner-good');
      ctx.audio.sfx('victory');
      confettiRain(root, 24);
    } else {
      say(T.tie, 'cd-banner-info');
    }
    later(() => env.finish({ completed: true, correctWords: hits }), PAUSE.end);
  }

  /** The open gap was filled right (a sword or the typed word). */
  function gapRight(): void {
    gapStates[gapIdx] = 'right';
    gapIdx += 1;
    const more = gapIdx < round().gaps.length;
    if (more) {
      gapStates[gapIdx] = 'open';
      ctx.audio.sfx('place');
      paintPrompt();
    }
    paintSentence();
    paintSwords();
    if (!more) hit();
  }

  function pick(optionIndex: number): void {
    if (phase !== 'ask' || typedTier) return;
    const g = round().gaps[gapIdx];
    const word = g?.options[optionIndex];
    if (!g || word === undefined) return;
    ctx.audio.sfx('tap');
    if (word === g.answer) gapRight(); else miss();
  }

  /** Diamond: right when the word is spelled out; wrong when it is as long as the answer, or is the other pair word. */
  function judgeTyped(): void {
    const g = round().gaps[gapIdx] as Gap;
    if (typed === g.answer) { gapRight(); return; }
    const otherWord = g.options.some((o) => o !== g.answer && o === typed) && !g.answer.startsWith(typed);
    if ([...typed].length >= [...g.answer].length || otherWord) miss();
  }

  // ───────────── the station contract ─────────────

  const ui: StationUi = {
    onText(value) {
      if (phase !== 'ask' || !typedTier) return;
      typed = value.replace(/\s+/g, '').slice(0, 24);
      paintSentence();
      if (typed) judgeTyped();
    },

    autoAnswer(correct) {
      if (phase !== 'ask') return;
      const r = round();
      if (typedTier) {
        const g = r.gaps[gapIdx] as Gap;
        if (correct) { ui.onText?.(g.answer); return; }
        const other = g.options.find((o) => o !== g.answer) ?? 'א';
        ui.onText?.(other.padEnd([...g.answer].length, 'א'));
        return;
      }
      if (!correct) {
        const g = r.gaps[gapIdx] as Gap;
        pick(Math.max(0, g.options.findIndex((o) => o !== g.answer)));
        return;
      }
      // every gap that is left, right
      for (let k = gapIdx; k < r.gaps.length && phase === 'ask'; k++) {
        const g = r.gaps[k] as Gap;
        pick(g.options.indexOf(g.answer));
      }
    },

    solution(): StationTap[] {
      if (phase !== 'ask' || idx < 0) return [];
      const r = round();
      if (typedTier) return [...(r.gaps[gapIdx]?.answer ?? '')].map((ch) => ({ testid: `key-${ch}` }));
      return r.gaps.slice(gapIdx).map((g) => ({ testid: `duel-sword-${g.options.indexOf(g.answer)}` }));
    },

    wrongTap(): StationTap | null {
      if (phase !== 'ask' || idx < 0 || typedTier) return null;
      const g = round().gaps[gapIdx];
      const i = g ? g.options.findIndex((o) => o !== g.answer) : -1;
      return i < 0 ? null : { testid: `duel-sword-${i}` };
    },

    dispose() {
      alive = false;
      clearTimers();
      if (typedTier) env.keyboard(false);
      ctx.tts.cancel();
      env.stage.replaceChildren();
    },
  };

  paintStatus();
  if (total === 0) {
    // no context sentence at all (never with the built-in content): end quietly instead of showing an empty ring
    setPhase('ended');
    later(() => env.finish({ completed: false, correctWords: 0 }), 0);
    return ui;
  }
  placeKnight();
  startRound();
  return ui;
};
