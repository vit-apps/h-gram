/**
 * The math overlay host (screens-dev U0, ADR-0049): the chrome around one math exercise.
 *
 * It owns what is the same for all five games: the top bar (hearts, progress, context), the foe, the
 * instruction, the left-to-right stage, the shared digit keypad, the fuse, the celebration and the
 * feedback after a miss. The game itself (src/ui/screens/math/<game>.ts) plugs in through
 * MathGameEnv / MathGameUi (game-api.ts) and renders only into `env.stage`.
 *
 * Rules kept here (gameplay §0.1, §4):
 *  - a heart is lost at most once per exercise, when it ends as a miss, never per wrong digit;
 *  - a timeout is exactly a regular miss (the answer is shown, one heart, timedOut = true, time = limit);
 *  - a nudge (right value, wrong form) uses no try and costs nothing;
 *  - the fuse pauses 600 ms on a wrong entry, while the page is hidden, and never during help;
 *  - the game never sees a key or a tap after the exercise ended;
 *  - after a miss (never a nudge, a timeout or a right answer) the panel shows the one kind line of the
 *    misconception the game's live check reported (MATH_FEEDBACK), at most one.
 */
import type { AppCtx, ExerciseRunOptions } from '../../../app/contracts';
import { exerciseClosed, exerciseShown } from '../../../app/exercise-bridge';
import type { Fraction, MathExerciseSpec, MathOutcome, Misconception, MixedNumber, NudgeReason } from '../../../core/types';
import { bgPatternCss, bossPortraitSvg } from '../../../art/ui';
import { BOSS_NAMES, G } from '../../../i18n/he-game';
import { MATH_COMMON } from '../../../i18n/math/common';
import { MATH_FEEDBACK } from '../../../i18n/math/feedback';
import { MATH_OVERLAY } from '../../../i18n/math/overlay';
import { h, markup, prefersReducedMotion, pulse, sleep } from '../../dom';
import { BOSS_BY_BIOME, loseHeartNow } from '../../flow';
import { mobKindFor } from '../../format';
import { session } from '../../session';
import { ensureTheme } from '../../theme';
import { stoneButton } from '../../components/button';
import { createDigitKeypad, digitKeypadSetDisabled } from '../../components/digit-keypad';
import { burstFrom, pick, PARTICLE_PALETTES } from '../../components/feedback';
import { createFoe } from '../../components/foe';
import type { FoeView } from '../../components/foe';
import { createFuse, usableTimer } from '../../components/fuse';
import type { FuseView } from '../../components/fuse';
import { createHearts } from '../../components/hearts';
import { flushToasts } from '../../components/toast';
import { BOSS } from '../../../core/progression';
import { phase2Meta, startMathGame } from './game-api';
import type { KeypadKey, MathGameEnv, MathGameRegistry, MathGameUi, MathScene } from './game-api';
import { MATH_GAMES, PHASE2_META } from './games';
import './overlay.css';

/** How long a wrong entry holds the fuse (the shake of the wrong digit). */
export const WRONG_ENTRY_PAUSE_MS = 600;

/**
 * The outcome of an exercise whose game threw on start. It is a bug in the code, not the child's
 * answer: the overlay takes no heart, and the flow must not settle it (no mastery change, no
 * pending miss for tonight, no fuse adaptation). Check it with `mathGameFailed`.
 */
export type FailedMathOutcome = MathOutcome & { failed: true };

/** True when the game never started (see FailedMathOutcome): skip settling this outcome. */
export function mathGameFailed(o: MathOutcome): o is FailedMathOutcome {
  return (o as Partial<FailedMathOutcome>).failed === true;
}
/** How long the happy ending stays (a tap skips it). */
const CELEBRATE_MS = 1000;
const CELEBRATE_SKIP_ARM_MS = 350;
/** The drops leave the answer after this long (the finished board stays readable first), fly this long each, one after another. */
const FLY_DELAY_MS = 150;
const FLY_MS = 480;
const FLY_STAGGER_MS = 60;
/** The board collapses into the drops at this moment. */
const COLLAPSE_AT_MS = 300;
/** How long a nudge message stays. */
const NUDGE_MS = 2600;

