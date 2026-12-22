import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  answerCurrent, currentExercise, currentFuse, currentMathTaps, currentWrongTap, exerciseClosed, exerciseShown,
} from '../../../src/app/exercise-bridge';
import type { ExerciseSpec, MathExerciseSpec } from '../../../src/core/types';
import type { FuseDebug } from '../../../src/app/contracts';

const WORD: ExerciseSpec = { type: 'hear-type', itemId: 'w-a', answer: 'אבא', speak: true };
const FACT: MathExerciseSpec = {
  game: 'fact', itemId: 'f-3x7', step: 'fact-type', seed: 1, timerKey: 'fact',
  a: 7, b: 3, form: 'type', product: 21, answer: 21,
};
const FUSE: FuseDebug = { key: 'fact', limitMs: 20000, elapsedMs: 1200, paused: false, expired: false };

afterEach(() => exerciseClosed());

describe('exercise bridge', () => {
  it('is empty when nothing is shown', () => {
    expect(currentExercise()).toBeNull();
    expect(currentMathTaps()).toBeNull();
    expect(currentWrongTap()).toBeNull();
    expect(currentFuse()).toBeNull();
    expect(answerCurrent(true)).toBe(false);
  });

  it('word exercises behave as before: spec, answer, no math hooks', () => {
    const answer = vi.fn();
    exerciseShown(WORD, answer);
    expect(currentExercise()).toBe(WORD);
    expect(currentMathTaps()).toBeNull();
    expect(currentWrongTap()).toBeNull();
    expect(currentFuse()).toBeNull();
    expect(answerCurrent(false)).toBe(true);
    expect(answer).toHaveBeenCalledWith(false);
  });

  it('math exercises carry the taps, the wrong tap and the fuse, read live on every call', () => {
    const answer = vi.fn();
    let n = 0;
    exerciseShown(FACT, answer, {
      taps: () => [{ testid: `mkey-${n}` }, { testid: 'mkey-ok' }],
      wrongTap: () => ({ testid: 'mkey-9' }),
      fuse: () => ({ ...FUSE, elapsedMs: FUSE.elapsedMs + n }),
    });
    expect(currentExercise()).toBe(FACT);
    expect(currentMathTaps()).toEqual([{ testid: 'mkey-0' }, { testid: 'mkey-ok' }]);
    n = 2;
    expect(currentMathTaps()).toEqual([{ testid: 'mkey-2' }, { testid: 'mkey-ok' }]);
    expect(currentWrongTap()).toEqual({ testid: 'mkey-9' });
    expect(currentFuse()).toEqual({ ...FUSE, elapsedMs: 1202 });
    expect(answerCurrent(true)).toBe(true);
    expect(answer).toHaveBeenCalledWith(true);
  });

  it('a word exercise with a fuse exposes only the fuse', () => {
    exerciseShown(WORD, () => undefined, { fuse: () => FUSE });
    expect(currentFuse()).toEqual(FUSE);
    expect(currentMathTaps()).toBeNull();
  });

  it('a hook returning null stays null', () => {
    exerciseShown(FACT, () => undefined, { wrongTap: () => null, fuse: () => null });
    expect(currentWrongTap()).toBeNull();
    expect(currentFuse()).toBeNull();
  });

  it('closing clears everything; a new exercise replaces the old hooks', () => {
    exerciseShown(FACT, () => undefined, { taps: () => [{ testid: 'a' }], fuse: () => FUSE });
    exerciseShown(WORD, () => undefined);
    expect(currentMathTaps()).toBeNull();
    expect(currentFuse()).toBeNull();
    exerciseClosed();
    expect(currentExercise()).toBeNull();
  });
});
