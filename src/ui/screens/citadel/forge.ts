/**
 * נפחיית השורשים: the citadel station forge (spelling-advanced-gameplay §3.4; plan 2026-12-23 §C, task U-FORGE).
 *
 * Fiction: an anvil under three glowing root ingots (for example כ־ת־ב). Every family word the child forges is a
 * hammer strike with sparks, and the forged word goes onto the family shelf. A run is one family (4–5 words, core
 * buildForge). The root is the rule behind the ט/ת, כ/ק, ס/ש, א/ע choice, so it is always the anchor of the screen.
 *
 *  - stone: first strike, tap the 3 root letters of one word (the ingots open). Then each word is built from tiles:
 *    the root letters are already locked in their slots, the child adds the pattern letters (+1 spare tile).
 *  - iron: the root is shown above the anvil, every word is typed on the in-game keyboard (env.keyboard).
 *  - diamond: the root is hidden. An anchor word is heard and the child types its 3 root letters (final forms count
 *    as regular). Then every word is typed, and at the end 1 look-alike intruder must be rejected among 3 cards.
 *
 * A wrong letter / tile / word / card blows out a lantern (env.loseLantern). The first mistake of a word is also one
 * miss for its item (env.record 'wrong'); a clean word records 'produced' (a stone word with no free slot is only
 * recognised, so it records 'chosen'). Nothing is recorded for the strike, the root and the intruder step.
 * No focusable input anywhere. All strings come from src/i18n/citadel/forge.ts.
 *
 * Testids (real taps):
 *   ct-forge (data-step: strike | root | word-<n> | odd | done, data-tier, data-family) · forge-progress ·
 *   forge-hear · forge-prompt · forge-ingot-0..2 (data-state: locked | open | hidden) · forge-anvil ·
 *   forge-clue · forge-hint · forge-work · forge-rt-<letter index> (stone first strike) · forge-slots ·
 *   forge-slot-<letter index> (data-state: root | blank | filled) · forge-tile-<n> · forge-typed ·
 *   forge-odd-<n> (diamond cards) · forge-feedback · forge-shelf · forge-shelf-<n> (data-filled) ·
 *   forge-trophies · key-<letter> (the host keyboard).
 * Decision: StationUi.onText(value) carries the whole typed buffer, a trailing '\n' is the ✔ key (as in the bridge).
 */
import type { AppCtx } from '../../../app/contracts';
import { buildForge, FORGE, memberItem, rootIndices } from '../../../core/citadel/forge';
import { letters, toRegularForm } from '../../../core/hebrew';
import { createRng } from '../../../core/rng';
import type { CitadelTier, ContentItem, ForgePuzzle, RootFamily } from '../../../core/types';
import { CITADEL_FORGE as T } from '../../../i18n/citadel/forge';
import { burstFrom } from '../../components/feedback';
import { h, prefersReducedMotion } from '../../dom';
import type { StationFactory, StationTap, StationUi } from './station-api';
import './forge.css';

/** The achievement `root-shelf` is 10 forged families (core progression). */
export const SHELF_GOAL = 10;
const SPARKS = ['#ffb02e', '#ff7a1a', '#ffe27a', '#fff0a0'] as const;
const STEP_MS = 750;
const FINISH_MS = 1300;

export interface ForgePlan { family: RootFamily; puzzle: ForgePuzzle }

/**
 * The run's family and puzzle for this tier and seed (deterministic). A family the child has not shelved yet comes
 * first; when every family is on the shelf any of them can be forged again.
 */
export function planForge(ctx: AppCtx, tier: CitadelTier, seed: number): ForgePlan | null {
  const families = ctx.content.citadel().families.filter((f) =>
    f.members.filter((m) => m.text !== f.intruder.text).length >= FORGE.minWords - 1);
  if (families.length === 0) return null;
  const shelved = new Set(ctx.store.get().citadel.families);
  const fresh = families.filter((f) => !shelved.has(f.id));
  const rng = createRng(seed);
  const family = rng.pick(fresh.length > 0 ? fresh : families);
  return { family, puzzle: meaningfulStrike(family, buildForge(family, tier, rng)) };
}

