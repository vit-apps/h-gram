/**
 * Multiplication facts (מסילת הקרונות): choose / type / missing / divide (math-expert, M2 + M-FACT).
 *
 * A fact item is one unordered pair (a×b and b×a are one item, gameplay §0). Each exercise shows the two
 * factors (גורמים) in a random order, so both orders get practised; the product (מכפלה) is the answer,
 * except in `missing` (6 × ? = 42) and `divide` (42 : 6 = ?), where the hidden factor is.
 *
 * `divide` (phase 2) is drawn at the `fact-missing` step, about half the time from the seed. It reuses the
 * fact item: a × b, b × a, ab : a and ab : b are one fact family, so progress stays per fact. The draw comes
 * after every phase-1 draw, so a seed that stays `missing` gives exactly the phase-1 spec.
 *
 * `choose` distractors (design/specs/math-ladders.md §3) model the two common fact errors: a counting slip
 * (product ± one factor: 7 × 8 → 48 or 64) and a memory confusion with a nearby table fact
 * (7 × 8 = 56 vs 54 = 6 × 9). Every option is a positive integer; the right answer lands in a random position.
 */
import { createRng } from '../core/rng';
import type { FactSpec, FactStep, MathAnswer, MathCheck, MathExerciseRef, MathFactItem, Rng } from '../core/types';

const FORM_OF: Record<FactStep, FactSpec['form']> = {
  'fact-choose': 'choose',
  'fact-type': 'type',
  'fact-missing': 'missing',
};

/** Salt so a fact and a level item that happen to share a seed don't draw the same random stream. */
const FACT_SALT = 0x5f3759df;

function isFactStep(s: string): s is FactStep {
  return s in FORM_OF;
}

export function genFact(ref: MathExerciseRef, item: MathFactItem): FactSpec {
  if (ref.itemId !== item.id) throw new Error(`genFact: ref ${ref.itemId} does not match item ${item.id}`);
  if (!isFactStep(ref.step)) throw new Error(`genFact: ${ref.step} is not a fact step`);
  const recovery = ref.variant === 'recovery';
  // Golden-apple recovery: always the 3-option form (gameplay §6.3).
  const step: FactStep = recovery ? 'fact-choose' : ref.step;
  const form = FORM_OF[step];
  const rng = createRng((ref.seed ^ FACT_SALT) >>> 0);

  const swap = rng.next() < 0.5;
  const a = swap ? item.b : item.a;
  const b = swap ? item.a : item.b;
  const product = a * b;

  const spec: FactSpec = {
    game: 'fact', itemId: ref.itemId, step, seed: ref.seed, timerKey: 'fact',
    a, b, form, product, answer: product,
  };
  if (recovery) spec.variant = 'recovery';

  if (form === 'missing') {
    const hidden = rng.next() < 0.5 ? 'a' : 'b';
    spec.hidden = hidden;
    spec.answer = hidden === 'a' ? a : b;
    if (rng.next() < 0.5) {
      spec.form = 'divide';
      spec.options = rng.shuffle(divideOptions(spec.answer, hidden === 'a' ? b : a, rng));
    }
  } else if (form === 'choose') {
    spec.options = rng.shuffle([product, ...distractors(a, b, rng)]);
  }
  return spec;
}

/** Every product of the 2–10 table (factors 2..10), ascending, without repeats. */
const TABLE: readonly number[] = (() => {
  const set = new Set<number>();
  for (let x = 2; x <= 10; x++) for (let y = x; y <= 10; y++) set.add(x * y);
  return [...set].sort((u, v) => u - v);
})();

/**
 * Two distinct positive distractors ≠ a×b (math-ladders.md §3):
 * 1. ±a: product ± one of the displayed factors (one group too many or too few). p − f ≥ 2 since both factors ≥ 2.
 * 2. neighbour product: the 2–10 table product nearest in value to the answer, other than the answer
 *    and distractor 1, random tie-break (7 × 8 = 56 → 54 = 6 × 9).
 */
function distractors(a: number, b: number, rng: Rng): [number, number] {
  const p = a * b;
  const f = rng.next() < 0.5 ? a : b;
  const d1 = rng.next() < 0.5 ? p - f : p + f;
  let best = Number.POSITIVE_INFINITY;
  let near: number[] = [];
  for (const t of TABLE) {
    if (t === p || t === d1) continue;
    const dist = Math.abs(t - p);
    if (dist < best) { best = dist; near = [t]; } else if (dist === best) near.push(t);
  }
  return [d1, rng.pick(near)];
}

/**
 * The 3 tiles of a division fact `product : divisor = answer` (math-phase2-pedagogy.md §2.2):
 * 1. the answer
 * 2. answer ± 1, a near-miss recall slip; the direction is random among the values that are not the divisor
 *    (answer ≥ 2, so answer − 1 ≥ 1, and at most one of the two can equal the divisor)
 * 3. the divisor itself ("I wrote the number I saw"); for a square (4 : 2 = 2) it equals the answer, so answer + 2.
 * All three are distinct positive integers.
 */
function divideOptions(answer: number, divisor: number, rng: Rng): [number, number, number] {
  const near = [answer - 1, answer + 1].filter((x) => x >= 1 && x !== divisor);
  const d1 = near.length === 1 ? near[0]! : rng.pick(near);
  return [answer, d1, divisor !== answer ? divisor : answer + 2];
}

export function checkFact(spec: FactSpec, a: MathAnswer): MathCheck {
  const expected = String(spec.answer);
  if (a.game !== 'fact') return { verdict: 'wrong', expected };
  return Number.isInteger(a.value) && a.value === spec.answer ? { verdict: 'correct' } : { verdict: 'wrong', expected };
}

/**
 * Keypad digits as typed ('0'..'9' only) → the value to put in `MathAnswer.value`.
 * Leading zeros are accepted ('056' → 56). Nothing typed or any other character → null.
 */
export function factValueFromKeys(keys: string): number | null {
  if (!/^[0-9]+$/.test(keys)) return null;
  return Number.parseInt(keys, 10);
}
