/**
 * Bridge between the exercise overlays (word: src/ui/screens/exercise.ts,
 * math: src/ui/screens/math/overlay.ts) and the test hooks.
 * An overlay MUST call `exerciseShown` when an exercise appears and
 * `exerciseClosed` when it resolves. `answer` must submit through the same
 * code path as a real tap (correct → the expected answer, wrong → a wrong
 * answer), so tests exercise the real feedback/flow.
 *
 * Math games also pass `extra`: the tap sequence that solves the exercise from
 * its current state, one wrong tap, and the fuse. Every getter is read live on
 * each call (the state changes as the child or a test taps).
 */
import type { FuseDebug } from './contracts';
import type { ExerciseSpec, MathExerciseSpec } from '../core/types';
import type { MathTap } from '../ui/screens/math/game-api';
import type { CitadelReward, CitadelStation, CitadelTier } from '../core/types';

type AnySpec = ExerciseSpec | MathExerciseSpec;

export interface ExerciseHooks {
  taps?: () => MathTap[];
  wrongTap?: () => MathTap | null;
  fuse?: () => FuseDebug | null;
}

interface Current { spec: AnySpec; answer: (correct: boolean) => void; extra: ExerciseHooks }
let current: Current | null = null;

export function exerciseShown(spec: AnySpec, answer: (correct: boolean) => void, extra: ExerciseHooks = {}): void {
  current = { spec, answer, extra };
}
export function exerciseClosed(): void {
  current = null;
}
export function currentExercise(): AnySpec | null {
  return current?.spec ?? null;
}
export function answerCurrent(correct: boolean): boolean {
  if (!current) return false;
  current.answer(correct);
  return true;
}
/** The taps that solve the current math exercise, or null (no exercise, or not a math game). */
export function currentMathTaps(): MathTap[] | null {
  return current?.extra.taps?.() ?? null;
}
/** One wrong tap for the next expected entry, or null. */
export function currentWrongTap(): MathTap | null {
  return current?.extra.wrongTap?.() ?? null;
}
/** The fuse of the current exercise (word or math), or null when untimed. */
export function currentFuse(): FuseDebug | null {
  return current?.extra.fuse?.() ?? null;
}

// ───────────── citadel stations (phase 2; the station host calls these, plan 2026-12-23 §D) ─────────────

/** What a test sees of the current citadel step. `step` is the station's own label ('block-3', 'gap-1', 'fix-2', …). */
export interface CitadelStepInfo { station: CitadelStation; tier: CitadelTier; step: string; lanterns: number }

interface CurrentCitadel {
  info: () => CitadelStepInfo;
  answer: (correct: boolean) => void;
  taps: () => MathTap[];
  wrongTap: () => MathTap | null;
  fuse: () => FuseDebug | null;
}
let citadel: CurrentCitadel | null = null;

export function citadelShown(c: CurrentCitadel): void {
  citadel = c;
}
export function citadelClosed(): void {
  citadel = null;
}
export function currentCitadel(): CitadelStepInfo | null {
  return citadel?.info() ?? null;
}
/** Answers the current citadel step through the station's real handlers; false when no station is running. */
export function answerCitadel(correct: boolean): boolean {
  if (!citadel) return false;
  citadel.answer(correct);
  return true;
}
export function currentCitadelTaps(): MathTap[] | null {
  return citadel?.taps() ?? null;
}
export function currentCitadelWrongTap(): MathTap | null {
  return citadel?.wrongTap() ?? null;
}

const settledListeners = new Set<(reward: CitadelReward) => void>();
/** The host settled a run (core settleRun): the chest of the summary. The citadel.play test hook resolves with it. */
export function citadelSettled(reward: CitadelReward): void {
  for (const l of [...settledListeners]) {
    try { l(reward); } catch (e) { console.error(e); }
  }
}
export function onCitadelSettled(listener: (reward: CitadelReward) => void): () => void {
  settledListeners.add(listener);
  return () => { settledListeners.delete(listener); };
}