const MINUS = '−';
const TIMES = '×';

const fraction = (f: Fraction): string => `${f.n}/${f.d}`;

function mixed(m: MixedNumber): string {
  if (m.n === 0) return String(m.whole);
  return m.whole > 0 ? `${m.whole} ${m.n}/${m.d}` : `${m.n}/${m.d}`;
}

/**
 * The right answer, written left to right, for the feedback after a miss or a timeout.
 * Vertical sums and facts are shown as the whole equation (the child sees what they should have known).
 */
export function expectedText(spec: MathExerciseSpec): string {
  switch (spec.game) {
    case 'column': return `${spec.operands[0]} ${spec.op === '+' ? '+' : MINUS} ${spec.operands[1]} = ${spec.answer}`;
    case 'tower': return `${spec.a} ${TIMES} ${spec.b} = ${spec.answer}`;
    case 'fact':
      if (spec.form === 'divide') return `${spec.product} : ${spec.hidden === 'a' ? spec.b : spec.a} = ${spec.answer}`;
      return `${spec.a} ${TIMES} ${spec.b} = ${spec.product}`;
    case 'compare':
      if (spec.form === 'sign') {
        const sign = spec.answer === 'left' ? '>' : spec.answer === 'right' ? '<' : '=';
        return `${fraction(spec.left)} ${sign} ${fraction(spec.right)}`;
      }
      if (spec.answer === 'equal') return MATH_OVERLAY.equalFractions;
      return fraction(spec.answer === 'left' ? spec.left : spec.right);
    case 'well': return mixed(spec.expected);
    default: return phase2Meta(PHASE2_META, spec)!.expected(spec);
  }
}

/**
 * A well that reaches a whole (the sum is 1 or more) celebrates with its own label inside the well ("גלשה!",
 * "מלאה!"). The generic praise would land on top of it, so it stays out: one celebration at a time.
 */
export function skipsGenericPraise(spec: MathExerciseSpec): boolean {
  const meta = phase2Meta(PHASE2_META, spec);
  if (meta) return meta.ownCelebration?.(spec) ?? false;
  // a well that fills up celebrates itself; a draining well (subtraction, conversion) does not overflow
  return spec.game === 'well' && (spec.op ?? '+') === '+' && spec.sum.n >= spec.sum.d;
}

/** The scene strip above the board: which place it is. The minecart facts draw their own landscape (the track). */
function sceneOf(spec: MathExerciseSpec): MathScene {
  switch (spec.game) {
    case 'fact': return null;
    case 'column': case 'tower': case 'compare': case 'well': return spec.game;
    default: return phase2Meta(PHASE2_META, spec)!.scene;
  }
}

/** The instruction line. Exported for the unit tests of the phase-2 forms. */
export function promptFor(spec: MathExerciseSpec): string {
  const p = MATH_OVERLAY.prompt;
  switch (spec.game) {
    case 'column':
      if (spec.blanks && spec.blanks.length > 0) return spec.op === '+' ? p['add-blanks'] : p['sub-blanks'];
      return spec.op === '+' ? p.add : p.sub;
    case 'tower': return spec.estimate ? p['mul-estimate'] : p.mul;
    case 'fact': return p[`fact-${spec.form}`];
    case 'compare': return spec.form === 'sign' ? p['compare-sign'] : p.compare;
    case 'well':
      if (spec.op === 'convert') return p['well-convert'];
      if (spec.ask === 'picture') return p['well-picture'];
      return spec.op === '-' ? p['well-sub'] : p.well;
    default: return phase2Meta(PHASE2_META, spec)!.prompt(spec);
  }
}

