/**
 * Fraction arithmetic helpers (math-expert, M3). Pure, integer-only, no floating point:
 * every comparison is a cross-multiplication, so 1/3 vs 2/6 is exactly equal.
 *
 * Terms (as in a Hebrew math notebook): מונה = n (numerator), מכנה = d (denominator),
 * שבר מעורב = MixedNumber (whole + n/d), שלם = whole.
 */
import type { Fraction, MathExerciseRef, MixedNumber, Rng } from '../core/types';
import { createRng } from '../core/rng';

function assertInt(x: number, what: string): void {
  if (!Number.isInteger(x)) throw new Error(`fractions: ${what} must be an integer, got ${x}`);
}

function assertFraction(f: Fraction): void {
  assertInt(f.n, 'numerator');
  assertInt(f.d, 'denominator');
  if (f.d <= 0) throw new Error(`fractions: denominator must be positive, got ${f.d}`);
  if (f.n < 0) throw new Error(`fractions: numerator must not be negative, got ${f.n}`);
}

/** Greatest common divisor of |a| and |b| (Euclid). gcd(0, 0) = 0, gcd(a, 0) = |a|. */
export function gcd(a: number, b: number): number {
  assertInt(a, 'gcd argument');
  assertInt(b, 'gcd argument');
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

/** Lowest terms with the same value. 0/d → 0/1. Never mutates its input. */
export function reduce(f: Fraction): Fraction {
  assertFraction(f);
  if (f.n === 0) return { n: 0, d: 1 };
  const g = gcd(f.n, f.d);
  return { n: f.n / g, d: f.d / g };
}

/** True when n/d is in lowest terms (0 only as 0/1). */
export function isReduced(f: Fraction): boolean {
  assertFraction(f);
  return gcd(f.n, f.d) === 1;
}

/** whole + n/d with 0 ≤ n < d. The denominator is kept (8/8 → 1 0/8, 11/8 → 1 3/8); reduce separately. */
export function toMixed(f: Fraction): MixedNumber {
  assertFraction(f);
  return { whole: Math.floor(f.n / f.d), n: f.n % f.d, d: f.d };
}

/** Sign of a − b (cross-multiplication). */
export function cmpFrac(a: Fraction, b: Fraction): -1 | 0 | 1 {
  assertFraction(a);
  assertFraction(b);
  const x = a.n * b.d - b.n * a.d; // exact: well values stay tiny (denominators ≤ 100, keypad-capped numerators)
  return x > 0 ? 1 : x < 0 ? -1 : 0;
}

/** whole + n/d as one (improper) fraction over d: 1 3/8 → 11/8. */
export function fromMixed(m: MixedNumber): Fraction {
  const f = { n: m.whole * m.d + m.n, d: m.d };
  assertFraction(f);
  return f;
}

/** Same value (2/4 equals 1/2). */
export function fracEquals(a: Fraction, b: Fraction): boolean {
  return cmpFrac(a, b) === 0;
}

/** LTR display: '3/8'. */
export function formatFraction(f: Fraction): string {
  return `${f.n}/${f.d}`;
}

/** LTR display: '1 3/8', '5/8', '1' (no fraction part), '0'. */
export function formatMixed(m: MixedNumber): string {
  if (m.n === 0) return String(m.whole);
  if (m.whole === 0) return `${m.n}/${m.d}`;
  return `${m.whole} ${m.n}/${m.d}`;
}

/** FNV-1a over a string: a private seed mixer so the fraction games don't depend on M1's hashSeed. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * The deterministic RNG of one exercise: a pure function of (itemId, step, seed, variant),
 * so a night creature reloads to the same exercise and two copies with different seeds differ.
 */
export function rngForRef(ref: MathExerciseRef): Rng {
  const mix = fnv1a(`${ref.itemId}|${ref.step}|${ref.variant ?? ''}`);
  return createRng((Math.imul((ref.seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ mix) >>> 0);
}
