import { describe, expect, it } from 'vitest';
import {
  applyOutcome, applyOutcomeForKind, FAST_TRACK_MS, INTERVALS_MS, LEARNED_LEVEL, ladderFor, newProgress,
} from '../../../src/core/mastery';
import { isMathFastTrack, MATH_FAST_TRACK, mathLadder, mathStepFor } from '../../../src/core/math-mastery';
import { FACT_LADDER, MATH_LADDER } from '../../../src/core/types';
import type { ItemKind, ItemProgress } from '../../../src/core/types';
import { createRng } from '../../../src/core/rng';
import { colSpec, factSpec, outcome, prog } from './math-c2-fixtures';
import { DAY, MIN, NOW, sentence, word } from './fixtures';

const play = (kind: ItemKind, answers: { correct: boolean; timeMs?: number; fastTrack?: boolean; noBoxAdvance?: boolean }[], start = NOW) => {
  let p = newProgress(start);
  let t = start;
  for (const a of answers) {
    t += 1_000;
    p = applyOutcomeForKind(p, kind, a.correct, a.timeMs ?? 30_000, t, { fastTrack: a.fastTrack, noBoxAdvance: a.noBoxAdvance });
  }
  return p;
};

describe('ladders', () => {
  it('level items use MATH_LADDER, facts use FACT_LADDER (both 3 steps, learned at step 2)', () => {
    expect(mathLadder('m-add.1')).toBe(MATH_LADDER);
    expect(mathLadder('m-fadd.3')).toBe(MATH_LADDER);
    expect(mathLadder('f-3x7')).toBe(FACT_LADDER);
    expect(mathLadder('f-10x4')).toBe(FACT_LADDER);
    expect(MATH_LADDER).toEqual(['guided', 'plain', 'solo']);
    expect(FACT_LADDER).toEqual(['fact-choose', 'fact-type', 'fact-missing']);
    expect(LEARNED_LEVEL).toBe(2);
  });

  it('ladderFor knows the math kinds; word kinds are unchanged', () => {
    expect(ladderFor({ kind: 'word' })).toHaveLength(6);
    expect(ladderFor({ kind: 'sentence' })).toHaveLength(4);
    expect(ladderFor({ kind: 'math-level' })).toBe(MATH_LADDER);
    expect(ladderFor({ kind: 'math-fact' })).toBe(FACT_LADDER);
  });

  it('mathStepFor: the step at the item level, guided/fact-choose when unseen, clamped', () => {
    expect(mathStepFor('m-add.1')).toBe('guided');
    expect(mathStepFor('f-2x5')).toBe('fact-choose');
    expect(mathStepFor('m-add.1', prog({ level: 1 }))).toBe('plain');
    expect(mathStepFor('m-add.1', prog({ level: 2 }))).toBe('solo');
    expect(mathStepFor('f-2x5', prog({ level: 1 }))).toBe('fact-type');
    expect(mathStepFor('f-2x5', prog({ level: 2 }))).toBe('fact-missing');
    expect(mathStepFor('m-sub.4', prog({ level: 9 }))).toBe('solo');
    expect(mathStepFor('f-9x9', prog({ level: -3 }))).toBe('fact-choose');
  });
});

