/**
 * The citadel station plug-in contract (lead-owned, ADR-0054; plan 2026-12-23 §A.3).
 *
 * The station host (citadel-station.ts, task U-CITHOST) owns what is the same for every station: the top bar, the
 * 3 lanterns, the key/free-run bookkeeping (core startRun), the in-game Hebrew keyboard, the fuse for the arena and
 * the scroll, the summary chest (core settleRun) and the test bridge. Each station (bridge, duel, detective, forge,
 * arena, scroll) is a StationFactory that renders into `env.stage` and reports through `env`, so all six can be
 * built in parallel. A station never opens the phone keyboard and never has a focusable input.
 */
import type { AppCtx } from '../../../app/contracts';
import type { CitadelStation, CitadelTier, CitadelWordOutcome, ContentItem } from '../../../core/types';

/** One real tap a test can perform: page.tap(`[data-testid="${testid}"]`). The in-game keyboard keys are 'key-<letter>'. */
export interface StationTap { testid: string }

export interface StationEnv {
  ctx: AppCtx;
  /** The station's stage (RTL; sentences right to left). */
  stage: HTMLElement;
  station: CitadelStation;
  tier: CitadelTier;
  /** Deterministic seed of this run (?seed= in tests). Builders take rng(seed). */
  seed: number;
  /** Show/hide the in-game Hebrew keyboard; typed text arrives in StationUi.onText. */
  keyboard(on: boolean): void;
  /** Lanterns left (3 at the start). */
  lanterns(): number;
  /** A wrong answer: blows out one lantern (sfx, animation). Returns the lanterns left; at 0 the host ends the run. */
  loseLantern(): number;
  /** One word's result (core recordCitadelWord). `item` is a bank or citadel item. */
  record(item: ContentItem, outcome: CitadelWordOutcome): void;
  /** Arena: the fuse of the current word (null when timers are off). The host calls `onTimeout` when it burns out. */
  fuse(limitMs: number | null, onTimeout: () => void): void;
  /** Ends the run once (later calls are ignored): the host settles it and shows the chest. */
  finish(r: { completed: boolean; correctWords: number; score?: number; scrollId?: string; familyId?: string }): void;
}

export interface StationUi {
  /** Text typed on the in-game keyboard (the host's keyboard routes it). */
  onText?(value: string): void;
  /** Test bridge: answer the current step correctly / wrongly through the SAME handlers as real taps. */
  autoAnswer(correct: boolean): void;
  /** The taps that solve the current step from its state. */
  solution(): StationTap[];
  /** One tap that is wrong for the current step (null if none applies). */
  wrongTap(): StationTap | null;
  dispose(): void;
}

export type StationFactory = (env: StationEnv) => StationUi;
export type StationRegistry = Record<CitadelStation, StationFactory>;
