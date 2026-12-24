/**
 * זירת האיות: the citadel station arena (spelling-advanced-gameplay §3.5; plan 2026-12-23 §C, task U-ARENA).
 *
 * Endless waves of 4 words until the 3 lanterns are out, capped at 3 minutes (ARENA.maxMs). Each word runs as one real
 * exercise overlay (scramble in waves 1-2, hear-tiles in 3-4, hear-type from 5; iron and diamond start further on: the
 * core builder decides) through `ctx.runExercise`, so the tiles, the in-game keyboard, the voice and the juice are the
 * ones the child knows. Between two words the arena shows the 4 gates, the creature that was knocked back (or that
 * got through), the score, the combo torches and the personal best.
 *
 * Rules (the numbers live in core/citadel/arena.ts):
 * - The fuse is the overlay's own (`opts.timer`, so the child sees it burn, and the test hooks' fuse() / expireFuse()
 *   drive it). Its length is arenaLimitMs: the child's own limit for the exercise type x the wave's factor (5% faster
 *   per wave), never below the key's comfort floor. With `settings.timers === false` the overlay gets no timer at all
 *   and the host's fuse slot stays empty: the arena is then a pure accuracy game.
 * - A wrong word or a burnt fuse costs a lantern and resets the streak. A wrong word is recorded as a miss (the night
 *   must see it); a timeout records NOTHING (speed is fluency, not knowledge: gameplay §2.3). A correct word is
 *   recorded as 'produced' (built from tiles or typed), never a fast track.
 * - Score: 10 x combo per correct word, combo = 1 + one per 3 correct in a row, at most x3 (two torches).
 * - The timer adaptation (ADR-0047) sees every arena answer like any timed fight: samples, relax after a miss.
 * - When the last lantern goes out the station reports its score in the same tick, so the run's best is kept.
 *
 * Test bridge: `data-step` is "wave-<n>-word-<i>". autoAnswer answers the open overlay through the exercise bridge
 * (the same handlers as real taps) and skips the short pause between words; solution() is the taps of the open exercise.
 */
import { answerCurrent } from '../../../app/exercise-bridge';
import { misconceptionDistractors } from '../../../content/misconceptions';
import { citadelPool } from '../../../core/citadel';
import { ARENA, arenaLimitMs, arenaWordScore, buildArenaWave } from '../../../core/citadel/arena';
import { generateExercise } from '../../../core/exercises/generate';
import { letters, toRegularForm } from '../../../core/hebrew';
import { createRng } from '../../../core/rng';
import { onTimedWrong, onTimeout, recordTimerSample, timerKeyOf } from '../../../core/timer';
import type {
  ArenaWave, ContentItem, ExerciseContext, ExerciseOutcome, ExerciseSpec, SaveState, TimerKey,
} from '../../../core/types';
import { mobPortraitSvg } from '../../../art/ui';
import { CITADEL_ARENA as T } from '../../../i18n/citadel/arena';
import { stoneButton } from '../../components/button';
import { burstFrom, confettiRain, PARTICLE_PALETTES } from '../../components/feedback';
import { h, markup, pulse } from '../../dom';
import { mobKindFor } from '../../format';
import type { StationFactory, StationTap } from './station-api';
import './arena.css';

/** The pauses around a word, in ms of wall time (the exercise overlay has its own feedback time). */
export const ARENA_BEAT = { intro: 1300, word: 750, wave: 1400, end: 1500 } as const;
/** The chip the overlay shows: "משימה". The overlay has no arena context and its type is not ours to extend. */
export const ARENA_CONTEXT: ExerciseContext = 'quest';

type GateState = 'waiting' | 'running' | 'knocked' | 'escaped';
type Phase = 'beat' | 'playing' | 'ended';

/** The multiplier of the next correct word given the streak so far (1, 2 or 3). */
export function comboOf(streak: number): number {
  return Math.min(ARENA.maxCombo, 1 + Math.floor(Math.max(0, streak) / ARENA.comboEvery));
}

/** The timer adaptation of one arena answer (the same rules as flow.adaptTimer, kept here so no flow chain is loaded). */
function adapt(s: SaveState, o: ExerciseOutcome, timed: boolean): void {
  if (o.timedOut) onTimeout(s, timerKeyOf(o.spec));
  else if (o.correct) recordTimerSample(s, o.spec, o.timeMs, { timed, context: ARENA_CONTEXT });
  else if (timed) onTimedWrong(s, timerKeyOf(o.spec));
}