describe('math mastery (applyOutcomeForKind with math kinds)', () => {
  it('a level item needs 4 corrects to be learned (2 guided, 2 plain)', () => {
    const steps: number[] = [];
    let p = newProgress(NOW);
    for (let i = 1; i <= 4; i++) {
      p = applyOutcomeForKind(p, 'math-level', true, 30_000, NOW + i * MIN);
      steps.push(p.level);
    }
    expect(steps).toEqual([0, 1, 1, 2]);
    expect(p.level).toBeGreaterThanOrEqual(LEARNED_LEVEL);
    // never beyond the last step
    for (let i = 0; i < 6; i++) p = applyOutcomeForKind(p, 'math-level', true, 30_000, NOW + DAY * (i + 1));
    expect(p.level).toBe(2);
  });

  it('facts: the same 4-answer climb', () => {
    expect(play('math-fact', [{ correct: true }, { correct: true }, { correct: true }]).level).toBe(1);
    expect(play('math-fact', [{ correct: true }, { correct: true }, { correct: true }, { correct: true }]).level).toBe(2);
  });

  it('the word 8 s fast-track never applies to math kinds (a 2 s first answer is just a correct)', () => {
    const p = applyOutcomeForKind(newProgress(NOW), 'math-level', true, 2_000, NOW);
    expect(p.level).toBe(0);
    expect(p.streak).toBe(1);
    const f = applyOutcomeForKind(newProgress(NOW), 'math-fact', true, 1_000, NOW);
    expect(f.level).toBe(0);
  });

  it('fastTrack: +2 levels at once (learned with 1 correct), streak reset, box 1', () => {
    const p = applyOutcomeForKind(newProgress(NOW), 'math-level', true, 5_000, NOW, { fastTrack: true });
    expect(p).toMatchObject({ level: 2, streak: 0, box: 1, due: NOW + INTERVALS_MS[1]!, seen: 1, correct: 1 });
    const f = applyOutcomeForKind(newProgress(NOW), 'math-fact', true, 2_000, NOW, { fastTrack: true });
    expect(f.level).toBe(2);
  });

  it('fastTrack is ignored on a wrong answer', () => {
    const p = applyOutcomeForKind(newProgress(NOW), 'math-level', false, 5_000, NOW, { fastTrack: true });
    expect(p.level).toBe(0);
    expect(p.wrong).toBe(1);
  });

  it('noBoxAdvance (help used): the streak and level still count, the box does not move', () => {
    let p = newProgress(NOW);
    p = applyOutcomeForKind(p, 'math-level', true, 30_000, NOW, { noBoxAdvance: true });
    expect(p).toMatchObject({ level: 0, streak: 1, box: 0, correct: 1 });
    // still reviewed soon: due at the current box's interval (10 min), not "now"
    expect(p.due).toBe(NOW + INTERVALS_MS[0]!);
    p = applyOutcomeForKind(p, 'math-level', true, 30_000, NOW + 11 * MIN, { noBoxAdvance: true });
    expect(p).toMatchObject({ level: 1, streak: 0, box: 0 });
  });

  it('noBoxAdvance on an on-time review keeps the box and reschedules at that box', () => {
    const p0 = prog({ level: 2, box: 3, seen: 8, correct: 8, due: NOW - 1 });
    const p = applyOutcomeForKind(p0, 'math-level', true, 30_000, NOW, { noBoxAdvance: true });
    expect(p.box).toBe(3);
    expect(p.due).toBe(NOW + INTERVALS_MS[3]!);
    // without help the same review climbs a box
    const q = applyOutcomeForKind(p0, 'math-level', true, 30_000, NOW);
    expect(q.box).toBe(4);
  });

  it('noBoxAdvance before the due date leaves due untouched (as any early practice)', () => {
    const p0 = prog({ level: 1, box: 2, seen: 3, correct: 3, due: NOW + DAY });
    const p = applyOutcomeForKind(p0, 'math-level', true, 30_000, NOW, { noBoxAdvance: true });
    expect(p.due).toBe(NOW + DAY);
    expect(p.box).toBe(2);
  });

  it('a miss: back one level only from solo, streak and box reset, due in 10 min', () => {
    const solo = applyOutcomeForKind(prog({ level: 2, box: 3, seen: 6, streak: 1 }), 'math-level', false, 30_000, NOW);
    expect(solo).toMatchObject({ level: 1, box: 0, streak: 0, due: NOW + 10 * MIN, wrong: 1 });
    const plain = applyOutcomeForKind(prog({ level: 1, box: 1, seen: 3 }), 'math-fact', false, 30_000, NOW);
    expect(plain.level).toBe(1);
    const guided = applyOutcomeForKind(prog({ level: 0, seen: 1 }), 'math-level', false, 30_000, NOW);
    expect(guided.level).toBe(0);
  });
});

