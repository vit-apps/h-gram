/**
 * Bridge between the event screens and test hooks (like exercise-bridge.ts).
 * A running game registers a driver; `solveCurrentEvent` plays it to the end through the same
 * model and render code as real taps, so the finish path (finishEvent, chest) is the real one.
 */
import type { EventKind } from '../core/events';

export type SolveMode = 'clean' | 'with-miss' | 'fail';

interface Current { kind: EventKind; solve: (mode: SolveMode) => void | Promise<void> }
let current: Current | null = null;

export function eventShown(kind: EventKind, solve: Current['solve']): void {
  current = { kind, solve };
}
export function eventClosed(): void {
  current = null;
}
export function currentEventKind(): EventKind | null {
  return current?.kind ?? null;
}
/** Plays the running event game: 'clean' = no help, 'with-miss' = one word needs help, 'fail' = all need help (or the secret word is lost). */
export function solveCurrentEvent(mode: SolveMode): boolean {
  if (!current) return false;
  void current.solve(mode);
  return true;
}
