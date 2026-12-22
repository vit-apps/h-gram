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
import type { FactStep, MathExerciseSpec, MathGameKind, MathStep, NudgeReason } from '../../../core/types';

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
  /** Ends the exercise; the host shows the payoff/feedback and resolves runMath. Only the first call counts. */
  finish(r: { correct: boolean; revealed: boolean; expected?: string }): void;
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

/** Start a spec's game with the registry, keeping the spec/factory pairing type-safe. */
export function startMathGame(games: MathGameRegistry, env: MathGameEnv, spec: MathExerciseSpec): MathGameUi {
  switch (spec.game) {
    case 'column': return games.column(env, spec);
    case 'fact': return games.fact(env, spec);
    case 'tower': return games.tower(env, spec);
    case 'compare': return games.compare(env, spec);
    case 'well': return games.well(env, spec);
  }
}
