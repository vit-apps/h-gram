/**
 * The math game plug-in contract (lead-owned, ADR-0049; plan §A.7).
 *
 * The overlay host (overlay.ts, screens-dev U0) owns the fuse, the shared digit
 * keypad, hearts, sfx and the payoff/feedback. Each of the five games
 * (column, cart, tower, compare, well) is a MathGameFactory that renders into
 * `env.stage` and reports through `env`. The games are independent of each
 * other, so all five can be built in parallel.
 */
import type { AppCtx } from '../../../app/contracts';
import type { FactStep, MathExerciseSpec, MathGameKind, MathStep, Misconception, NudgeReason } from '../../../core/types';

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'back' | 'ok';

/** Every keypad key, in keypad order (digits, then back and ok). */
export const KEYPAD_KEYS: readonly KeypadKey[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', 'ok'];

/** The testid of a keypad key: 'mkey-0'..'mkey-9', 'mkey-back', 'mkey-ok'. */
export function keypadTestid(k: KeypadKey): string {
  return `mkey-${k}`;
}

/** One real tap a test can perform: page.tap(`[data-testid="${testid}"]`). */
export interface MathTap { testid: string }

/** What the host gives a game. */
export interface MathGameEnv {
  ctx: AppCtx;
  /** The game's stage (LTR container, above the keypad). */
  stage: HTMLElement;
  step: MathStep | FactStep;
  /** Show/hide the shared digit keypad (testids 'mkey-0'..'mkey-9', 'mkey-back', 'mkey-ok'). */
  keypad(on: boolean): void;
  /** The host plays sfx/shake, pauses the fuse 600 ms on a wrong entry, and counts wrongEntries. */
  entry(ok: boolean): void;
  /** Right value in the wrong form: the host shows the nudge; no try is used. */
  nudge(reason: NudgeReason): void;
  /** Help (🔦) opened; marks helpUsed. */
  helpOpened(): void;
  /**
   * Ends the exercise; the host shows the payoff/feedback and resolves runMath. Only the first call counts.
   * Phase 2: `partResults` (table: one per blank; parts games: one per part) goes into MathOutcome.partResults;
   * `misconception` (from ctx.math's check) lets the host show the one-line MATH_FEEDBACK after a miss (U-HOST).
   */
  finish(r: { correct: boolean; revealed: boolean; expected?: string; partResults?: boolean[]; misconception?: Misconception }): void;
  /** Phase 2 (word problems): the read-aloud button was used; sets MathOutcome.replayed. Optional for test fakes. */
  replayed?(): void;
}

/** What a game gives the host. */
export interface MathGameUi {
  /** Keypad keys routed by the host (tile games ignore them). */
  onKey(k: KeypadKey): void;
  /** Test bridge: reach a correct/wrong finish through the SAME handlers as real input. */
  autoAnswer(correct: boolean): void;
  /** The tap sequence that solves the exercise from its current state. */
  solution(): MathTap[];
  /** One tap that is wrong for the next expected entry (null if none applies). */
  wrongTap(): MathTap | null;
  dispose(): void;
}

export type MathGameFactory<G extends MathGameKind> =
  (env: MathGameEnv, spec: Extract<MathExerciseSpec, { game: G }>) => MathGameUi;

/** One factory per game kind (games.ts builds it; the host looks the spec's game up here). */
export type MathGameRegistry = { [G in MathGameKind]: MathGameFactory<G> };

/** The games added in phase 2 (plan 2026-12-23 §A.3). Their host-side texts live with the game, not in overlay.ts. */
export type Phase2GameKind = 'order' | 'table' | 'rect' | 'poly' | 'ops' | 'round' | 'word';
export const PHASE2_GAME_KINDS: readonly Phase2GameKind[] = ['order', 'table', 'rect', 'poly', 'ops', 'round', 'word'];

/** The scene strip above the board (overlay.css). null = the game draws its own landscape. */
export type MathScene = 'column' | 'tower' | 'compare' | 'well' | 'farm' | 'temple' | 'village' | 'falls' | null;

/**
 * What the host needs from a phase-2 game besides the factory: the one-line prompt, the right answer for the
 * feedback after a miss (digits and math signs only, LTR), the scene strip, and whether the game plays its own
 * celebration (the host then skips the generic praise). Exported by each game file next to its factory.
 */
export interface MathGameMeta<G extends MathGameKind> {
  prompt(spec: Extract<MathExerciseSpec, { game: G }>): string;
  expected(spec: Extract<MathExerciseSpec, { game: G }>): string;
  scene: MathScene;
  ownCelebration?(spec: Extract<MathExerciseSpec, { game: G }>): boolean;
}
export type Phase2MetaRegistry = { [G in Phase2GameKind]: MathGameMeta<G> };

/** The meta of a phase-2 spec (type-safe pairing; null for the five phase-1 games, which overlay.ts handles itself). */
export function phase2Meta(meta: Phase2MetaRegistry, spec: MathExerciseSpec): MathGameMeta<MathGameKind> | null {
  switch (spec.game) {
    case 'order': case 'table': case 'rect': case 'poly': case 'ops': case 'round': case 'word':
      return meta[spec.game] as unknown as MathGameMeta<MathGameKind>;
    default:
      return null;
  }
}

/** Start a spec's game with the registry, keeping the spec/factory pairing type-safe. */
export function startMathGame(games: MathGameRegistry, env: MathGameEnv, spec: MathExerciseSpec): MathGameUi {
  switch (spec.game) {
    case 'column': return games.column(env, spec);
    case 'fact': return games.fact(env, spec);
    case 'tower': return games.tower(env, spec);
    case 'compare': return games.compare(env, spec);
    case 'well': return games.well(env, spec);
    case 'order': return games.order(env, spec);
    case 'table': return games.table(env, spec);
    case 'rect': return games.rect(env, spec);
    case 'poly': return games.poly(env, spec);
    case 'ops': return games.ops(env, spec);
    case 'round': return games.round(env, spec);
    case 'word': return games.word(env, spec);
  }
}