/**
 * The first strike must have something to reject: core picks the shortest word, which can be only the root (ספר), and
 * then "tap the 3 root letters" is "tap every letter". Prefer the shortest word that also has a pattern letter.
 */
function meaningfulStrike(family: RootFamily, p: ForgePuzzle): ForgePuzzle {
  const rt = p.rootTap;
  if (!rt || letters(rt.word).length > rt.rootIdx.length) return p;
  const better = p.words
    .map((w) => ({ w, idx: rootIndices(w.text, family.root) }))
    .filter((x): x is { w: ForgePuzzle['words'][number]; idx: number[] } => x.idx !== null && letters(x.w.text).length > x.idx.length)
    .sort((a, b) => letters(a.w.text).length - letters(b.w.text).length)[0];
  if (!better) return p;
  return { ...p, rootTap: { word: better.w.text, letters: letters(better.w.text), rootIdx: better.idx } };
}

type Phase = 'strike' | 'root' | 'word' | 'odd' | 'done';
interface OddCard { text: string; intruder: boolean }

export const createForgeStation: StationFactory = (env): StationUi => {
  const { ctx, stage, tier } = env;
  const plan = planForge(ctx, tier, env.seed);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
  };
  const sfx = (name: Parameters<AppCtx['audio']['sfx']>[0]): void => ctx.audio.sfx(name);

  if (!plan) {
    stage.replaceChildren(h('div', { class: 'ct-forge ct-forge-empty', testid: 'ct-forge' }, T.empty));
    later(() => env.finish({ completed: false, correctWords: 0 }), 0);
    return {
      autoAnswer() { /* nothing to answer */ },
      solution: () => [],
      wrongTap: () => null,
      dispose() { for (const t of timers) clearTimeout(t); timers.clear(); stage.replaceChildren(); },
    };
  }

  const { family, puzzle } = plan;
  const rootLetters = [...family.root];
  const typedTier = tier !== 'stone';

  // run state
  let phase: Phase = tier === 'stone' && puzzle.rootTap ? 'strike' : tier === 'diamond' ? 'root' : 'word';
  let rootOpen = tier === 'iron' || (tier === 'stone' && !puzzle.rootTap);
  let wi = 0;
  let forged = 0;
  let done = false;
  let locked = false;
  let trophy = false;
  // strike
  const hit = new Set<number>();
  // current word
  let item: ContentItem | undefined;
  let wordLetters: string[] = [];
  let rootIdx: number[] = [];
  let blanks: number[] = [];
  const filled = new Map<number, string>();
  const usedTiles = new Set<number>();
  let buf = '';
  let judged: string | null = null;
  let wordMistakes = 0;
  let missRecorded = false;
  // odd
  let cards: OddCard[] = [];
  const oddWrong = new Set<number>();
  const shelf: boolean[] = puzzle.words.map(() => false);
  let feedback: { text: string; kind: 'good' | 'bad' | 'info' } = { text: '', kind: 'info' };

  const wordAt = (i: number): ForgePuzzle['words'][number] => puzzle.words[i] as ForgePuzzle['words'][number];
  const cur = (): ForgePuzzle['words'][number] => wordAt(wi);

  function itemOf(w: ForgePuzzle['words'][number]): ContentItem {
    const found = w.itemId ? ctx.content.get(w.itemId) : undefined;
    if (found) return found;
    const m = family.members.find((x) => x.text === w.text) ?? { text: w.text, speak: w.speak, clue: w.clue };
    return memberItem(family, m);
  }

  const accepted = (): string[] => [cur().text, ...(item?.variants ?? [])];
  const nextBlank = (): number => blanks.find((p) => !filled.has(p)) ?? -1;
  const strikeWord = (): string => puzzle.rootTap?.word ?? '';
  const anchor = (): ForgePuzzle['words'][number] => wordAt(0);

  function say(text: string, kind: 'good' | 'bad' | 'info' = 'info'): void {
    feedback = { text, kind };
    if (feedbackEl) {
      feedbackEl.textContent = text;
      feedbackEl.dataset.kind = kind;
    }
  }

  function speak(target: ContentItem | undefined): void {
    if (!target) return;
    try {
      void Promise.resolve(ctx.tts.sayItem(target)).catch(() => undefined);
    } catch {
      /* no voice: the hint line carries the text */
    }
  }

  // ───────────── skeleton ─────────────

  const progressEl = h('div', { class: 'ct-forge-progress', testid: 'forge-progress' });
  const hearBtn = h('button', {
    type: 'button', class: 'ct-forge-hear', testid: 'forge-hear', tabindex: '-1', 'aria-label': T.hearLabel,
    onclick: () => { sfx('tap'); speakCurrent(); },
  }, h('span', { 'aria-hidden': 'true' }, '🔊'), h('span', null, T.hear));
  const promptEl = h('div', { class: 'ct-forge-prompt', testid: 'forge-prompt' });
  const ingotEls = rootLetters.map((_, i) => h('span', { class: 'ct-forge-ingot', testid: `forge-ingot-${i}` }));
  const anvilEl = h('button', {
    type: 'button', class: 'ct-forge-anvil', testid: 'forge-anvil', tabindex: '-1', 'aria-label': T.title,
    onclick: () => tapAnvil(),
  }, h('span', { class: 'ct-forge-anvil-top', 'aria-hidden': 'true' }, '🔨'));
  const forgeEl = h('div', { class: 'ct-forge-fire', testid: 'forge-fire' },
    h('div', { class: 'ct-forge-ingots', role: 'group', 'aria-label': T.rootLabel }, ingotEls), anvilEl);
  const clueEl = h('div', { class: 'ct-forge-clue', testid: 'forge-clue' });
  const hintEl = h('div', { class: 'ct-forge-hint', testid: 'forge-hint' });
  const workEl = h('div', { class: 'ct-forge-work', testid: 'forge-work' });
  const feedbackEl = h('div', { class: 'ct-forge-feedback', testid: 'forge-feedback', role: 'status', 'aria-live': 'polite' });
  const shelfEls = puzzle.words.map((_, i) => h('span', { class: 'ct-forge-plaque', testid: `forge-shelf-${i}`, 'data-filled': 'false' }));
  const shelfEl = h('div', { class: 'ct-forge-shelf', testid: 'forge-shelf', role: 'group', 'aria-label': T.shelfLabel }, shelfEls);
  const trophiesEl = h('div', { class: 'ct-forge-trophies', testid: 'forge-trophies' });
  const root = h('div', { class: ['ct-forge', `ct-forge-${tier}`], testid: 'ct-forge', 'data-tier': tier, 'data-family': family.id },
    h('div', { class: 'ct-forge-head' }, progressEl, hearBtn),
    promptEl, forgeEl, clueEl, hintEl, workEl, feedbackEl, shelfEl, trophiesEl);
  stage.replaceChildren(root);

  // ───────────── render ─────────────

  function stepLabel(): string {
    return phase === 'word' ? `word-${wi}` : phase;
  }

  function renderIngots(): void {
    ingotEls.forEach((el, i) => {
      const state = rootOpen ? 'open' : tier === 'diamond' ? 'hidden' : 'locked';
      const hitHere = phase === 'strike' && puzzle.rootTap?.rootIdx.some((p) => hit.has(p) && puzzle.rootTap?.rootIdx.indexOf(p) === i);
      el.dataset.state = hitHere ? 'open' : state;
      el.classList.toggle('is-open', el.dataset.state === 'open');
      const letter = rootLetters[i] as string;
      el.textContent = state === 'hidden' ? '?' : letter;
      el.setAttribute('aria-label', state === 'hidden' ? T.rootHidden : el.dataset.state === 'open' ? T.ingotOpenAria(letter) : T.ingotAria(letter));
    });
  }

  function promptText(): string {
    if (phase === 'strike') return T.promptStrike;
    if (phase === 'root') return T.promptRoot;
    if (phase === 'odd') return T.promptOdd;
    if (tier === 'stone') return blanks.length === 0 ? T.promptAnvil : T.promptStone;
    return tier === 'iron' ? T.promptIron : T.promptDiamond;
  }

  const letterBox = (cls: string, testid: string, text: string, state?: string): HTMLElement =>
    h('span', { class: cls, testid, ...(state ? { 'data-state': state } : {}) }, text);

  function renderWork(): void {
    if (phase === 'strike') {
      const ls = letters(strikeWord());
      workEl.replaceChildren(h('div', { class: 'ct-forge-letters', testid: 'forge-strike', role: 'group' },
        ls.map((ch, i) => h('button', {
          type: 'button', class: ['ct-forge-letter', hit.has(i) && 'is-hit'], testid: `forge-rt-${i}`, tabindex: '-1',
          'aria-label': ch, disabled: hit.has(i) || locked || done, onclick: () => tapStrike(i),
        }, ch))));
      return;
    }
    if (phase === 'root') {
      workEl.replaceChildren(h('div', { class: 'ct-forge-typed', testid: 'forge-typed', role: 'img', 'aria-label': T.typedLabel }, buf));
      return;
    }
    if (phase === 'odd') {
      workEl.replaceChildren(h('div', { class: 'ct-forge-cards', testid: 'forge-cards', role: 'group', 'aria-label': T.oddLabel },
        cards.map((c, i) => h('button', {
          type: 'button', class: ['ct-forge-card', oddWrong.has(i) && 'is-wrong'], testid: `forge-odd-${i}`, tabindex: '-1',
          disabled: oddWrong.has(i) || locked || done, onclick: () => tapOdd(i),
        }, c.text))));
      return;
    }
    if (phase === 'done') return;
    if (tier === 'stone') {
      const next = nextBlank();
      const slots = wordLetters.map((ch, p) => {
        if (rootIdx.includes(p)) return letterBox('ct-forge-slot is-root', `forge-slot-${p}`, ch, 'root');
        const f = filled.get(p);
        return letterBox(['ct-forge-slot', f ? 'is-filled' : '', p === next && !locked ? 'is-next' : ''].filter(Boolean).join(' '),
          `forge-slot-${p}`, f ?? '', f ? 'filled' : 'blank');
      });
      const tiles = (cur().tiles ?? []).map((ch, j) => h('button', {
        type: 'button', class: ['ct-forge-tile', usedTiles.has(j) && 'is-used'], testid: `forge-tile-${j}`, tabindex: '-1',
        'aria-label': ch, disabled: usedTiles.has(j) || locked || done || next < 0, onclick: () => tapTile(j),
      }, ch));
      const parts: HTMLElement[] = [h('div', { class: 'ct-forge-slots', testid: 'forge-slots', role: 'group', 'aria-label': T.slotLabel }, slots)];
      if (tiles.length > 0) parts.push(h('div', { class: 'ct-forge-tray', testid: 'forge-tray', role: 'group', 'aria-label': T.tilesLabel }, tiles));
      workEl.replaceChildren(...parts);
      return;
    }
    workEl.replaceChildren(h('div', { class: 'ct-forge-typed', testid: 'forge-typed', role: 'img', 'aria-label': T.typedLabel }, buf));
  }

  function render(): void {
    root.setAttribute('data-step', stepLabel());
    progressEl.textContent = phase === 'word' ? T.wordOf(wi + 1, puzzle.words.length) : T.title;
    promptEl.textContent = promptText();
    renderIngots();
    const showClue = phase === 'word' || phase === 'root';
    const clueWord = phase === 'root' ? anchor() : phase === 'word' ? cur() : null;
    clueEl.hidden = !showClue;
    clueEl.textContent = clueWord ? `${T.clueLabel}: ${clueWord.clue}` : '';
    hearBtn.hidden = !(phase === 'word' || phase === 'root' || phase === 'strike');
    const hintNeeded = !ctx.tts.available() && ((phase === 'root') || (phase === 'word' && typedTier));
    hintEl.hidden = !hintNeeded;
    hintEl.textContent = hintNeeded ? `${T.noVoice} ${phase === 'root' ? anchor().text : cur().text}` : '';
    anvilEl.disabled = !(phase === 'word' && tier === 'stone' && blanks.length === 0 && !locked && !done);
    shelfEls.forEach((el, i) => {
      const on = shelf[i] === true;
      el.dataset.filled = String(on);
      el.classList.toggle('is-filled', on);
      el.textContent = on ? wordAt(i).text : '';
      if (on) el.setAttribute('aria-label', T.shelfAria(wordAt(i).text)); else el.removeAttribute('aria-label');
    });
    const shelved = ctx.store.get().citadel.families.length;
    trophiesEl.textContent = T.trophies(shelved, SHELF_GOAL);
    trophiesEl.classList.toggle('is-new', trophy);
    renderWork();
    feedbackEl.textContent = feedback.text;
    feedbackEl.dataset.kind = feedback.kind;
  }

  // ───────────── effects ─────────────

  function sparks(from: Element | null | undefined, count = 20): void {
    if (!from || done || prefersReducedMotion()) return;
    void burstFrom(root, from, { count, palette: [...SPARKS], spread: 110 });
  }

  function strikeFx(): void {
    sfx('hammer');
    anvilEl.classList.remove('is-strike');
    void anvilEl.offsetWidth;
    anvilEl.classList.add('is-strike');
    later(() => anvilEl.classList.remove('is-strike'), 450);
    sparks(anvilEl);
  }

  function flash(id: string, cls: string): void {
    const el = root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    later(() => el.classList.remove(cls), 450);
  }

  /** One mistake: a lantern goes out. A word of the run also counts as one miss for its item (once). */
  function mistake(): void {
    wordMistakes += 1;
    if (phase === 'word' && item && !missRecorded) {
      missRecorded = true;
      env.record(item, 'wrong');
    }
    const left = env.loseLantern();
    if (left <= 0) {
      done = true;
      env.keyboard(false);
      render();
    }
  }

  function speakCurrent(): void {
    if (phase === 'strike') speak(itemOf(wordAt(Math.max(0, puzzle.words.findIndex((w) => w.text === strikeWord())))));
    else if (phase === 'root') speak(itemOf(anchor()));
    else speak(item);
  }

  // ───────────── steps ─────────────

  function startWord(i: number): void {
    wi = i;
    phase = 'word';
    locked = false;
    const w = cur();
    item = itemOf(w);
    wordLetters = letters(w.text);
    rootIdx = rootIndices(w.text, family.root) ?? [];
    blanks = wordLetters.map((_, p) => p).filter((p) => !rootIdx.includes(p));
    filled.clear();
    usedTiles.clear();
    buf = '';
    judged = null;
    wordMistakes = 0;
    missRecorded = false;
    env.keyboard(typedTier);
    say('', 'info');
    render();
    speak(item);
  }

  function startOdd(): void {
    phase = 'odd';
    locked = false;
    oddWrong.clear();
    const rng = createRng(env.seed + 101);
    const others = rng.shuffle(puzzle.words.map((w) => w.text)).slice(0, 2);
    cards = rng.shuffle<OddCard>([
      ...others.map((text) => ({ text, intruder: false })),
      { text: puzzle.intruder?.text ?? '', intruder: true },
    ]);
    env.keyboard(false);
    say('', 'info');
    render();
  }

  function finishRun(): void {
    phase = 'done';
    done = true;
    env.keyboard(false);
    const lost = 3 - env.lanterns();
    trophy = lost === 0 && !ctx.store.get().citadel.families.includes(family.id);
    sfx('level-up');
    say(trophy ? T.trophyWon : T.allDone, 'good');
    root.classList.add('is-complete');
    render();
    later(() => env.finish({ completed: true, correctWords: forged, familyId: family.id }), FINISH_MS);
  }

  function nextStep(): void {
    if (done) return;
    if (wi + 1 < puzzle.words.length) startWord(wi + 1);
    else if (tier === 'diamond' && puzzle.intruder) startOdd();
    else finishRun();
  }

  function completeWord(): void {
    forged += 1;
    locked = true;
    shelf[wi] = true;
    if (wordMistakes === 0 && item) env.record(item, tier === 'stone' && blanks.length === 0 ? 'chosen' : 'produced');
    env.keyboard(false);
    strikeFx();
    say(T.wordDone, 'good');
    render();
    flash(`forge-shelf-${wi}`, 'is-land');
    later(nextStep, STEP_MS);
  }

  // ───────────── the handlers (real taps and the test bridge go through these) ─────────────

  function tapStrike(i: number): void {
    const rt = puzzle.rootTap;
    if (phase !== 'strike' || !rt || done || locked || hit.has(i)) return;
    if (!rt.rootIdx.includes(i)) {
      sfx('wrong');
      say(T.wrongRootLetter, 'bad');
      render();
      flash(`forge-rt-${i}`, 'is-shake');
      mistake();
      return;
    }
    hit.add(i);
    sfx('tap');
    if (rt.rootIdx.every((p) => hit.has(p))) {
      rootOpen = true;
      locked = true;
      strikeFx();
      say(T.strikeGood, 'good');
      render();
      later(() => { if (!done) startWord(0); }, STEP_MS);
      return;
    }
    say('', 'info');
    render();
  }

  function tapTile(j: number): void {
    if (phase !== 'word' || tier !== 'stone' || done || locked || usedTiles.has(j)) return;
    const at = nextBlank();
    const ch = cur().tiles?.[j];
    if (at < 0 || ch === undefined) return;
    if (ch !== wordLetters[at]) {
      sfx('wrong');
      say(T.wrongTile, 'bad');
      render();
      flash(`forge-tile-${j}`, 'is-shake');
      mistake();
      return;
    }
    usedTiles.add(j);
    filled.set(at, ch);
    sfx('place');
    if (nextBlank() < 0) {
      completeWord();
      return;
    }
    say('', 'info');
    render();
    flash(`forge-slot-${at}`, 'is-land');
  }

  /** A stone word whose letters are all root: the child strikes the anvil (recognised, not built). */
  function tapAnvil(): void {
    if (phase !== 'word' || tier !== 'stone' || blanks.length > 0 || done || locked) return;
    completeWord();
  }

  function tapOdd(i: number): void {
    const c = cards[i];
    if (phase !== 'odd' || !c || done || locked || oddWrong.has(i)) return;
    if (c.intruder) {
      locked = true;
      sfx('case-closed');
      sparks(root.querySelector(`[data-testid="forge-odd-${i}"]`), 14);
      say(T.oddGood, 'good');
      render();
      later(finishRun, STEP_MS);
      return;
    }
    oddWrong.add(i);
    sfx('wrong');
    say(T.oddWrong, 'bad');
    render();
    mistake();
  }

  const regularize = (s: string): string => [...s].map(toRegularForm).join('');

  function onText(value: string): void {
    if (done || locked) return;
    if (!((phase === 'root') || (phase === 'word' && typedTier))) return;
    const submitted = value.endsWith('\n');
    const v = value.replace(/\s/g, '');
    buf = v;
    const typedEl = workEl.querySelector('[data-testid="forge-typed"]');
    if (typedEl) typedEl.textContent = v;
    if (phase === 'root') {
      const want = regularize(family.root);
      if (regularize(v) === want) {
        rootOpen = true;
        locked = true;
        env.keyboard(false);
        strikeFx();
        say(T.rootFound, 'good');
        render();
        later(() => { if (!done) startWord(0); }, STEP_MS);
        return;
      }
      if (v.length < want.length && !(submitted && v.length > 0)) { judged = null; return; }
      if (judged === v) return;
      judged = v;
      sfx('wrong');
      say(T.wrongRoot, 'bad');
      flash('forge-typed', 'is-shake');
      mistake();
      return;
    }
    const ok = accepted();
    if (ok.includes(v)) {
      completeWord();
      return;
    }
    if (v.length < cur().text.length && !(submitted && v.length > 0)) { judged = null; return; }
    if (judged === v) return;
    judged = v;
    sfx('wrong');
    say(T.wrongWord, 'bad');
    flash('forge-typed', 'is-shake');
    mistake();
  }

  // ───────────── the test bridge ─────────────

  function keysFor(want: string): StationTap[] {
    const prefix = want.startsWith(buf);
    const back: StationTap[] = prefix ? [] : [...buf].map(() => ({ testid: 'key-backspace' }));
    return [...back, ...[...want].slice(prefix ? [...buf].length : 0).map((c) => ({ testid: `key-${c}` }))];
  }

  function solution(): StationTap[] {
    if (done || locked) return [];
    if (phase === 'strike') {
      return (puzzle.rootTap?.rootIdx ?? []).filter((p) => !hit.has(p)).map((p) => ({ testid: `forge-rt-${p}` }));
    }
    if (phase === 'root') return keysFor(family.root);
    if (phase === 'odd') {
      const k = cards.findIndex((c) => c.intruder);
      return k < 0 ? [] : [{ testid: `forge-odd-${k}` }];
    }
    if (phase !== 'word') return [];
    if (tier !== 'stone') return keysFor(cur().text);
    if (blanks.length === 0) return [{ testid: 'forge-anvil' }];
    const taken = new Set(usedTiles);
    const taps: StationTap[] = [];
    for (const p of blanks) {
      if (filled.has(p)) continue;
      const j = (cur().tiles ?? []).findIndex((ch, k) => !taken.has(k) && ch === wordLetters[p]);
      if (j < 0) return taps;
      taken.add(j);
      taps.push({ testid: `forge-tile-${j}` });
    }
    return taps;
  }

  function wrongTap(): StationTap | null {
    if (done || locked) return null;
    if (phase === 'strike') {
      const rt = puzzle.rootTap;
      const i = letters(strikeWord()).findIndex((_, k) => !rt?.rootIdx.includes(k) && !hit.has(k));
      return i < 0 ? null : { testid: `forge-rt-${i}` };
    }
    if (phase === 'odd') {
      const k = cards.findIndex((c, i) => !c.intruder && !oddWrong.has(i));
      return k < 0 ? null : { testid: `forge-odd-${k}` };
    }
    if (phase === 'word' && tier === 'stone') {
      const at = nextBlank();
      if (at < 0) return null;
      const j = (cur().tiles ?? []).findIndex((ch, k) => !usedTiles.has(k) && ch !== wordLetters[at]);
      return j < 0 ? null : { testid: `forge-tile-${j}` };
    }
    return null;
  }

  function perform(t: StationTap): void {
    const id = t.testid;
    if (id.startsWith('forge-rt-')) tapStrike(Number(id.slice('forge-rt-'.length)));
    else if (id.startsWith('forge-tile-')) tapTile(Number(id.slice('forge-tile-'.length)));
    else if (id.startsWith('forge-odd-')) tapOdd(Number(id.slice('forge-odd-'.length)));
    else if (id === 'forge-anvil') tapAnvil();
    else if (id === 'key-backspace') onText(buf.slice(0, -1));
    else if (id.startsWith('key-')) onText(buf + id.slice('key-'.length));
  }

  // ───────────── start ─────────────

  if (phase === 'word') startWord(0);
  else {
    env.keyboard(phase === 'root');
    render();
    speak(phase === 'root' ? itemOf(anchor()) : undefined);
  }

  return {
    onText,
    autoAnswer(correct) {
      if (done || locked) return;
      if (correct) {
        for (const t of solution()) perform(t);
        return;
      }
      const bad = wrongTap();
      if (bad) { perform(bad); return; }
      if (phase === 'root') {
        onText(rootLetters[0] === 'א' ? 'תתת' : 'אאא');
      } else if (phase === 'word' && typedTier) {
        const want = [...cur().text];
        want[0] = want[0] === 'ת' ? 'א' : 'ת';
        onText(want.join(''));
      } else {
        mistake();
      }
    },
    solution,
    wrongTap,
    dispose() {
      done = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      try { ctx.tts.cancel(); } catch { /* nothing speaking */ }
      env.keyboard(false);
      stage.replaceChildren();
    },
  };
};
