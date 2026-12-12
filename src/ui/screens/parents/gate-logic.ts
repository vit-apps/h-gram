/** Pure logic of the parents' gate (adult check). No DOM. */
import type { Rng } from '../../../core/types';

export interface GateQuestion {
  /** Two numbers in 6..9. */
  a: number;
  b: number;
  /** A two-digit number in 10..99. */
  c: number;
  answer: number;
}

export const GATE_MAX_DIGITS = 3;

/** a + b + c, with a, b in 6..9 and c a two-digit number. */
export function createGateQuestion(rng: Pick<Rng, 'int'>): GateQuestion {
  const a = rng.int(6, 9);
  const b = rng.int(6, 9);
  const c = rng.int(10, 99);
  return { a, b, c, answer: a + b + c };
}

/** True when the typed digits equal the answer. Anything that isn't 1-3 plain digits is wrong. */
export function checkGateAnswer(q: GateQuestion, typed: string): boolean {
  if (!/^[0-9]{1,3}$/.test(typed)) return false;
  return Number(typed) === q.answer;
}

/** Appends a digit to the typed string, capped at GATE_MAX_DIGITS. */
export function pushDigit(typed: string, digit: string): string {
  if (!/^[0-9]$/.test(digit)) return typed;
  return typed.length >= GATE_MAX_DIGITS ? typed : typed + digit;
}
