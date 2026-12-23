import { describe, expect, it, vi } from 'vitest';
import { KEYPAD_KEYS, keypadTestid, startMathGame } from '../../../../src/ui/screens/math/game-api';
import type { MathGameEnv, MathGameRegistry, MathGameUi } from '../../../../src/ui/screens/math/game-api';
import type { MathExerciseSpec } from '../../../../src/core/types';

const ui = (): MathGameUi => ({ onKey: vi.fn(), autoAnswer: vi.fn(), solution: () => [], wrongTap: () => null, dispose: vi.fn() });

function registry(): { reg: MathGameRegistry; calls: string[] } {
  const calls: string[] = [];
  const mk = (name: string) => vi.fn((_env: MathGameEnv, spec: MathExerciseSpec) => { calls.push(`${name}:${spec.game}`); return ui(); });
  return {
    calls,
    reg: { column: mk('column'), fact: mk('cart'), tower: mk('tower'), compare: mk('compare'), well: mk('well') } as unknown as MathGameRegistry,
  };
}

const env = {} as MathGameEnv;
const base = { itemId: 'm-add.1', step: 'guided', seed: 1 } as const;
const SPECS: MathExerciseSpec[] = [
  { ...base, game: 'column', timerKey: 'vertical-add', op: '+', operands: [1, 2], answer: 3, cols: [], leadingOptional: 0, digitsWritten: 1, regroupings: 0 },
  { ...base, itemId: 'f-2x3', step: 'fact-choose', game: 'fact', timerKey: 'fact', a: 2, b: 3, form: 'choose', product: 6, answer: 6, options: [6, 8, 4] },
  { ...base, game: 'tower', timerKey: 'vertical-mul', a: 12, b: 3, answer: 36, floors: [], roof: null, digitsWritten: 2, regroupings: 0 },
  { ...base, game: 'compare', timerKey: 'frac-compare', left: { n: 1, d: 2 }, right: { n: 2, d: 4 }, answer: 'equal', view: 'picture' },
  { ...base, game: 'well', timerKey: 'frac-add', a: { n: 1, d: 4 }, b: { n: 2, d: 4 }, sum: { n: 3, d: 4 }, form: 'fraction', reduce: false, expected: { whole: 0, n: 3, d: 4 }, fields: ['n', 'd'] },
];

describe('keypad keys', () => {
  it('are 0–9, back, ok with stable testids', () => {
    expect(KEYPAD_KEYS).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', 'ok']);
    expect(KEYPAD_KEYS.map(keypadTestid)).toEqual([
      'mkey-0', 'mkey-1', 'mkey-2', 'mkey-3', 'mkey-4', 'mkey-5', 'mkey-6', 'mkey-7', 'mkey-8', 'mkey-9', 'mkey-back', 'mkey-ok',
    ]);
  });

  it('testids contain no letters a child could see as Latin text (they are attributes only)', () => {
    // testids are data attributes, never rendered; this guards the agreed shape only
    for (const k of KEYPAD_KEYS) expect(keypadTestid(k)).toMatch(/^mkey-(\d|back|ok)$/);
  });
});

describe('startMathGame', () => {
  it('starts the factory of the spec\'s game with the same env and spec', () => {
    const { reg, calls } = registry();
    for (const spec of SPECS) {
      const out = startMathGame(reg, env, spec);
      expect(typeof out.onKey).toBe('function');
    }
    expect(calls).toEqual(['column:column', 'cart:fact', 'tower:tower', 'compare:compare', 'well:well']);
    expect(reg.column).toHaveBeenCalledWith(env, SPECS[0]);
    expect(reg.fact).toHaveBeenCalledWith(env, SPECS[1]);
  });

  it('the registry of the five games is wired (games.ts) to every game kind', async () => {
    const { MATH_GAMES } = await import('../../../../src/ui/screens/math/games');
    expect(Object.keys(MATH_GAMES).sort()).toEqual(['column', 'compare', 'fact', 'ops', 'order', 'poly', 'rect', 'round', 'table', 'tower', 'well', 'word']);
    for (const f of Object.values(MATH_GAMES)) expect(typeof f).toBe('function');
  });
});