/** The tray tile ids that spell `answer` in order (skipping the `used` tiles), or null when a letter has no tile. */
function tileTaps(tiles: readonly string[], answer: string | readonly string[], usedIds: Iterable<number> = []): StationTap[] | null {
  const used = new Set<number>(usedIds);
  const taps: StationTap[] = [];
  for (const l of typeof answer === 'string' ? letters(answer) : answer) {
    let id = tiles.findIndex((t, i) => !used.has(i) && t === l);
    if (id < 0) id = tiles.findIndex((t, i) => !used.has(i) && toRegularForm(t) === toRegularForm(l));
    if (id < 0) return null;
    used.add(id);
    taps.push({ testid: `tile-${id}` });
  }
  return taps;
}

/** The taps that solve an arena exercise from scratch (tiles or the in-game keyboard, then the submit key). */
export function arenaTaps(spec: ExerciseSpec): StationTap[] {
  if (spec.type === 'scramble' || spec.type === 'hear-tiles') {
    const taps = tileTaps(spec.tiles, spec.answer);
    return taps ? [...taps, { testid: 'exercise-submit' }] : [];
  }
  if (spec.type === 'hear-type') return [...Array.from(spec.answer).map((ch) => ({ testid: `key-${ch}` })), { testid: 'key-submit' }];
  return [];
}

/**
 * The taps that solve the open arena exercise from the overlay's current state (the test bridge's solution): the tiles
 * still missing after a correct start (else the placed tiles are taken back first), the rest of a correct typed start.
 */
export function arenaSolution(spec: ExerciseSpec, doc: Document = document): StationTap[] {
  if (spec.type === 'scramble' || spec.type === 'hear-tiles') {
    const placed = [...doc.querySelectorAll('[data-testid^="placed-"]')]
      .map((e) => Number(e.getAttribute('data-testid')!.slice(7)))
      .filter((n) => Number.isInteger(n) && n >= 0 && n < spec.tiles.length);
    if (placed.length === 0) return arenaTaps(spec);
    const want = letters(spec.answer);
    const same = (a: string, b: string | undefined): boolean => b !== undefined && toRegularForm(a) === toRegularForm(b);
    if (placed.every((n, i) => same(spec.tiles[n]!, want[i]))) {
      const rest = tileTaps(spec.tiles, [...want].slice(placed.length), placed);
      if (rest) return [...rest, { testid: 'exercise-submit' }];
    }
    // a wrong start: take the placed tiles back (last first), then build it
    return [...placed].reverse().map((n) => ({ testid: `placed-${n}` }));
  }
  if (spec.type === 'hear-type') {
    const typed = (doc.querySelector('[data-testid="typed-line"]')?.textContent ?? '').trim();
    if (typed.length > 0 && spec.answer.startsWith(typed)) {
      return [...Array.from(spec.answer.slice(typed.length)).map((ch) => ({ testid: `key-${ch}` })), { testid: 'key-submit' }];
    }
  }
  return arenaTaps(spec);
}

/**
 * One tap of a wrong answer to the open arena exercise, read from the overlay as it is now (the test bridge's wrongTap;
 * the caller taps it and asks again): the tiles in reverse order then submit, or one wrong letter then submit, and the
 * feedback's continue button once the miss shows. null when no wrong answer can be built (all tiles alike).
 */
export function arenaWrongTap(spec: ExerciseSpec, doc: Document = document): StationTap | null {
  if (doc.querySelector('[data-testid="exercise-continue"]')) return { testid: 'exercise-continue' };
  if (spec.type === 'scramble' || spec.type === 'hear-tiles') {
    const right = tileTaps(spec.tiles, spec.answer);
    if (!right) return null;
    const wrong = [...right].reverse();
    const word = (taps: StationTap[]): string => taps.map((t) => spec.tiles[Number(t.testid.slice(5))]).join('');
    if (word(wrong) === word(right)) return null;
    const placed = doc.querySelectorAll('[data-testid^="placed-"]').length;
    return placed < wrong.length ? wrong[placed]! : { testid: 'exercise-submit' };
  }
  if (spec.type === 'hear-type') {
    const typed = (doc.querySelector('[data-testid="typed-line"]')?.textContent ?? '').trim();
    if (typed.length > 0) return { testid: 'key-submit' };
    return { testid: letters(spec.answer)[0] === 'ש' ? 'key-ת' : 'key-ש' };
  }
  return null;
}