/**
 * The one-line help after a miss: the line of the misconception the game reported, or null when there is none
 * (no tag, a phase 1 tag whose caption the game shows itself, or a tag without a line).
 */
export function feedbackLineFor(misconception: Misconception | undefined): string | null {
  if (!misconception || !Object.hasOwn(MATH_FEEDBACK, misconception)) return null;
  return MATH_FEEDBACK[misconception] ?? null;
}

type Phase = 'answering' | 'feedback' | 'celebrate' | 'closed';

export function runMathOverlay(
  root: HTMLElement,
  ctx: AppCtx,
  spec: MathExerciseSpec,
  opts: ExerciseRunOptions,
  /** The five games; tests pass fakes. */
  games: MathGameRegistry = MATH_GAMES,
): Promise<MathOutcome> {
  return new Promise<MathOutcome>((resolve) => {
    const clock = ctx.clock;
    const startedAt = clock.now();
    const timer = usableTimer(opts.timer);
    let phase: Phase = 'answering';
    let wrongEntries = 0;
    let helpUsed = false;
    let replayed = false;
    let partResults: boolean[] | undefined;
    let result: MathOutcome | null = null;
    let ui: MathGameUi | null = null;
    let fuse: FuseView | null = null;
    let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
    const later = new Set<ReturnType<typeof setTimeout>>();
    const after = (fn: () => void, ms: number): void => {
      const id = setTimeout(() => { later.delete(id); fn(); }, ms);
      later.add(id);
    };

    const outcome = (o: { correct: boolean; revealed: boolean; timedOut: boolean }): MathOutcome => ({
      spec,
      correct: o.correct,
      timeMs: o.timedOut && timer ? timer.limitMs : Math.max(0, clock.now() - startedAt),
      timedOut: o.timedOut,
      wrongEntries,
      revealed: o.revealed,
      helpUsed,
      replayed,
      ...(partResults ? { partResults } : {}),
    });

    // ── chrome ──
    const hearts = createHearts(ctx.store.get().hearts, { testid: 'exercise-hearts' });
    const promptEl = h('p', { class: 'ex-prompt', testid: 'exercise-prompt' }, promptFor(spec));
    // the bag: the round's answers collect here (a count that grows, never one to beat)
    if (!opts.progress || opts.progress.index === 0) session.mathBag = 0;
    const bagBefore = session.mathBag;
    const bagCount = h('b', { class: 'mx-bag-count' }, String(bagBefore));
    const bag = h('span', { class: 'mx-bag', testid: 'exercise-bag', role: 'img', 'data-count': String(bagBefore), 'aria-label': MATH_OVERLAY.bag.aria(bagBefore) },
      h('span', { class: 'mx-bag-ico', 'aria-hidden': 'true' }, '🎒'), bagCount);
    const topbar = h('div', { class: 'ex-top', testid: 'exercise-top' },
      h('div', { class: 'ex-top-start' }, opts.heartsAtStake ? hearts.el : h('span', { class: 'chip', testid: 'no-hearts-chip' }, G.exercise.noHeartLoss)),
      opts.progress
        ? h('div', { class: 'ex-progress', testid: 'exercise-progress', 'aria-label': G.exercise.progress(opts.progress.index + 1, opts.progress.total) },
            Array.from({ length: opts.progress.total }, (_, i) =>
              h('i', { class: ['pip', i < opts.progress!.index && 'pip-done', i === opts.progress!.index && 'pip-now'] }),
            ))
        : h('span'),
      h('div', { class: 'ex-top-end' },
        h('span', { class: 'chip chip-context', testid: 'exercise-context' }, G.exercise.context[opts.context]),
        bag),
    );
    // a heart that just came back by practising pops once
    if (opts.heartsAtStake && Date.now() - session.heartGainAt < 4000) {
      session.heartGainAt = 0;
      setTimeout(() => hearts.animateGain(), 300);
    }

    // mob fights show the creature; a boss fight shows the boss big, with one hit block per right answer needed;
    // the two warm-up facts show the boss small in the corner (its fight comes next)
    const isBoss = opts.context === 'boss';
    const bossKind = BOSS_BY_BIOME[ctx.store.get().biomes.current];
    const foe = makeFoe();
    function makeFoe(): FoeView | null {
      if (opts.context === 'mob') return createFoe({ mob: mobKindFor(spec.itemId) }, { size: 'sm' });
      if (isBoss) {
        const fight = session.bossFight;
        const max = fight?.max ?? BOSS.winAt;
        return createFoe({ boss: bossKind }, { size: 'lg', hp: { left: Math.max(0, max - (fight?.hits ?? 0)), max } });
      }
      return null;
    }
    const warmBoss = opts.context === 'warmup'
      ? markup(bossPortraitSvg(bossKind), 'warm-boss-art')
      : null;
    if (warmBoss) {
      warmBoss.setAttribute('data-testid', 'warmup-boss');
      warmBoss.setAttribute('role', 'img');
      warmBoss.setAttribute('aria-label', BOSS_NAMES[bossKind]);
    }
    const warmN = opts.progress ? opts.progress.index + 1 : 1;
    const warmTotal = opts.progress?.total ?? 2;
    const laughBubble = isBoss || warmBoss ? h('div', { class: 'boss-laugh', testid: 'boss-laugh', hidden: true, 'aria-hidden': 'true' }, MATH_OVERLAY.boss.laugh) : null;
    const fastBadge = timer && opts.context === 'mob'
      ? h('span', { class: 'fast-badge', testid: 'fast-mob-badge', role: 'img', 'aria-label': MATH_COMMON.fastLabel }, '🧨')
      : null;

    if (timer) fuse = createFuse(clock, timer.limitMs, onTimeout, timer.key);

    const stageHost = h('div', { class: 'ex-stage mx-stage', dir: 'ltr', testid: 'exercise-stage' });
    // the instruction and, when the child is right, the praise in the same free band (never over the board)
    const head = h('div', { class: 'mx-head', testid: 'exercise-head' }, promptEl);
    // a scene strip fills the free band above the board (a boss fight has the big boss instead)
    const sceneKind = isBoss ? null : sceneOf(spec);
    const scene = sceneKind
      ? h('div', { class: 'mx-scene', testid: 'exercise-scene', 'data-scene': sceneKind, 'aria-hidden': 'true' },
          h('i', { class: 'sc-a' }), h('i', { class: 'sc-b' }), h('i', { class: 'sc-c' }), h('i', { class: 'sc-d' }),
          // a little builder keeps the child company in the quarry and on the meadow (decoration only)
          sceneKind === 'column' || sceneKind === 'well' || sceneKind === 'compare' ? h('i', { class: 'sc-hero' }) : null,
          // the tower's roof waits in the sky and drops onto the top of the finished tower, flag unfurling on it
          sceneKind === 'tower' ? h('i', { class: 'sc-crown', testid: 'tower-crown' }, h('i', { class: 'sc-flag', testid: 'tower-flag', 'data-state': 'down' })) : null)
      : null;
    const crownFlag = scene?.querySelector<HTMLElement>('[data-testid="tower-flag"]') ?? null;
    const flight = h('div', { class: 'mx-flight', testid: 'exercise-flight', 'aria-hidden': 'true' });
    const nudgeSlot = h('div', { class: 'mx-nudge-slot', 'aria-live': 'polite' });
    const keypad = createDigitKeypad({
      onKey: (k: KeypadKey) => { if (phase === 'answering') ui?.onKey(k); },
      sfx: () => { if (phase === 'answering') ctx.audio.sfx('key'); },
    });
    keypad.hidden = true;
    const controlsHost = h('div', { class: 'ex-controls' }, keypad);

    const overlay = h('div', {
      class: ['ex-overlay', 'ex-math', timer && 'is-timed', isBoss && 'ex-boss'],
      role: 'dialog',
      'aria-modal': 'true',
      testid: 'exercise',
      'data-type': spec.game,
      'data-context': opts.context,
      'data-item': spec.itemId,
      'data-step': spec.step,
    },
      topbar,
      fuse ? h('div', { class: 'ex-fuse' }, fuse.el) : null,
      foe || fastBadge
        ? h('div', { class: ['ex-foe', isBoss && 'ex-foe-boss'] }, foe?.el, fastBadge, isBoss ? laughBubble : null)
        : null,
      warmBoss
        ? h('div', { class: 'ex-foe ex-foe-warm' }, warmBoss,
            h('span', { class: 'chip warm-label', testid: 'warmup-label', 'aria-label': MATH_OVERLAY.boss.warmupAria(warmN, warmTotal) }, MATH_OVERLAY.boss.warmup(warmN, warmTotal)),
            laughBubble)
        : null,
      head,
      nudgeSlot,
      scene,
      stageHost,
      controlsHost,
      flight,
    );
    ensureTheme();
    overlay.style.cssText += bgPatternCss(ctx.store.get().biomes.current);
    root.appendChild(overlay);

    // ── what the host gives the game ──
    const env: MathGameEnv = {
      ctx,
      stage: stageHost,
      step: spec.step,
      keypad(on) {
        if (phase === 'answering') keypad.hidden = !on;
      },
      entry(ok) {
        if (phase !== 'answering' || ok) return;
        wrongEntries += 1;
        ctx.audio.sfx('wrong');
        pulse(stageHost, 'mx-shake', WRONG_ENTRY_PAUSE_MS);
        fuse?.pauseFor(WRONG_ENTRY_PAUSE_MS);
      },
      nudge(reason: NudgeReason) {
        if (phase !== 'answering') return;
        nudgeSlot.replaceChildren(h('div', { class: 'mx-nudge', testid: 'math-nudge', role: 'status' }, MATH_OVERLAY.nudge[reason]));
        pulse(stageHost, 'nudge', 350);
        if (nudgeTimer) clearTimeout(nudgeTimer);
        nudgeTimer = setTimeout(() => { nudgeSlot.replaceChildren(); nudgeTimer = null; }, NUDGE_MS);
      },
      helpOpened() {
        if (phase === 'answering') helpUsed = true;
      },
      finish(r) {
        if (phase !== 'answering') return;
        if (r.partResults) partResults = [...r.partResults];
        end({ correct: r.correct, revealed: r.revealed, timedOut: false }, r.expected, r.misconception);
      },
      replayed() {
        if (phase === 'answering') replayed = true;
      },
    };

    try {
      ui = startMathGame(games, env, spec);
    } catch (e) {
      // a broken game must never trap the child: leave without a heart, and mark the outcome as failed
      // so the flow skips settling it (a bug is not the child's mistake)
      console.error(e);
      fuse?.stop();
      phase = 'closed';
      overlay.remove();
      const failed: FailedMathOutcome = { ...outcome({ correct: false, revealed: false, timedOut: false }), failed: true };
      resolve(failed);
      return;
    }

    exerciseShown(
      spec,
      (correct) => { if (phase === 'answering') ui?.autoAnswer(correct); },
      {
        taps: () => (phase === 'answering' ? ui?.solution() ?? [] : []),
        wrongTap: () => (phase === 'answering' ? ui?.wrongTap() ?? null : null),
        fuse: () => fuse?.debug() ?? null,
      },
    );
    if (fuse) ctx.audio.sfx('fuse-hiss');

    // ── ending ──
    function onTimeout(): void {
      if (phase !== 'answering') return;
      ctx.audio.sfx('fuse-pop');
      end({ correct: false, revealed: false, timedOut: true });
    }

    function end(o: { correct: boolean; revealed: boolean; timedOut: boolean }, expected?: string, misconception?: Misconception): void {
      fuse?.stop();
      stageHost.classList.add('is-locked');
      digitKeypadSetDisabled(keypad, true);
      result = outcome(o);
      if (o.correct) void celebrate();
      else void showWrong(o.timedOut, expected, misconception);
    }

    /** The board collapses into a few drops that fly to the bag on the top bar; the count bumps when they arrive. */
    function flyDrops(): void {
      const n = helpUsed ? 3 : 4;
      const bagTarget = bagBefore + 1;
      session.mathBag = bagTarget;
      const base = overlay.getBoundingClientRect();
      const from = stageHost.getBoundingClientRect();
      const to = bag.getBoundingClientRect();
      const fx = from.left - base.left + from.width / 2;
      const fy = from.top - base.top + from.height / 2;
      const tx = to.left - base.left + to.width / 2;
      const ty = to.top - base.top + to.height / 2;
      const calm = prefersReducedMotion();
      for (let i = 0; i < n; i += 1) {
        const drop = h('i', { class: ['mx-drop', `mx-drop-${spec.game}`], testid: 'bag-drop', style: { left: `${fx}px`, top: `${fy}px` } });
        flight.appendChild(drop);
        if (calm || typeof drop.animate !== 'function') continue;
        const spread = (i - (n - 1) / 2) * 26;
        drop.animate(
          [
            { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0 },
            { transform: `translate(calc(-50% + ${spread}px), calc(-50% - 26px)) scale(1.15)`, opacity: 1, offset: 0.28 },
            { transform: `translate(calc(-50% + ${tx - fx}px), calc(-50% + ${ty - fy}px)) scale(0.55)`, opacity: 1 },
          ],
          { duration: FLY_MS, delay: FLY_DELAY_MS + i * FLY_STAGGER_MS, easing: 'cubic-bezier(.5,0,.7,.6)', fill: 'both' },
        );
      }
      after(() => stageHost.classList.add('is-collapsing'), COLLAPSE_AT_MS);
      after(() => {
        flight.replaceChildren();
        bag.dataset.count = String(bagTarget);
        bagCount.textContent = String(bagTarget);
        bag.setAttribute('aria-label', MATH_OVERLAY.bag.aria(bagTarget));
        pulse(bag, 'is-bumped', 450);
        ctx.audio.sfx('pickup');
      }, FLY_DELAY_MS + FLY_MS + (n - 1) * FLY_STAGGER_MS);
    }

    function praise(text: string): void {
      head.classList.add('is-praising');
      head.appendChild(h('div', { class: 'mx-praise', testid: 'exercise-praise', 'aria-hidden': 'true' }, text));
    }

    async function celebrate(): Promise<void> {
      phase = 'celebrate';
      ctx.audio.sfx('correct');
      overlay.classList.add('is-correct');
      scene?.classList.add('is-cleared');
      if (crownFlag) crownFlag.dataset.state = 'up';
      void burstFrom(overlay, stageHost, { count: 22, palette: PARTICLE_PALETTES.stone.concat(PARTICLE_PALETTES.gold) });
      if (foe && isBoss) {
        setTimeout(() => ctx.audio.sfx('break'), 140);
        foe.hit(overlay);
        // the cracked block throws chips
        const seg = foe.el.querySelector<HTMLElement>('.hp-seg-break');
        if (seg) void burstFrom(overlay, seg, { count: 12, palette: PARTICLE_PALETTES.stone.concat(['#ff7a64', '#ffd24a']), spread: 80 });
        praise(pick(G.boss.hit));
      } else {
        if (foe) void foe.poof(overlay);
        if (warmBoss) pulse(warmBoss, 'foe-hit', 520);
        if (!skipsGenericPraise(spec)) praise(pick(G.exercise.praise));
      }
      flyDrops();
      // the click that follows the finishing tap must not skip the happy ending: arm the skip a moment later
      const skip = new Promise<void>((r) => {
        setTimeout(() => overlay.addEventListener('click', () => r(), { once: true }), CELEBRATE_SKIP_ARM_MS);
      });
      await Promise.race([sleep(CELEBRATE_MS), skip]);
      close();
    }

    /** The boss is pleased with a miss: it bobs and laughs. */
    function bossLaughs(): void {
      if (foe) foe.laugh();
      if (warmBoss) pulse(warmBoss, 'foe-laugh', 900);
      if (laughBubble) {
        laughBubble.hidden = false;
        after(() => { laughBubble.hidden = true; }, 1400);
      }
    }

    async function showWrong(timedOut: boolean, expectedFromGame?: string, misconception?: Misconception): Promise<void> {
      phase = 'feedback';
      if (!timedOut) ctx.audio.sfx('wrong');
      overlay.classList.add('is-wrong', 'has-feedback');
      pulse(stageHost, 'shake', 520);
      if (isBoss || warmBoss) bossLaughs(); else foe?.stomp();
      let sparkSaved = false;
      let shieldSaved = false;
      let heartLost = false;
      if (opts.heartsAtStake) {
        if (opts.absorbHeartLoss?.()) {
          sparkSaved = true;
        } else {
          const res = loseHeartNow(ctx);
          shieldSaved = res.shieldUsed;
          heartLost = res.lost;
          hearts.set(ctx.store.get().hearts);
          if (heartLost) setTimeout(() => { ctx.audio.sfx('heart-lose'); hearts.animateLoss(); }, 240);
        }
      }
      const expected = expectedFromGame?.trim() || expectedText(spec);
      const note = sparkSaved
        ? h('div', { class: 'chip chip-good', testid: 'spark-note' }, '⚡ ', MATH_OVERLAY.sparkSaved)
        : shieldSaved
          ? h('div', { class: 'chip chip-good', testid: 'shield-note' }, '🛡 ', G.exercise.shieldSaved)
          : heartLost
            ? h('div', { class: 'chip chip-bad', testid: 'heart-lost-note' }, '💔 ', G.exercise.heartLost)
            : null;
      // the rule behind the miss, in one line (a timeout is a plain miss: no tag, no line)
      const line = timedOut ? null : feedbackLineFor(misconception);
      const panel = h('div', { class: 'feedback mx-feedback', testid: 'exercise-feedback', 'data-reason': timedOut ? 'timeout' : 'miss' },
        h('h2', { class: 'feedback-title pixel' }, timedOut ? MATH_OVERLAY.timeout.title : pick(G.exercise.gentle)),
        timedOut ? h('div', { class: 'chip chip-long', testid: 'timeout-note' }, '🧨 ', MATH_OVERLAY.timeout.body) : null,
        note,
        h('div', { class: 'feedback-label' }, MATH_OVERLAY.correctIs),
        h('div', { class: 'mx-expected', dir: 'ltr', testid: 'exercise-expected', 'data-expected': expected }, expected),
        line ? h('p', { class: 'mx-hint', testid: 'math-feedback-line', role: 'note' }, line) : null,
        h('div', { class: 'feedback-actions' },
          stoneButton({ label: G.common.continue, variant: 'green', big: true, testid: 'exercise-continue', onClick: () => close() }),
        ),
      );
      controlsHost.replaceChildren(panel);
    }

    function close(): void {
      if (phase === 'closed') return;
      phase = 'closed';
      fuse?.stop();
      if (nudgeTimer) clearTimeout(nudgeTimer);
      for (const id of later) clearTimeout(id);
      later.clear();
      flight.remove();
      try {
        ui?.dispose();
      } catch (e) {
        console.error(e);
      }
      overlay.classList.add('ex-out');
      exerciseClosed();
      const out = result ?? outcome({ correct: false, revealed: false, timedOut: false });
      setTimeout(() => { overlay.remove(); flushToasts(root); }, 200);
      resolve(out);
    }
  });
}
