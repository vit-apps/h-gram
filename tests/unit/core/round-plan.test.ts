import { describe, expect, it } from 'vitest';
import { planRound, VARIETY } from '../../../src/core/round-plan';
import { exerciseTypeFor, newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { WORD_LADDER } from '../../../src/core/types';
import type { ContentItem, ExerciseType, SaveState } from '../../../src/core/types';
import { NOW, sentence, state, word } from './fixtures';

const words = Array.from({ length: 8 }, (_, i) => word(`w-${i}`, 'שולחן', { tags: ['final-letters'] }));
const sents = Array.from({ length: 3 }, (_, i) => sentence(`s-${i}`, 'הילד רץ לגן', ['רץ']));
const content: ContentItem[] = [...words, ...sents];

function at(s: SaveState, id: string, level: number): void {
  s.progress[id] = { ...newProgress(NOW), seen: 3, level };
}

const counts = (types: ExerciseType[]) => {
  const m = new Map<ExerciseType, number>();
  for (const t of types) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
};

describe('planRound (exercise variety in a round)', () => {
  it('keeps every item and gives each a type', () => {
    const s = state();
    const ids = ['w-0', 'w-1', 's-0'];
    const plan = planRound(s, content, ids, createRng(1));
    expect(plan.map((p) => p.itemId).sort()).toEqual([...ids].sort());
  });

  it('a brand-new player never gets 5 missing-letter exercises in a row', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planRound(state(), content, ['w-0', 'w-1', 'w-2', 'w-3', 'w-4'], createRng(seed));
      const c = counts(plan.map((p) => p.type));
      expect(c.size).toBeGreaterThanOrEqual(2);
      expect(Math.max(...c.values())).toBeLessThanOrEqual(VARIETY.maxSameType + 1);
      // only one step up: new words get missing-letter or pick-correct
      expect(plan.every((p) => p.type === 'missing-letter' || p.type === 'pick-correct')).toBe(true);
    }
  });

  it('items at the same middle level spread over neighbouring steps (at most maxSameType each)', () => {
    const s = state();
    for (const w of words) at(s, w.id, 2);
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planRound(s, content, ['w-0', 'w-1', 'w-2', 'w-3', 'w-4'], createRng(seed));
      const c = counts(plan.map((p) => p.type));
      expect(Math.max(...c.values())).toBeLessThanOrEqual(VARIETY.maxSameType);
      for (const p of plan) {
        const idx = WORD_LADDER.indexOf(p.type);
        expect(Math.abs(idx - 2)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('never stretches up into a write-it-all exercise (hear-type, dictation, broken-ai)', () => {
    const s = state();
    for (const w of words) at(s, w.id, 4); // hear-tiles; up would be hear-type
    for (const x of sents) at(s, x.id, 1); // missing-word; up would be dictation
    for (let seed = 1; seed <= 30; seed++) {
      const plan = planRound(s, content, ['w-0', 'w-1', 'w-2', 'w-3', 's-0', 's-1', 's-2'], createRng(seed));
      for (const p of plan) {
        const own = exerciseTypeFor(content.find((c) => c.id === p.itemId)!, s.progress[p.itemId]);
        if (p.type !== own) expect(['hear-type', 'dictation', 'broken-ai']).not.toContain(p.type);
      }
    }
  });

  it('a round with mixed levels keeps each item at its own level', () => {
    const s = state();
    [0, 1, 2, 3, 4].forEach((lvl, i) => at(s, `w-${i}`, lvl));
    const ids = ['w-0', 'w-1', 'w-2', 'w-3', 'w-4'];
    const plan = planRound(s, content, ids, createRng(2));
    for (const p of plan) {
      expect(p.type).toBe(exerciseTypeFor(content.find((c) => c.id === p.itemId)!, s.progress[p.itemId]));
    }
  });

  it('starts with the easiest exercise and avoids the same type back to back when it can', () => {
    const s = state();
    at(s, 'w-0', 4); at(s, 'w-1', 4); at(s, 'w-2', 0); at(s, 's-0', 0); at(s, 'w-3', 4);
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planRound(s, content, ['w-0', 'w-1', 'w-2', 's-0', 'w-3'], createRng(seed));
      expect(plan[0]!.type).toBe('missing-letter');
      for (let i = 1; i < plan.length; i++) {
        if (plan[i]!.type === plan[i - 1]!.type) {
          // only allowed when every remaining item had that type
          const rest = plan.slice(i).map((p) => p.type);
          expect(new Set(rest).size).toBe(1);
        }
      }
    }
  });

  it('skips unknown ids', () => {
    expect(planRound(state(), content, ['nope', 'w-0'], createRng(1)).map((p) => p.itemId)).toEqual(['w-0']);
  });
});
