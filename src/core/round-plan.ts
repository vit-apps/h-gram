import type { ContentItem, ExerciseType, Rng, SaveState } from './types';
import { SENTENCE_LADDER, WORD_LADDER } from './types';
import { exerciseTypeFor, ladderFor, newProgress } from './mastery';

/**
 * Exercise variety inside one round. See design/specs/game-rules-tuning.md ("Wave 4 fun pass").
 * Each item normally gets the exercise of its own mastery level. When more than `maxSameType`
 * items share a type, the extra ones move one ladder step: up if that step is not a
 * write-it-all exercise, otherwise down. Mastery is unaffected (the outcome counts for the item's
 * level whatever the type). Then the round starts with its easiest exercise and avoids the same
 * type twice in a row where it can.
 */
export const VARIETY = {
  maxSameType: 2,
  /** Never stretched *up* into these: writing a whole word/sentence must be earned on the ladder. */
  noStretchUpInto: ['hear-type', 'dictation', 'broken-ai'] as readonly ExerciseType[],
} as const;

export interface PlannedExercise {
  itemId: string;
  type: ExerciseType;
}

/** Global difficulty: the concept's 10-step order (word steps 1–6, sentence steps 7–10). */
const ORDER: readonly ExerciseType[] = [...WORD_LADDER, ...SENTENCE_LADDER];
const difficulty = (t: ExerciseType) => ORDER.indexOf(t);

/** Exercise types for `ids` (from buildRound), varied and ordered. Unknown ids are skipped. */
export function planRound(state: SaveState, content: readonly ContentItem[], ids: readonly string[], rng: Rng): PlannedExercise[] {
  const byId = new Map(content.map((c) => [c.id, c]));
  const items = ids.map((id) => byId.get(id)).filter((c): c is ContentItem => !!c);
  const level = (c: ContentItem) => state.progress[c.id]?.level ?? 0;
  const typeAt = (c: ContentItem, lvl: number) => exerciseTypeFor(c, { ...(state.progress[c.id] ?? newProgress(0)), level: lvl });

  const plan: PlannedExercise[] = items.map((c) => ({ itemId: c.id, type: exerciseTypeFor(c, state.progress[c.id]) }));
  const count = new Map<ExerciseType, number>();
  for (const p of plan) count.set(p.type, (count.get(p.type) ?? 0) + 1);
  const room = (t: ExerciseType) => (count.get(t) ?? 0) < VARIETY.maxSameType;

  for (const type of [...count.keys()]) {
    const holders = rng.shuffle(plan.map((p, i) => i).filter((i) => (plan[i] as PlannedExercise).type === type));
    let excess = holders.length - VARIETY.maxSameType;
    for (const i of holders) {
      if (excess <= 0) break;
      const item = items[i] as ContentItem;
      const lvl = level(item);
      const options: ExerciseType[] = [];
      if (lvl + 1 < ladderFor(item).length) {
        const up = typeAt(item, lvl + 1);
        if (!VARIETY.noStretchUpInto.includes(up)) options.push(up);
      }
      if (lvl > 0) options.push(typeAt(item, lvl - 1));
      const alt = options.find((t) => t !== type && room(t));
      if (!alt) continue;
      (plan[i] as PlannedExercise).type = alt;
      count.set(type, (count.get(type) ?? 0) - 1);
      count.set(alt, (count.get(alt) ?? 0) + 1);
      excess -= 1;
    }
  }
  return order(plan);
}

/** Easiest first; then never the same type back to back if another type is left (stable otherwise). */
function order(plan: PlannedExercise[]): PlannedExercise[] {
  if (plan.length === 0) return plan;
  const rest = [...plan];
  let first = 0;
  rest.forEach((p, i) => { if (difficulty(p.type) < difficulty((rest[first] as PlannedExercise).type)) first = i; });
  const out = rest.splice(first, 1);
  while (rest.length > 0) {
    const prev = (out[out.length - 1] as PlannedExercise).type;
    // prefer a different type; among those, the one most represented in what's left (prevents a run at the end)
    const left = new Map<ExerciseType, number>();
    for (const p of rest) left.set(p.type, (left.get(p.type) ?? 0) + 1);
    let pick = -1;
    rest.forEach((p, i) => {
      if (p.type === prev) return;
      if (pick < 0 || (left.get(p.type) ?? 0) > (left.get((rest[pick] as PlannedExercise).type) ?? 0)) pick = i;
    });
    out.push(...rest.splice(pick < 0 ? 0 : pick, 1));
  }
  return out;
}
