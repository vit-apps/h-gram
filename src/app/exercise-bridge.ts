/**
 * Bridge between the exercise overlay and test hooks.
 * The overlay (src/ui/screens/exercise.ts) MUST call `exerciseShown` when an
 * exercise appears and `exerciseClosed` when it resolves. `answer` must submit
 * through the same code path as a real tap (correct → the expected answer,
 * wrong → a wrong answer), so tests exercise the real feedback/flow.
 */
import type { ExerciseSpec } from '../core/types';

interface Current { spec: ExerciseSpec; answer: (correct: boolean) => void }
let current: Current | null = null;

export function exerciseShown(spec: ExerciseSpec, answer: (correct: boolean) => void): void {
  current = { spec, answer };
}
export function exerciseClosed(): void {
  current = null;
}
export function currentExercise(): ExerciseSpec | null {
  return current?.spec ?? null;
}
export function answerCurrent(correct: boolean): boolean {
  if (!current) return false;
  current.answer(correct);
  return true;
}
