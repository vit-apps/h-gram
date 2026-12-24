/**
 * Exercise overlay: the heart of the game. One exercise, full screen, big
 * letters, our own keyboard (never an <input>), juicy feedback.
 *
 * It collects and checks one answer, plays the feedback, subtracts the heart
 * when `heartsAtStake`, and resolves with the outcome. Mastery, XP, drops and
 * the golden-apple offer are handled by the flow that called it (ui/flow.ts).
 *
 * With `opts.timer` a fuse burns next to the exercise (ADR-0047): running out is exactly a
 * regular miss (`timedOut: true`, `timeMs` = the limit). The fuse starts after the first
 * voice playback, pauses during every replay, and waits while the page is hidden.
 */
import type { AppCtx, ExerciseRunOptions } from '../../app/contracts';
import { exerciseClosed, exerciseShown } from '../../app/exercise-bridge';
import { checkAnswer } from '../../core/exercises/check';
import type {
  BlockId, CheckResult, ContentItem, ExerciseAnswer, ExerciseOutcome, ExerciseSpec, ExerciseType,
} from '../../core/types';
import { iconSvg } from '../../art/icons';
import { bgPatternCss, robotSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { spellRuleFor } from '../../content/misconceptions';
import { MATH_COMMON } from '../../i18n/math/common';
import { MATH_OVERLAY } from '../../i18n/math/overlay';
import { h, markup, pulse, sleep } from '../dom';
import { TextBuffer, TileTray, diffSegments, findMobCorrectWord, makeAnswerFor } from '../exercise-model';
import { BOSS_BY_BIOME, loseHeartNow } from '../flow';
import { mobKindFor } from '../format';
import { session } from '../session';
import { ensureTheme } from '../theme';
import { stoneButton } from '../components/button';
import { itemIcon } from '../components/icons';
import { burstFrom, floatWord, pick, PARTICLE_PALETTES } from '../components/feedback';
import { createFoe } from '../components/foe';
import type { FoeView } from '../components/foe';
import { createFuse, usableTimer } from '../components/fuse';
import type { FuseView } from '../components/fuse';
import { createHearts } from '../components/hearts';
import { flushToasts } from '../components/toast';
import { createHebrewKeyboard, keyboardSetDisabled, keyboardSetSubmit } from '../components/keyboard';
import { createTextLine, tileButton, wordWithBlank } from '../components/tiles';

/** What a type-specific builder gives the overlay. */
interface TypeUi {
  stage: HTMLElement;
  /** Keyboard / options area under the stage. */
  controls?: HTMLElement;
  /** The answer to submit, or null while the child has not answered yet. */
  getAnswer(): ExerciseAnswer | null;
  /** Show `answer` in the UI (used when a test hook answers for the child). */
  fill?(answer: ExerciseAnswer): void;
  /** After a wrong answer: show where the right answer is. */
  reveal?(): void;
  /** Elements to bounce on success. */
  bounceTargets?(): Element[];
  /** Cancel timers (broken-ai typing animation). */
  dispose?(): void;
}

interface Env {
  spec: ExerciseSpec;
  ctx: AppCtx;
  item: ContentItem | undefined;
  /** Called by builders whenever the answer may have become (in)complete. */
  changed(): void;
  speak(): Promise<void>;
  setPrompt(text: string): void;
  sfxKey(): void;
  /** Hold (on) or release (off) the fuse for a named reason; a no-op without a fuse. */
  holdFuse(reason: string, on: boolean): void;
}

const AUTOPLAY: ReadonlySet<ExerciseType> = new Set(['sound-alike', 'hear-tiles', 'hear-type', 'missing-word', 'dictation']);

/** Longest sentence the child can type (dictation, broken-ai): parent sentences can be long (review R4). */
const SENTENCE_MAX_CHARS = 160;

function setBuffer(buffer: TextBuffer, value: string): void {
  buffer.clear();
  for (const ch of Array.from(value)) buffer.insert(ch);
}

/** Exercise types whose options leave a free band in the middle: it shows the foe large, or a block to break. */
const SCENE_BAND_TYPES: ReadonlySet<ExerciseSpec['type']> = new Set(['pick-correct']);
/** The block of the band: richer ore deeper in the round (the last of five is the diamond); crafting shows the table. */
const SCENE_ORES = ['coal-ore', 'iron-ore', 'gold-ore', 'iron-ore', 'diamond-ore'] as const;
export function sceneBlockFor(context: ExerciseRunOptions['context'], index = 0): BlockId {
  if (context === 'crafting') return 'crafting-table';
  return SCENE_ORES[Math.max(0, index) % SCENE_ORES.length] as BlockId;
}

function fallbackItem(spec: ExerciseSpec): ContentItem {
  return { kind: 'word', id: spec.itemId, text: spec.answer, grade: 2, biome: 'meadow', tags: [], source: 'builtin' };
}

// ───────────── type-specific UIs ─────────────

function optionButton(label: string, index: number, selected: boolean, onTap: () => void, cls = ''): HTMLButtonElement {
  return h('button', {
    type: 'button',
    class: ['option', cls, selected && 'is-selected'],
    tabindex: '-1',
    testid: `option-${index}`,
    'data-option': label,
    'aria-label': label,
    onclick: onTap,
  }, h('span', { class: 'option-glyph' }, label));
}

function buildLetterChoice(env: Env, spec: Extract<ExerciseSpec, { type: 'missing-letter' | 'sound-alike' }>): TypeUi {
  let selected: string | null = null;
  const stage = h('div', { class: 'stage-col' });
  const options = h('div', { class: 'options options-row', testid: 'options' });
  const wordHost = h('div', { class: 'word-host' });
  const render = () => {
    wordHost.replaceChildren(
      wordWithBlank(spec.display, spec.blank, selected, () => { selected = null; render(); env.changed(); }),
    );
    wordHost.style.setProperty('--n', String(spec.display.length));
    options.replaceChildren(
      ...spec.options.map((opt, i) =>
        optionButton(opt, i, selected === opt, () => {
          selected = opt;
          env.sfxKey();
          render();
          env.changed();
        }, 'option-letter'),
      ),
    );
  };
  render();
  if (spec.type === 'sound-alike') {
    stage.appendChild(h('div', { class: 'chip chip-tag', testid: 'tag-chip' }, G.exercise.soundAlikeTag[spec.tag]));
  }
  stage.appendChild(wordHost);
  return {
    stage,
    controls: options,
    getAnswer: () => (selected ? { kind: 'text', value: selected } : null),
    fill: (a) => { selected = a.value; render(); },
    reveal: () => {
      selected = spec.answer;
      render();
      wordHost.querySelector('.cell-blank')?.classList.add('cell-reveal');
    },
    bounceTargets: () => Array.from(wordHost.querySelectorAll('.cell')),
  };
}

function buildPickCorrect(env: Env, spec: Extract<ExerciseSpec, { type: 'pick-correct' }>): TypeUi {
  let selected: string | null = null;
  const options = h('div', { class: 'options options-col', testid: 'options' });
  const render = () => {
    options.replaceChildren(
      ...spec.options.map((opt, i) =>
        optionButton(opt, i, selected === opt, () => {
          selected = opt;
          env.sfxKey();
          render();
          env.changed();
        }, 'option-word'),
      ),
    );
  };
  render();
  return {
    stage: options,
    getAnswer: () => (selected ? { kind: 'text', value: selected } : null),
    fill: (a) => { selected = a.value; render(); },
    reveal: () => {
      options.querySelectorAll<HTMLElement>('.option').forEach((o) => {
        const wasPicked = o.classList.contains('is-selected');
        o.classList.remove('is-selected');
        if (o.dataset.option === spec.answer) o.classList.add('is-answer');
        else if (wasPicked) o.classList.add('is-wrongpick');
      });
    },
    bounceTargets: () => Array.from(options.querySelectorAll('.is-selected')),
  };
}

function buildTiles(env: Env, spec: Extract<ExerciseSpec, { type: 'scramble' | 'hear-tiles' }>): TypeUi {
  const tray = new TileTray(spec.tiles);
  const line = h('div', { class: 'tile-line', testid: 'answer-line', 'aria-label': G.exercise.answerLine });
  const pool = h('div', { class: 'tile-pool', testid: 'tile-pool' });
  const render = () => {
    const placedIds = new Set(tray.placed().map((t) => t.id));
    line.replaceChildren(
      ...tray.placed().map((t) => tileButton(t.ch, t.id, () => { tray.remove(t.id); env.sfxKey(); render(); env.changed(); }, 'tile-placed')),
    );
    line.classList.toggle('is-empty', placedIds.size === 0);
    pool.replaceChildren(
      ...tray.tiles.map((t) => {
        const b = tileButton(t.ch, t.id, () => {
          if (tray.place(t.id)) {
            env.sfxKey();
            render();
            const last = line.lastElementChild;
            if (last) pulse(last, 'pop', 300);
            env.changed();
          }
        }, 'tile-tray');
        if (placedIds.has(t.id)) {
          b.disabled = true;
          b.classList.add('tile-ghost');
        }
        // tray tiles carry their own test id, line copies share the id: give the line ones a prefix
        return b;
      }),
    );
    // keep line testids unique
    line.querySelectorAll('.tile').forEach((el) => {
      const id = el.getAttribute('data-testid');
      if (id) el.setAttribute('data-testid', id.replace('tile-', 'placed-'));
    });
  };
  render();
  const stage = h('div', { class: 'stage-col' }, line);
  const needAll = spec.type === 'scramble';
  return {
    stage,
    controls: pool,
    getAnswer: () => {
      if (needAll ? !tray.complete() : tray.placed().length === 0) return null;
      return { kind: 'text', value: tray.value() };
    },
    fill: (a) => {
      tray.clear();
      for (const ch of Array.from(a.value)) {
        const t = tray.tiles.find((x) => x.ch === ch && !tray.placed().some((p) => p.id === x.id));
        if (t) tray.place(t.id);
      }
      render();
    },
    bounceTargets: () => Array.from(line.querySelectorAll('.tile')),
  };
}

/** Text entry with our keyboard: used by hear-type, dictation and (partly) others. */
function buildTyping(env: Env, opts: { sentence: boolean; testid: string }): { ui: TypeUi; buffer: TextBuffer; kb: HTMLElement } {
  const buffer = new TextBuffer('', opts.sentence ? SENTENCE_MAX_CHARS : 24);
  const kb = createHebrewKeyboard({
    onKey: (ch) => { if (buffer.insert(ch)) { textLine.render(); env.changed(); } },
    onBackspace: () => { if (buffer.backspace()) { textLine.render(); env.changed(); } },
    onSpace: opts.sentence ? () => { if (buffer.insert(' ')) { textLine.render(); env.changed(); } } : undefined,
    onSubmit: () => env.changed(),
    sfx: env.sfxKey,
  });
  const textLine = createTextLine(buffer, { testid: opts.testid, onChange: env.changed });
  const stage = h('div', { class: 'stage-col' }, h('div', { class: 'typed-wrap' }, textLine.el));
  const ui: TypeUi = {
    stage,
    controls: kb,
    getAnswer: () => (buffer.length > 0 ? { kind: 'text', value: buffer.value() } : null),
    fill: (a) => { setBuffer(buffer, a.value); textLine.render(); },
    bounceTargets: () => Array.from(textLine.el.querySelectorAll('.ch')),
  };
  return { ui, buffer, kb };
}

function buildFindMob(env: Env, spec: Extract<ExerciseSpec, { type: 'find-mob' }>): TypeUi {
  let selected: number | null = null;
  const sentence = h('div', { class: 'sentence', testid: 'sentence' });
  const editHost = h('div', { class: 'edit-host typed-wrap' });
  const buffer = new TextBuffer('', 24);
  const kb = createHebrewKeyboard({
    onKey: (ch) => { if (buffer.insert(ch)) { line.render(); env.changed(); } },
    onBackspace: () => { if (buffer.backspace()) { line.render(); env.changed(); } },
    onSubmit: () => env.changed(),
    sfx: env.sfxKey,
  });
  kb.hidden = true;
  const line = createTextLine(buffer, { testid: 'edit-line', onChange: env.changed });
  editHost.appendChild(line.el);
  editHost.hidden = true;

  const choose = (i: number, text: string) => {
    selected = i;
    setBuffer(buffer, text);
    env.setPrompt(G.exercise.fixWord);
    kb.hidden = false;
    editHost.hidden = false;
    line.render();
    renderSentence();
  };
  const renderSentence = () => {
    sentence.replaceChildren(
      ...spec.words.map((w, i) =>
        h('button', {
          type: 'button',
          class: ['word-chip', selected === i && 'is-selected'],
          tabindex: '-1',
          testid: `word-${i}`,
          onclick: () => {
            if (selected === i) return;
            env.sfxKey();
            choose(i, spec.words[i] ?? '');
            env.changed();
          },
        }, w),
      ),
    );
  };
  renderSentence();
  return {
    stage: h('div', { class: 'stage-col' }, sentence, editHost),
    controls: kb,
    getAnswer: () => (selected !== null && buffer.length > 0 ? { kind: 'find-mob', index: selected, value: buffer.value() } : null),
    fill: (a) => { if (a.kind === 'find-mob') { choose(a.index, a.value); } },
    reveal: () => { sentence.querySelector(`[data-testid="word-${spec.wrongIndex}"]`)?.classList.add('is-wrong-word'); },
    bounceTargets: () => Array.from(sentence.querySelectorAll('.is-selected')),
  };
}

function buildMissingWord(env: Env, spec: Extract<ExerciseSpec, { type: 'missing-word' }>): TypeUi {
  const buffer = new TextBuffer('', 24);
  const kb = createHebrewKeyboard({
    onKey: (ch) => { if (buffer.insert(ch)) { line.render(); env.changed(); } },
    onBackspace: () => { if (buffer.backspace()) { line.render(); env.changed(); } },
    onSubmit: () => env.changed(),
    sfx: env.sfxKey,
  });
  const line = createTextLine(buffer, { testid: 'blank-line', onChange: env.changed, ariaLabel: G.exercise.blank });
  line.el.classList.add('inline-line');
  const sentence = h('div', { class: 'sentence', testid: 'sentence' },
    ...spec.words.map((w, i) => (i === spec.blank ? line.el : h('span', { class: 'word-chip word-static' }, w))),
  );
  return {
    stage: h('div', { class: 'stage-col' }, sentence),
    controls: kb,
    getAnswer: () => (buffer.length > 0 ? { kind: 'text', value: buffer.value() } : null),
    fill: (a) => { setBuffer(buffer, a.value); line.render(); },
    bounceTargets: () => [line.el],
  };
}

function buildBrokenAi(env: Env, spec: Extract<ExerciseSpec, { type: 'broken-ai' }>): TypeUi {
  const { ctx } = env;
  let phase: 'listen' | 'typing' | 'fix' = 'listen';
  let disposed = false;
  const buffer = new TextBuffer('', SENTENCE_MAX_CHARS);
  const robot = h('div', { class: 'robot', testid: 'robot' });
  const setMood = (mood: 'idle' | 'talk' | 'broken') => robot.replaceChildren(markup(robotSvg(mood), 'robot-art'));
  setMood('talk');
  env.setPrompt(G.exercise.robot.promptListen);
  const bubble = h('div', { class: 'bubble', testid: 'robot-bubble' }, G.exercise.robot.listen);
  const kb = createHebrewKeyboard({
    onKey: (ch) => { if (phase === 'fix' && buffer.insert(ch)) { line.render(); env.changed(); } },
    onBackspace: () => { if (phase === 'fix' && buffer.backspace()) { line.render(); env.changed(); } },
    onSpace: () => { if (phase === 'fix' && buffer.insert(' ')) { line.render(); env.changed(); } },
    onSubmit: () => env.changed(),
    sfx: env.sfxKey,
  });
  const line = createTextLine(buffer, { testid: 'robot-line', onChange: env.changed });
  const lineWrap = h('div', { class: 'typed-wrap robot-line' }, line.el);
  const micBtn = stoneButton({ label: G.exercise.robot.hold, icon: '🎤', variant: 'green', testid: 'robot-mic', big: true });
  const skipBtn = stoneButton({ label: G.exercise.robot.skipMic, testid: 'robot-skip', variant: 'stone' });
  const listenControls = h('div', { class: 'robot-controls' }, micBtn, skipBtn);
  const controls = h('div', { class: 'controls-stack' }, listenControls, kb);
  kb.hidden = true;
  lineWrap.hidden = true;

  const sttOn = ctx.stt.available() && ctx.store.get().settings.voiceInput;
  micBtn.hidden = !sttOn;

  const startTyping = async () => {
    if (phase !== 'listen' || disposed) return;
    phase = 'typing';
    listenControls.hidden = true;
    lineWrap.hidden = false;
    setMood('talk');
    bubble.textContent = G.exercise.robot.typing;
    for (const ch of Array.from(spec.shown)) {
      if (disposed || phase !== 'typing') return;
      buffer.insert(ch);
      line.render();
      if (ch !== ' ') ctx.audio.sfx('key');
      await sleep(55);
    }
    if (disposed || phase !== 'typing') return;
    phase = 'fix';
    setMood('broken');
    ctx.audio.sfx('robot');
    bubble.textContent = G.exercise.robot.broken;
    env.setPrompt(G.exercise.prompt['broken-ai']);
    kb.hidden = false;
    env.holdFuse('robot', false);
    env.changed();
  };

  skipBtn.addEventListener('click', () => { void startTyping(); });
  micBtn.addEventListener('click', async () => {
    if (phase !== 'listen') return;
    micBtn.disabled = true;
    bubble.textContent = G.exercise.robot.listening;
    micBtn.classList.add('is-listening');
    try {
      await ctx.stt.listenOnce(7000); // never graded (ADR-0013): only part of the fun
    } catch {
      /* ignore */
    }
    micBtn.classList.remove('is-listening');
    bubble.textContent = G.exercise.robot.heard;
    await sleep(700);
    await startTyping();
  });

  // The robot reads the sentence first (the overlay's autoplay is skipped for this type).
  void (async () => {
    ctx.audio.sfx('robot');
    await env.speak();
    if (!disposed && phase === 'listen') setMood('idle');
  })();

  return {
    stage: h('div', { class: 'stage-col' }, robot, bubble, lineWrap),
    controls,
    getAnswer: () => (phase === 'fix' && buffer.length > 0 ? { kind: 'text', value: buffer.value() } : null),
    fill: (a) => {
      phase = 'fix';
      env.holdFuse('robot', false);
      listenControls.hidden = true;
      lineWrap.hidden = false;
      kb.hidden = false;
      setMood('broken');
      setBuffer(buffer, a.value);
      line.render();
    },
    bounceTargets: () => Array.from(line.el.querySelectorAll('.ch')),
    dispose: () => { disposed = true; },
  };
}

function buildType(env: Env): TypeUi {
  const { spec } = env;
  switch (spec.type) {
    case 'missing-letter':
    case 'sound-alike':
      return buildLetterChoice(env, spec);
    case 'pick-correct':
      return buildPickCorrect(env, spec);
    case 'scramble':
    case 'hear-tiles':
      return buildTiles(env, spec);
    case 'hear-type':
      return buildTyping(env, { sentence: false, testid: 'typed-line' }).ui;
    case 'dictation':
      return buildTyping(env, { sentence: true, testid: 'typed-line' }).ui;
    case 'find-mob':
      return buildFindMob(env, spec);
    case 'missing-word':
      return buildMissingWord(env, spec);
    case 'broken-ai':
      return buildBrokenAi(env, spec);
  }
}

// ───────────── the overlay ─────────────

export function runExerciseOverlay(
  root: HTMLElement,
  ctx: AppCtx,
  spec: ExerciseSpec,
  opts: ExerciseRunOptions,
): Promise<ExerciseOutcome> {
  return new Promise<ExerciseOutcome>((resolve) => {
    const startedAt = ctx.clock.now();
    const item = ctx.content.get(spec.itemId);
    let replayed = false;
    let hearedOnce = false;
    let phase: 'answering' | 'checking' | 'feedback' | 'celebrate' | 'closed' = 'answering';
    let result: ExerciseOutcome | null = null;
    const timer = usableTimer(opts.timer);
    let fuse: FuseView | null = null;
    let fuseLit = false;

    // ── chrome ──
    const hearts = createHearts(ctx.store.get().hearts, { testid: 'exercise-hearts' });
    const promptEl = h('p', { class: 'ex-prompt', testid: 'exercise-prompt' }, G.exercise.prompt[spec.type]);
    const setPrompt = (text: string) => { promptEl.textContent = text; };

    const topbar = h('div', { class: 'ex-top' },
      h('div', { class: 'ex-top-start' }, opts.heartsAtStake ? hearts.el : h('span', { class: 'chip', testid: 'no-hearts-chip' }, G.exercise.noHeartLoss)),
      opts.progress
        ? h('div', { class: 'ex-progress', testid: 'exercise-progress', 'aria-label': G.exercise.progress(opts.progress.index + 1, opts.progress.total) },
            Array.from({ length: opts.progress.total }, (_, i) =>
              h('i', { class: ['pip', i < opts.progress!.index && 'pip-done', i === opts.progress!.index && 'pip-now'] }),
            ))
        : h('span'),
      h('span', { class: 'chip chip-context', testid: 'exercise-context' }, G.exercise.context[opts.context]),
    );

    // mob / boss fights show the creature (the boss with its health) so the child knows who they face.
    // The spelling choice leaves a free band above its options: the foe is shown large there, or a block to break.
    const band = SCENE_BAND_TYPES.has(spec.type);
    const foe = makeFoe();
    function makeFoe(): FoeView | null {
      const size = band ? 'lg' : 'sm';
      if (opts.context === 'mob') return createFoe({ mob: mobKindFor(spec.itemId) }, { size });
      if (opts.context === 'boss') {
        const fight = session.bossFight;
        return createFoe({ boss: BOSS_BY_BIOME[ctx.store.get().biomes.current] }, {
          size, hp: fight ? { left: Math.max(0, fight.max - fight.hits), max: fight.max } : undefined,
        });
      }
      return null;
    }
    const sceneBlock = band && !foe
      ? markup(iconSvg(sceneBlockFor(opts.context, opts.progress?.index)), 'scene-block')
      : null;
    sceneBlock?.setAttribute('data-testid', 'scene-block');
    const scene = !band ? null
      : foe
        ? h('div', { class: 'ex-scene', testid: 'exercise-scene', 'data-kind': 'foe' }, foe.el)
        : h('div', { class: 'ex-scene', testid: 'exercise-scene', 'data-kind': 'block', 'aria-hidden': 'true' }, sceneBlock);
    const fastBadge = timer && opts.context === 'mob'
      ? h('span', { class: 'fast-badge', testid: 'fast-mob-badge', role: 'img', 'aria-label': MATH_COMMON.fastLabel }, '🧨')
      : null;
    // a heart that just came back by spelling pops once
    if (opts.heartsAtStake && Date.now() - session.heartGainAt < 4000) {
      session.heartGainAt = 0;
      setTimeout(() => hearts.animateGain(), 300);
    }

    // The clue sign: a wooden card with a "רמז" tab, directly above the stage (ADR-0041).
    const hint = 'hint' in spec && spec.hint
      ? h('div', { class: 'hint-card', testid: 'exercise-hint' },
          h('span', { class: 'hint-tab', 'aria-hidden': 'true' }, G.exercise.clueTab),
          h('span', { class: 'hint-text' }, spec.hint))
      : null;

    // "שמעו" until the word has actually played once, then "שמעו שוב". The label describes what happened,
    // not the exercise type, so autoplay types show "שמעו" for the 450 ms before the voice starts.
    const hearLabel = (): string => (hearedOnce ? G.exercise.hearAgain : G.exercise.hear);
    const hearAria = (): string => (hearedOnce ? G.exercise.hearWordAgain : G.exercise.hearWord);
    const hearLabelEls = new Set<HTMLElement>();
    const syncHearLabels = (): void => {
      for (const el of hearLabelEls) {
        el.textContent = hearLabel();
        el.closest('button')?.setAttribute('aria-label', hearAria());
        el.closest('button')?.setAttribute('data-heard', hearedOnce ? '1' : '0');
      }
    };
    const hearLabelEl = h('span', { class: 'hear-label' }, hearLabel());
    hearLabelEls.add(hearLabelEl);
    const hearBtn = h('button', {
      type: 'button',
      class: 'hear-btn',
      tabindex: '-1',
      testid: 'exercise-hear',
      'aria-label': hearAria(),
      'data-heard': '0',
      onclick: () => { if (hearedOnce) replayed = true; void speak(); },
    }, h('span', { class: 'hear-ico', 'aria-hidden': 'true' }, '🔊'), hearLabelEl);
    const canSpeak = ctx.tts.available() && spec.speak !== false;
    hearBtn.hidden = !canSpeak;
    if (timer) {
      fuse = createFuse(ctx.clock, timer.limitMs, onTimeout, timer.key);
      // hear types: the fuse starts after the first playback, not while the child is still listening
      if (canSpeak && AUTOPLAY.has(spec.type)) fuse.pause('intro');
      // the robot reads and types its broken sentence first: the fuse starts when the child can fix it (buildBrokenAi)
      if (spec.type === 'broken-ai') fuse.pause('robot');
      lightFuse();
    }

    async function speak(): Promise<void> {
      hearBtn.classList.add('is-speaking');
      fuse?.pause('tts');
      try {
        if (item) await ctx.tts.sayItem(item);
        else await ctx.tts.say(spec.answer);
        // only now has the word really been heard: "שמעו" → "שמעו שוב"
        hearedOnce = true;
        syncHearLabels();
      } catch {
        /* a failing voice never blocks the exercise */
      }
      hearBtn.classList.remove('is-speaking');
      // the fuse burns on after the voice: the first playback also ends the hold that kept it unlit
      fuse?.resume('tts');
      releaseFuse('intro');
    }

    // ── the fuse (ADR-0047) ──
    function lightFuse(): void {
      if (fuseLit || !fuse || fuse.debug().paused) return;
      fuseLit = true;
      ctx.audio.sfx('fuse-hiss');
    }
    function releaseFuse(reason: string): void {
      if (!fuse) return;
      fuse.resume(reason);
      lightFuse();
    }

    const submitBtn = stoneButton({ label: G.exercise.submit, icon: '✔', variant: 'green', big: true, testid: 'exercise-submit', disabled: true });
    const submitBar = h('div', { class: 'ex-submit' }, submitBtn);

    const stageHost = h('div', { class: 'ex-stage', testid: 'exercise-stage' });
    const controlsHost = h('div', { class: 'ex-controls' });

    const env: Env = {
      spec,
      ctx,
      item,
      changed: () => refreshReady(),
      speak,
      setPrompt,
      sfxKey: () => ctx.audio.sfx('key'),
      holdFuse: (reason, on) => { if (on) fuse?.pause(reason); else releaseFuse(reason); },
    };
    const ui = buildType(env);
    if (scene) stageHost.appendChild(scene);
    stageHost.appendChild(ui.stage);
    if (ui.controls) controlsHost.appendChild(ui.controls);

    // Keyboard types submit with the keyboard's ✔; tile/option types use the big submit button.
    const keyboard = ui.controls?.classList.contains('kb')
      ? ui.controls
      : (ui.controls?.querySelector<HTMLElement>('.kb') ?? null);
    const usesKeyboard = keyboard !== null;
    submitBar.hidden = usesKeyboard;

    function refreshReady(): void {
      const ready = phase === 'answering' && ui.getAnswer() !== null;
      submitBtn.disabled = !ready;
      submitBtn.classList.toggle('is-disabled', !ready);
      if (keyboard) keyboardSetSubmit(keyboard, ready);
    }

    // The keyboard ✔ calls changed(); route it to a real submit when ready.
    keyboard?.querySelector('.kb-submit')?.addEventListener('click', () => trySubmit());
    submitBtn.addEventListener('click', () => trySubmit());

    function trySubmit(): void {
      if (phase !== 'answering') return;
      const answer = ui.getAnswer();
      if (!answer) {
        pulse(stageHost, 'nudge', 350);
        return;
      }
      submitAnswer(answer);
    }

    // ── overlay shell ──
    const overlay = h('div', {
      class: ['ex-overlay', `ex-${spec.type}`, timer && 'is-timed'],
      role: 'dialog',
      'aria-modal': 'true',
      testid: 'exercise',
      'data-type': spec.type,
      'data-context': opts.context,
      'data-item': spec.itemId,
    },
      topbar,
      fuse ? h('div', { class: 'ex-fuse' }, fuse.el) : null,
      (foe && !band) || fastBadge ? h('div', { class: 'ex-foe' }, band ? null : foe?.el, fastBadge) : null,
      promptEl,
      hearBtn,
      hint,
      stageHost,
      controlsHost,
      submitBar,
    );
    ensureTheme();
    overlay.style.cssText += bgPatternCss(ctx.store.get().biomes.current);
    root.appendChild(overlay);
    refreshReady();

    // ── submit path (shared by real taps and the test hook) ──
    function submitAnswer(answer: ExerciseAnswer): void {
      if (phase !== 'answering') return;
      phase = 'checking';
      fuse?.stop();
      ui.dispose?.();
      ctx.tts.cancel();
      const checked: CheckResult = checkAnswer(spec, answer, item ?? fallbackItem(spec));
      const timeMs = Math.max(0, ctx.clock.now() - startedAt);
      result = { spec, correct: checked.correct, timeMs, replayed };
      submitBtn.disabled = true;
      if (keyboard) keyboardSetDisabled(keyboard, true);
      if (checked.correct) void celebrate();
      else void showWrong(answer, checked);
    }

    exerciseShown(spec, (correct) => {
      if (phase !== 'answering') return;
      const answer = makeAnswerFor(spec, correct);
      ui.fill?.(answer);
      submitAnswer(answer);
    }, { fuse: () => fuse?.debug() ?? null });

    /** The fuse ran out: exactly a regular miss (nothing else is taken away). */
    function onTimeout(): void {
      if (phase !== 'answering') return;
      phase = 'checking';
      ui.dispose?.();
      ctx.tts.cancel();
      ctx.audio.sfx('fuse-pop');
      const nothing: ExerciseAnswer = { kind: 'text', value: '' };
      const checked: CheckResult = { ...checkAnswer(spec, nothing, item ?? fallbackItem(spec)), correct: false };
      result = { spec, correct: false, timeMs: timer?.limitMs ?? 0, replayed, timedOut: true };
      submitBtn.disabled = true;
      if (keyboard) keyboardSetDisabled(keyboard, true);
      void showWrong(nothing, checked, true);
    }

    async function celebrate(): Promise<void> {
      phase = 'celebrate';
      ctx.audio.sfx('correct');
      overlay.classList.add('is-correct');
      const targets = ui.bounceTargets?.() ?? [];
      targets.forEach((el, i) => {
        (el as HTMLElement).style.animationDelay = `${i * 45}ms`;
        el.classList.add('bounce');
      });
      const palette = spec.type === 'scramble' || spec.type === 'hear-tiles'
        ? PARTICLE_PALETTES.grass.concat(PARTICLE_PALETTES.stone)
        : PARTICLE_PALETTES.stone.concat(PARTICLE_PALETTES.dirt, PARTICLE_PALETTES.grass);
      void burstFrom(overlay, stageHost, { count: 22, palette });
      if (sceneBlock) {
        ctx.audio.sfx('break');
        sceneBlock.classList.add('is-broken');
      }
      if (foe && opts.context === 'boss') {
        setTimeout(() => ctx.audio.sfx('break'), 140);
        foe.hit(overlay);
        floatWord(overlay, pick(G.boss.hit), 'float-good');
      } else {
        if (foe) void foe.poof(overlay);
        floatWord(overlay, pick(G.exercise.praise), 'float-good');
      }
      const skip = new Promise<void>((r) => overlay.addEventListener('click', () => r(), { once: true }));
      await Promise.race([sleep(950), skip]);
      close();
    }

    let readingRule = false;
    async function showWrong(answer: ExerciseAnswer, checked: CheckResult, timedOut = false): Promise<void> {
      phase = 'feedback';
      if (!timedOut) ctx.audio.sfx('wrong');
      overlay.classList.add('is-wrong', 'has-feedback');
      pulse(stageHost, 'shake', 520);
      foe?.stomp();
      ui.reveal?.();
      let shieldSaved = false;
      let heartLost = false;
      let sparkSaved = false;
      if (opts.heartsAtStake) {
        if (opts.absorbHeartLoss?.()) {
          sparkSaved = true; // a boss spark takes the hit instead of a heart (the miss still counts)
        } else {
          const res = loseHeartNow(ctx);
          shieldSaved = res.shieldUsed;
          heartLost = res.lost;
          hearts.set(ctx.store.get().hearts);
          if (heartLost) {
            setTimeout(() => { ctx.audio.sfx('heart-lose'); hearts.animateLoss(); }, 240);
          }
        }
      }
      const expected = checked.expected || spec.answer;
      const { segments, byWord } = diffSegments(expected, checked.diff);
      const expectedEl = h('div', { class: ['expected', byWord && 'expected-words'], testid: 'exercise-expected', 'data-expected': expected },
        segments.map((seg) => h('span', { class: ['seg', seg.bad && 'seg-bad'] }, seg.text, byWord ? ' ' : '')));
      const wrote = answer.value.trim();
      const note = sparkSaved
        ? h('div', { class: 'chip chip-good', testid: 'spark-note' }, '⚡ ', MATH_OVERLAY.sparkSaved)
        : shieldSaved
        ? h('div', { class: 'chip chip-good', testid: 'shield-note' }, '🛡 ', G.exercise.shieldSaved)
        : heartLost
          ? h('div', { class: 'chip chip-bad heart-lost-note', testid: 'heart-lost-note' }, '💔 ', G.exercise.heartLost,
            // show, not tell, how the heart comes back: golden apple → heart
            h('span', { class: 'heart-recover', testid: 'heart-recover-hint', role: 'img', 'aria-label': G.exercise.heartRecoverAria },
              itemIcon('golden-apple', 'heart-recover-apple'), h('span', { class: 'heart-recover-heart', 'aria-hidden': 'true' }, '❤')))
          : null;
      // spelling-advanced-pedagogy §1.4: name the rule from the second miss on the same item, never the first
      const missKey = 'itemId' in spec ? spec.itemId : '';
      const missCount = missKey ? (session.itemMisses.get(missKey) ?? 0) + 1 : 0;
      if (missKey) session.itemMisses.set(missKey, missCount);
      const ruleItem = missCount >= 2 ? ctx.content.get(missKey) : undefined;
      const ruleId = ruleItem ? spellRuleFor(ruleItem, wrote) : null;
      const ruleLine = ruleId
        ? h('div', { class: 'spell-rule', testid: 'spell-rule' }, h('span', { class: 'spell-rule-icon', 'aria-hidden': 'true' }, '💡'), h('span', { class: 'spell-rule-text' }, G.exercise.spellRule[ruleId]))
        : null;
      const panel = h('div', { class: 'feedback', testid: 'exercise-feedback' },
        h('h2', { class: 'feedback-title pixel' }, timedOut ? MATH_OVERLAY.timeout.title : pick(G.exercise.gentle)),
        timedOut ? h('div', { class: 'chip chip-long', testid: 'timeout-note' }, '🧨 ', MATH_OVERLAY.timeout.body) : null,
        note,
        h('div', { class: 'feedback-label' }, G.exercise.correctIs),
        expectedEl,
        wrote && wrote !== expected
          ? h('div', { class: 'wrote', testid: 'exercise-wrote' }, h('span', { class: 'feedback-label' }, `${G.exercise.youWrote}: `), h('span', { class: 'wrote-text' }, wrote))
          : null,
        ruleLine,
        h('div', { class: 'feedback-actions' },
          canSpeak ? feedbackHear() : null,
          stoneButton({ label: G.common.continue, variant: 'green', big: true, testid: 'exercise-continue', onClick: () => close() }),
        ),
      );
      controlsHost.replaceChildren(panel);
      submitBar.hidden = true;
      // read the right spelling aloud once, so the ear learns it too
      if (canSpeak) { await sleep(500); await speak(); }
      // then read the rule, so the child doesn't have to read three lines after a miss
      if (ruleId && phase === 'feedback' && ctx.tts.available()) {
        if (!canSpeak) await sleep(500);
        if (phase === 'feedback') {
          readingRule = true;
          try { await ctx.tts.say(G.exercise.spellRule[ruleId]); } catch { /* a failing voice never blocks */ }
          readingRule = false;
        }
      }
    }

    function feedbackHear(): HTMLButtonElement {
      const btn = stoneButton({ label: hearLabel(), aria: hearAria(), icon: '🔊', testid: 'feedback-hear', onClick: () => void speak() });
      btn.dataset.heard = hearedOnce ? '1' : '0';
      const labelEl = btn.querySelector<HTMLElement>('.btn-label');
      if (labelEl) hearLabelEls.add(labelEl);
      return btn;
    }

    function close(): void {
      if (phase === 'closed') return;
      phase = 'closed';
      if (readingRule) ctx.tts.cancel(); // "continue" stops a long rule mid-sentence
      fuse?.stop();
      ui.dispose?.();
      overlay.classList.add('ex-out');
      exerciseClosed();
      const out = result ?? { spec, correct: false, timeMs: Math.max(0, ctx.clock.now() - startedAt), replayed };
      setTimeout(() => { overlay.remove(); flushToasts(root); }, 200);
      resolve(out);
    }

    // autoplay once for the "hear" types (broken-ai starts its own speech)
    if (canSpeak && AUTOPLAY.has(spec.type)) setTimeout(() => { if (phase === 'answering') void speak(); }, 450);
  });
}

// Re-exported for tests of the model.
export { findMobCorrectWord };