export const createArenaStation: StationFactory = (env) => {
  const { ctx, stage } = env;
  const rng = createRng(env.seed);
  const bestAtStart = Math.max(0, Math.floor(ctx.store.get().citadel.arenaBest));
  const timersOn = (): boolean => ctx.store.get().settings.timers !== false;

  // ───────── state ─────────
  let phase: Phase = 'beat';
  let wave: ArenaWave | null = null;
  let waveNo = 0;
  let wordIdx = 0;
  let streak = 0;
  let score = 0;
  let correctWords = 0;
  let celebratedBest = false;
  let startedAt: number | null = null;
  let lastWaveIds = new Set<string>();
  let current: { spec: ExerciseSpec; item: ContentItem; timed: boolean } | null = null;
  let beat: { timer: ReturnType<typeof setTimeout>; fn: () => void } | null = null;
  const gates: { el: HTMLElement; state: GateState }[] = [];

  // ───────── DOM ─────────
  const waveChip = h('span', { class: 'ar-wave pixel', testid: 'ar-wave' });
  const scoreNum = h('span', { class: 'ar-score-num pixel', testid: 'ar-score', role: 'status' }, '0');
  const comboChip = h('span', { class: 'ar-combo', testid: 'ar-combo' });
  const bestLine = h('p', { class: 'ar-best', testid: 'ar-best' });
  const torch = (n: number): HTMLElement => h('span', { class: 'ar-torch', testid: `ar-torch-${n}`, 'data-lit': 'false', 'aria-hidden': 'true' },
    h('i', { class: 'ar-flame' }), h('i', { class: 'ar-stick' }));
  const torches = [torch(1), torch(2)];
  const pips = [0, 1, 2].map(() => h('i', { class: 'ar-pip', 'data-on': 'false' }));
  const torchRow = h('div', { class: 'ar-torches', testid: 'ar-torches', role: 'img', 'aria-label': T.torchesAria },
    h('span', { class: 'ar-torch-pair' }, torches), h('span', { class: 'ar-pips', testid: 'ar-pips', role: 'img', 'aria-label': T.streakAria }, pips));
  const gateRow = h('div', { class: 'ar-gates', testid: 'ar-gates', role: 'group', 'aria-label': T.gatesAria });
  const msg = h('p', { class: 'ar-msg', testid: 'ar-msg', role: 'status', 'aria-live': 'polite' }, T.intro);
  const banner = h('div', { class: 'ar-banner pixel', testid: 'ar-banner', 'aria-hidden': 'true' });
  const pop = h('div', { class: 'ar-pop pixel', testid: 'ar-pop', 'aria-hidden': 'true' });

  const root = h('div', {
    class: ['ct-arena', `is-${env.tier}`], testid: 'ct-arena', 'data-tier': env.tier, 'data-step': 'wave-1-word-1',
    'data-timers': timersOn() ? '1' : '0', 'data-phase': 'beat',
  },
  h('p', { class: 'ar-prompt', testid: 'ar-prompt' }, T.prompt),
  h('div', { class: 'ar-hud' }, waveChip, h('div', { class: 'ar-score-box' }, h('span', { class: 'ar-score-label' }, T.score), scoreNum), comboChip),
  bestLine, torchRow, h('div', { class: 'ar-field' }, gateRow, banner, pop), msg);
  stage.replaceChildren(root);

  // ───────── helpers ─────────
  const say = (text: string): void => { msg.textContent = text; };
  const stepLabel = (): string => `wave-${Math.max(1, waveNo)}-word-${wordIdx + 1}`;

  function later(fn: () => void, ms: number): void {
    const run = (): void => { beat = null; fn(); };
    beat = { timer: setTimeout(run, ms), fn: run };
  }

  function setPhase(p: Phase): void {
    phase = p;
    root.dataset.phase = p;
  }

  function renderScore(): void {
    scoreNum.textContent = String(score);
    scoreNum.dataset.score = String(score);
    scoreNum.setAttribute('aria-label', T.scoreAria(score, correctWords));
    const shown = Math.max(bestAtStart, score);
    bestLine.textContent = shown > 0 ? T.best(shown) : T.noBest;
    bestLine.dataset.best = String(shown);
  }

  function renderCombo(): void {
    const mult = comboOf(streak);
    comboChip.textContent = T.combo(mult);
    comboChip.dataset.combo = String(mult);
    comboChip.dataset.streak = String(streak);
    comboChip.classList.toggle('is-hot', mult > 1);
    torches.forEach((t, i) => {
      const lit = mult > i + 1;
      t.dataset.lit = String(lit);
      t.classList.toggle('is-lit', lit);
    });
    const filled = mult >= ARENA.maxCombo ? ARENA.comboEvery : streak % ARENA.comboEvery;
    pips.forEach((p, i) => { p.dataset.on = String(i < filled); p.classList.toggle('is-on', i < filled); });
  }

  function setGate(i: number, state: GateState): void {
    const g = gates[i];
    if (!g) return;
    g.state = state;
    g.el.dataset.state = state;
    g.el.setAttribute('aria-label', T.gateLabel(i + 1, state));
  }

  function renderGates(w: ArenaWave): void {
    gates.length = 0;
    const els = w.items.map((it, i) => {
      const el = h('div', { class: 'ar-gate', testid: `ar-gate-${i}`, 'data-state': 'waiting', role: 'img', 'aria-label': T.gateLabel(i + 1, 'waiting') },
        h('span', { class: 'ar-arch', 'aria-hidden': 'true' }),
        h('span', { class: 'ar-creature', 'aria-hidden': 'true' }, markup(mobPortraitSvg(mobKindFor(it.itemId)), 'ar-creature-art')));
      gates.push({ el, state: 'waiting' });
      return el;
    });
    gateRow.replaceChildren(...els);
    gateRow.style.setProperty('--gates', String(Math.max(1, els.length)));
  }

  // ───────── the end ─────────
  function finishRun(completed: boolean): void {
    if (phase === 'ended') return;
    setPhase('ended');
    if (beat) { clearTimeout(beat.timer); beat = null; }
    env.finish({ completed, correctWords, score });
  }

  // ───────── waves ─────────
  function wordPool(): ContentItem[] {
    return citadelPool(ctx.store.get(), ctx.content.all(), ctx.now()).filter((c) => c.kind === 'word');
  }

  /** The next wave: fresh words first (not in the last wave), then the whole pool, then, with no known word at all, ungated. */
  function buildWave(index: number): ArenaWave {
    const pool = wordPool();
    const levelOf = (id: string): number => ctx.store.get().progress[id]?.level ?? 0;
    let w = buildArenaWave(pool.filter((c) => !lastWaveIds.has(c.id)), index, env.tier, rng, levelOf);
    if (w.items.length < ARENA.wordsPerWave) {
      const all = buildArenaWave(pool, index, env.tier, rng, levelOf);
      if (all.items.length > w.items.length) w = all;
    }
    if (w.items.length === 0) w = buildArenaWave(pool, index, env.tier, rng);
    return w;
  }

  /** Builds and shows the next wave; false when there is no word for it (the run is over or shows the empty state). */
  function startWave(): boolean {
    const w = buildWave(waveNo + 1);
    if (w.items.length === 0) {
      if (waveNo === 0) showEmpty();
      else finishRun(true);
      return false;
    }
    waveNo += 1;
    wave = w;
    wordIdx = 0;
    lastWaveIds = new Set(w.items.map((i) => i.itemId));
    root.dataset.wave = String(waveNo);
    root.dataset.step = stepLabel();
    waveChip.textContent = T.wave(waveNo);
    waveChip.dataset.wave = String(waveNo);
    renderGates(w);
    banner.textContent = T.waveStart(waveNo);
    pulse(banner, 'is-slam', 1300);
    say(waveNo === 1 ? T.intro : T.wordOf(1, w.items.length));
    return true;
  }

  function leaveEmpty(): void {
    env.finish({ completed: false, correctWords: 0, score: 0 });
  }

  function showEmpty(): void {
    setPhase('ended');
    root.dataset.empty = '1';
    gateRow.replaceChildren();
    say(T.empty);
    const done = stoneButton({
      testid: 'ar-empty-done', label: T.emptyDone, aria: T.emptyDoneLabel, variant: 'green', big: true,
      onClick: () => { leaveEmpty(); },
    });
    root.append(done);
  }

  // ───────── one word ─────────
  function playWord(): void {
    if (phase === 'ended' || !wave) return;
    const entry = wave.items[wordIdx];
    const item = entry ? ctx.content.get(entry.itemId) : undefined;
    if (!entry || !item) {
      // an item that left the content pool in the meantime: its gate is simply empty, play on
      setGate(wordIdx, 'knocked');
      afterWord();
      return;
    }
    if (startedAt === null) startedAt = ctx.clock.now();
    const spec = generateExercise(item, entry.type, { rng, pool: ctx.content.all(), tts: ctx.tts.available(), misconceptions: misconceptionDistractors });
    const key: TimerKey = timerKeyOf(spec);
    const timer = timersOn() ? { key, limitMs: arenaLimitMs(ctx.store.get(), spec, wave.limitFactor) } : null;
    current = { spec, item, timed: timer !== null };
    root.dataset.step = stepLabel();
    root.dataset.type = spec.type;
    setPhase('playing');
    setGate(wordIdx, 'running');
    say(T.wordOf(wordIdx + 1, wave.items.length));
    const total = wave.items.length;
    ctx.runExercise(spec, { context: ARENA_CONTEXT, progress: { index: wordIdx, total }, heartsAtStake: false, timer }).then(
      (o) => onOutcome(o),
      (e) => { console.error(e); current = null; finishRun(false); },
    );
  }

  function onOutcome(o: ExerciseOutcome): void {
    const cur = current;
    current = null;
    if (phase === 'ended' || !cur) return;
    ctx.store.update((s) => { adapt(s, o, cur.timed); });
    if (o.correct && o.timedOut !== true) onCorrect(cur.item);
    else onMiss(cur.item, o.timedOut === true);
  }

  function onCorrect(item: ContentItem): void {
    const gain = arenaWordScore(streak);
    const before = comboOf(streak);
    streak += 1;
    score += gain;
    correctWords += 1;
    env.record(item, 'produced');
    const gate = gates[wordIdx];
    setGate(wordIdx, 'knocked');
    renderScore();
    renderCombo();
    pop.textContent = T.points(gain);
    pulse(pop, 'is-pop', 900);
    pulse(scoreNum, 'is-bump', 450);
    if (gate) void burstFrom(root, gate.el, { palette: PARTICLE_PALETTES.gold, count: 16 });
    const after = comboOf(streak);
    if (after > before) {
      ctx.audio.sfx('combo');
      const t = torches[after - 2];
      if (t) pulse(t, 'is-ignite', 900);
      say(T.torchLit(after));
    } else {
      say(T.knockedLine(correctWords - 1));
    }
    if (!celebratedBest && bestAtStart > 0 && score > bestAtStart) {
      celebratedBest = true;
      ctx.audio.sfx('combo');
      confettiRain(root, 36);
      pulse(bestLine, 'is-new', 1600);
      bestLine.dataset.new = '1';
      say(T.newBest);
    }
    afterWord();
  }

  /** A wrong word or a burnt fuse: one lantern, the streak starts again. Only a wrong word is a recorded miss. */
  function onMiss(item: ContentItem, timedOut: boolean): void {
    const hadCombo = comboOf(streak) > 1;
    streak = 0;
    renderCombo();
    env.record(item, timedOut ? 'timeout' : 'wrong');
    setGate(wordIdx, 'escaped');
    pulse(root, 'is-miss', 500);
    say(timedOut ? T.timedOut : hadCombo ? `${T.escaped}. ${T.torchOut}` : T.escaped);
    const left = env.loseLantern();
    if (left <= 0) {
      say(T.lastLantern);
      finishRun(false);
      return;
    }
    afterWord();
  }

  /** After a word: the cap, the next wave or the next word, each after a short look at the arena. */
  function afterWord(): void {
    if (phase === 'ended' || !wave) return;
    wordIdx += 1;
    setPhase('beat');
    if (startedAt !== null && ctx.clock.now() - startedAt >= ARENA.maxMs) {
      say(T.timeUp);
      confettiRain(root, 30);
      later(() => finishRun(true), ARENA_BEAT.end);
      return;
    }
    if (wordIdx >= wave.items.length) {
      later(() => { if (startWave()) later(playWord, ARENA_BEAT.wave); }, ARENA_BEAT.word);
      return;
    }
    root.dataset.step = stepLabel();
    later(playWord, ARENA_BEAT.word);
  }

  /** Cuts the pause short (the test bridge and nothing else). */
  function skipBeat(): void {
    const b = beat;
    if (!b) return;
    clearTimeout(b.timer);
    b.fn();
  }

  // ───────── go ─────────
  renderScore();
  renderCombo();
  if (startWave()) later(playWord, ARENA_BEAT.intro);

  // ───────── the test bridge ─────────
  return {
    autoAnswer(correct) {
      if (root.dataset.empty === '1') { leaveEmpty(); return; }
      if (phase === 'ended') return;
      // a wave change takes two pauses in a row
      for (let i = 0; i < 3 && phase === 'beat' && beat; i++) skipBeat();
      if (phase === 'playing') answerCurrent(correct);
    },
    solution() {
      return phase === 'playing' && current ? arenaSolution(current.spec) : [];
    },
    wrongTap() {
      return phase === 'playing' && current ? arenaWrongTap(current.spec) : null;
    },
    dispose() {
      phase = 'ended';
      current = null;
      if (beat) { clearTimeout(beat.timer); beat = null; }
      stage.replaceChildren();
    },
  };
};
