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
