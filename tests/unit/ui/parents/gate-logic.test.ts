import { describe, expect, it } from 'vitest';
import { checkGateAnswer, createGateQuestion, GATE_MAX_DIGITS, pushDigit } from '../../../../src/ui/screens/parents/gate-logic';

function seqRng(values: number[]) {
  let i = 0;
  return { int: (min: number, max: number) => Math.min(max, Math.max(min, values[i++ % values.length]!)) };
}
function lcg(seed: number) {
  let s = seed >>> 0;
  return { int: (min: number, max: number) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return min + (s % (max - min + 1)); } };
}

describe('createGateQuestion', () => {
  it('uses two numbers 6..9 and a two-digit number, answer is their sum', () => {
    const rng = lcg(7);
    for (let i = 0; i < 500; i++) {
      const q = createGateQuestion(rng);
      expect(q.a).toBeGreaterThanOrEqual(6); expect(q.a).toBeLessThanOrEqual(9);
      expect(q.b).toBeGreaterThanOrEqual(6); expect(q.b).toBeLessThanOrEqual(9);
      expect(q.c).toBeGreaterThanOrEqual(10); expect(q.c).toBeLessThanOrEqual(99);
      expect(q.answer).toBe(q.a + q.b + q.c);
      expect(String(q.answer).length).toBeLessThanOrEqual(GATE_MAX_DIGITS);
    }
  });
  it('is deterministic for a given rng', () => {
    expect(createGateQuestion(seqRng([7, 8, 45]))).toEqual({ a: 7, b: 8, c: 45, answer: 60 });
  });
});

describe('checkGateAnswer', () => {
  const q = { a: 7, b: 8, c: 45, answer: 60 };
  it('accepts the right digits', () => expect(checkGateAnswer(q, '60')).toBe(true));
  it('rejects wrong numbers', () => expect(checkGateAnswer(q, '61')).toBe(false));
  it('rejects empty and junk', () => {
    for (const t of ['', ' ', '6o', '-60', '60.0', '+60', ' 60', '0060', '１２']) expect(checkGateAnswer(q, t)).toBe(false);
  });
});

describe('pushDigit', () => {
  it('appends digits up to the cap', () => {
    let t = '';
    for (const d of '12345') t = pushDigit(t, d);
    expect(t).toBe('123');
  });
  it('ignores non-digits', () => expect(pushDigit('1', 'x')).toBe('1'));
});