describe('word mastery is unchanged by the new optional argument', () => {
  const w = word('w-table', 'שולחן', { tags: ['final-letters'] });
  const s = sentence('s-run', 'הילד רץ לגן', ['רץ']);

  it('property: 2,000 random answer sequences give identical progress with and without `{}`', () => {
    const rng = createRng(11);
    for (let run = 0; run < 2_000; run++) {
      const item = rng.next() < 0.5 ? w : s;
      let a: ItemProgress = newProgress(NOW);
      let b: ItemProgress = newProgress(NOW);
      let c: ItemProgress = newProgress(NOW);
      let t = NOW;
      const n = rng.int(1, 12);
      for (let i = 0; i < n; i++) {
        t += rng.int(0, 3) * DAY + rng.int(0, 30) * MIN;
        const correct = rng.next() < 0.7;
        const timeMs = rng.int(1_000, 20_000);
        a = applyOutcome(a, item, correct, timeMs, t);
        b = applyOutcomeForKind(b, item.kind, correct, timeMs, t, {});
        c = applyOutcomeForKind(c, item.kind, correct, timeMs, t);
      }
      expect(b).toEqual(a);
      expect(c).toEqual(a);
    }
  });

  it('the word fast-track still fires under 8 s on a first attempt', () => {
    expect(applyOutcomeForKind(newProgress(NOW), 'word', true, FAST_TRACK_MS - 1, NOW).level).toBe(2);
    expect(applyOutcomeForKind(newProgress(NOW), 'word', true, FAST_TRACK_MS, NOW).level).toBe(0);
  });
});

describe('isMathFastTrack (gameplay §0)', () => {
  const fresh = newProgress(NOW);
  const EXP = 30_000;

  it('level item: first attempt, correct, no wrong entry, no help, under 0.6 × expected', () => {
    expect(MATH_FAST_TRACK).toEqual({ levelRatio: 0.6, factMs: 3_000 });
    expect(isMathFastTrack(outcome(colSpec(), { timeMs: 0.6 * EXP - 1 }), fresh, EXP)).toBe(true);
    expect(isMathFastTrack(outcome(colSpec(), { timeMs: 0.6 * EXP }), fresh, EXP)).toBe(false);
  });

  it('no fast-track on any blemish', () => {
    const quick = { timeMs: 1_000 };
    expect(isMathFastTrack(outcome(colSpec(), { ...quick, wrongEntries: 1 }), fresh, EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), { ...quick, helpUsed: true }), fresh, EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), { ...quick, revealed: true, correct: false }), fresh, EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), { ...quick, correct: false }), fresh, EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), { ...quick, timedOut: true }), fresh, EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), quick), prog({ seen: 1 }), EXP)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec('m-add.1', { variant: 'recovery' }), quick), fresh, EXP)).toBe(false);
  });

  it('facts: first attempt correct in under 3 s, whatever expected is', () => {
    expect(isMathFastTrack(outcome(factSpec(), { timeMs: 2_999 }), fresh, 5_000)).toBe(true);
    expect(isMathFastTrack(outcome(factSpec(), { timeMs: 3_000 }), fresh, 5_000)).toBe(false);
    expect(isMathFastTrack(outcome(factSpec(), { timeMs: 2_999 }), fresh, 100_000)).toBe(true);
    expect(isMathFastTrack(outcome(factSpec(), { timeMs: 1_000, wrongEntries: 1, correct: false }), fresh, 5_000)).toBe(false);
    expect(isMathFastTrack(outcome(factSpec(), { timeMs: 1_000 }), prog({ seen: 2 }), 5_000)).toBe(false);
  });

  it('a non-positive or non-finite expected time never fast-tracks a level item', () => {
    expect(isMathFastTrack(outcome(colSpec(), { timeMs: 1 }), fresh, 0)).toBe(false);
    expect(isMathFastTrack(outcome(colSpec(), { timeMs: 1 }), fresh, Number.NaN)).toBe(false);
  });
});
