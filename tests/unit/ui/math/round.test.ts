// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type {
  MathAnswer, MathCheck, MathLevelItemId, MathPart, MathStep, NudgeReason, PartValue, PartsSpec, RoundSpec,
} from '../../../../src/core/types';
import { MATH_ROUND } from '../../../../src/i18n/math/round';
import { levelDef } from '../../../../src/math/ladders';
import { checkRound, checkRoundPart, genRound } from '../../../../src/math/round';
import type { KeypadKey, MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { createRoundGame, roundMeta } from '../../../../src/ui/screens/math/round';

// ───────────────────────── fixtures ─────────────────────────

type Level = 'round.1' | 'round.2' | 'round.3' | 'round.4';
const LEVELS: Level[] = ['round.1', 'round.2', 'round.3', 'round.4'];
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

function gen(level: Level, step: MathStep, seed: number, variant?: 'recovery'): RoundSpec {
  const spec = genRound({ itemId: `m-${level}` as MathLevelItemId, step, seed, ...(variant ? { variant } : {}) }, levelDef(level)!);
  if (spec.game !== 'round') throw new Error('round levels must generate a round spec');
  return spec;
}

/** The first spec (by seed) of a level and step that satisfies `want`. */
function find(level: Level, step: MathStep, want: (s: RoundSpec) => boolean): RoundSpec {
  for (let seed = 1; seed < 600; seed += 1) {
    const s = gen(level, step, seed);
    if (want(s)) return s;
  }
  throw new Error('no spec found');
}

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
  checkPart: ReturnType<typeof vi.fn>;
}

function rig(opts: { check?: (s: RoundSpec, a: MathAnswer) => MathCheck; checkPart?: (s: RoundSpec, i: number, v: PartValue) => MathCheck } = {}): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const check = vi.fn(opts.check ?? ((s: RoundSpec, a: MathAnswer) => checkRound(s, a)));
  const checkPart = vi.fn(opts.checkPart ?? ((s: RoundSpec, i: number, v: PartValue) => checkRoundPart(s, i, v)));
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check, checkPart: (s: PartsSpec, i: number, v: PartValue) => checkPart(s as RoundSpec, i, v) },
  } as unknown as AppCtx;
  const env: MathGameEnv = { ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish };
  return { stage, env, sfx, entry, finish, keypad, nudge, check, checkPart };
}

const start = (r: Rig, s: RoundSpec): MathGameUi => createRoundGame(r.env, s);
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};
const all = (r: Rig, prefix: string): HTMLElement[] => [...r.stage.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`)];

/** One real tap: a keypad key goes to the host's routing (ui.onKey), anything else is clicked like a finger. */
function tap(r: Rig, ui: MathGameUi, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  if (t.testid.startsWith('mkey-')) ui.onKey(t.testid.slice('mkey-'.length) as KeypadKey);
  else must(r, t.testid).click();
}
const tapAll = (r: Rig, ui: MathGameUi, taps: MathTap[]): void => { for (const t of taps) tap(r, ui, t); };
const keys = (ui: MathGameUi, s: string): void => { for (const ch of s) ui.onKey(ch as KeypadKey); };
const mkey = (k: string): MathTap => ({ testid: `mkey-${k}` });

/** The grouped text of a number, written independently of the code under test. */
const grouped = (n: number): string => {
  const s = String(n);
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ',';
    out += s[i];
  }
  return out;
};

const isTile = (p: MathPart): boolean => p.kind === 'tile';
const tileText = (p: MathPart, j: number): string => {
  const t = (p as Extract<MathPart, { kind: 'tile' }>).options[j]!;
  return 'math' in t ? t.math : '';
};

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

// ───────────────────────── the host's texts ─────────────────────────

describe('roundMeta', () => {
  it('is the tower scene with a prompt that fits the shape of the exercise', () => {
    expect(roundMeta.scene).toBe('tower');
    expect(roundMeta.prompt(gen('round.1', 'plain', 1))).toBe(MATH_ROUND.prompt);
    expect(roundMeta.prompt(gen('round.3', 'plain', 1))).toBe(MATH_ROUND.promptTable);
    expect(roundMeta.prompt(gen('round.4', 'plain', 1))).toBe(MATH_ROUND.promptEstimate);
  });

  it('shows the right answer as digits and math signs only (never Latin)', () => {
    for (const level of LEVELS) for (const step of STEPS) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const s = gen(level, step, seed);
        const text = roundMeta.expected(s);
        expect(text, `${level}/${step}/${seed}`).toMatch(/^[\d×\s=]+$/);
        const numbers = s.parts.flatMap((p) => (p.kind === 'number' ? [String(p.answer)] : []));
        for (const n of numbers) expect(text).toContain(n);
      }
    }
  });

  it('names the rounded exercise for the estimate with its tile, and the stations of a guided rounding', () => {
    const e = gen('round.4', 'plain', 3);
    const tile = e.parts[0]!;
    const right = tileText(tile, (tile as Extract<MathPart, { kind: 'tile' }>).answer);
    expect(roundMeta.expected(e)).toBe(`${right} = ${(e.parts[1] as Extract<MathPart, { kind: 'number' }>).answer}`);
    const g = gen('round.1', 'guided', 3);
    const gp = g.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    expect(roundMeta.expected(g)).toBe(tileText(gp, gp.answer));
  });
});

// ───────────────────────── rendering per part kind ─────────────────────────

describe('render: station tiles (round.1 to round.3, guided)', () => {
  it('round.1: the number on a sign, a rail with a cart and two station buttons (the lower and the upper round number)', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = rig();
      const s = gen('round.1', 'guided', seed);
      start(r, s);
      expect(must(r, 'mx-round').getAttribute('dir')).toBe('ltr');
      const plate = must(r, 'round-n');
      expect(plate.dataset.value).toBe(String(s.n));
      expect(plate.textContent).toBe(grouped(s.n));
      const p = s.places[0]!;
      const lo = s.n - (s.n % p);
      for (const [j, v] of [lo, lo + p].entries()) {
        const st = must(r, `round-station-${j}`);
        expect(st.tagName, `${seed}/${j}`).toBe('BUTTON');
        expect(st.textContent).toBe(grouped(v));
        expect(st.dataset.value).toBe(String(v));
      }
      expect(must(r, 'round-rail')).not.toBeNull();
      expect((must(r, 'round-cart').textContent ?? '').trim()).toBe('');
      expect(q(r, 'round-opt-0')).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('is a tile game: the keypad stays hidden, no focusable input, every button out of the tab order, every button has a testid', () => {
    const r = rig();
    start(r, gen('round.2', 'guided', 2));
    expect(r.keypad).toHaveBeenCalledWith(false);
    expect(r.keypad).not.toHaveBeenCalledWith(true);
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const b of r.stage.querySelectorAll('button')) {
      expect(b.getAttribute('tabindex')).toBe('-1');
      expect(b.getAttribute('data-testid')).toBeTruthy();
    }
  });

  it('the cart sits between the stations in proportion to the number (the middle is the middle)', () => {
    const half = find('round.1', 'guided', (s) => s.n % 10 === 5);
    const r = rig();
    start(r, half);
    expect(Number(must(r, 'round-cart').dataset.pos)).toBeCloseTo(0.5, 5);
    const low = find('round.1', 'guided', (s) => s.n % 10 === 1);
    const r2 = rig();
    start(r2, low);
    expect(Number(must(r2, 'round-cart').dataset.pos)).toBeCloseTo(0.1, 5);
  });

  it('round.3 guided: four fields in the school order, the first part active, stations of its place', () => {
    const s = gen('round.3', 'guided', 4);
    const r = rig();
    start(r, s);
    const fields = all(r, 'round-field-');
    expect(fields).toHaveLength(4);
    expect(fields.map((f) => f.dataset.key)).toEqual(['tens', 'hundreds', 'thousands', 'ten-thousands']);
    expect(fields.map((f) => f.dataset.state)).toEqual(['active', 'idle', 'idle', 'idle']);
    expect(must(r, 'mx-round').dataset.active).toBe('0');
    const lo = s.n - (s.n % 10);
    expect(must(r, 'round-station-0').dataset.value).toBe(String(lo));
    expect(must(r, 'round-station-1').dataset.value).toBe(String(lo + 10));
    expect(must(r, 'round-ask').textContent).toBe(MATH_ROUND.ask.tens);
  });
});

describe('render: keypad numbers (plain and solo)', () => {
  it('round.1 plain: the keypad is on, the rail shows two closed stations ("?"), the field is active and empty', () => {
    const r = rig();
    const s = gen('round.1', 'plain', 5);
    start(r, s);
    expect(r.keypad).toHaveBeenCalledWith(true);
    expect(must(r, 'round-station-0').tagName).toBe('DIV');
    expect(must(r, 'round-station-0').textContent).toBe(MATH_ROUND.stationHidden);
    expect(must(r, 'round-station-1').textContent).toBe(MATH_ROUND.stationHidden);
    const f = must(r, 'round-field-0');
    expect(f.dataset.state).toBe('active');
    expect(f.dataset.value).toBe('');
    expect(must(r, 'round-ask').textContent).toBe(MATH_ROUND.ask.tens);
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  });

  it('solo keeps the cart in the middle of the rail (no hint of which station is nearer)', () => {
    const r = rig();
    start(r, gen('round.2', 'solo', 5));
    expect(Number(must(r, 'round-cart').dataset.pos)).toBeCloseTo(0.5, 5);
    const r2 = rig();
    start(r2, gen('round.2', 'plain', 5));
    expect(must(r2, 'round-cart').dataset.pos).toBeDefined();
  });

  it('round.2 asks for the place of its part (tens or hundreds)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = rig();
      const s = gen('round.2', 'plain', seed);
      start(r, s);
      seen.add(must(r, 'round-ask').textContent ?? '');
      document.body.innerHTML = '';
    }
    expect([...seen].sort()).toEqual([MATH_ROUND.ask.hundreds, MATH_ROUND.ask.tens].sort());
  });

  it('round.3 plain: the four fields are boxes of a 2 x 2 table with a title each', () => {
    const r = rig();
    start(r, gen('round.3', 'plain', 3));
    const fields = all(r, 'round-field-');
    expect(fields).toHaveLength(4);
    expect(fields.map((f) => f.querySelector('.rd-label')!.textContent)).toEqual(
      [MATH_ROUND.label.tens, MATH_ROUND.label.hundreds, MATH_ROUND.label.thousands, MATH_ROUND.label['ten-thousands']],
    );
    expect(r.stage.querySelector('.rd-fields')!.getAttribute('data-count')).toBe('4');
  });
});

describe('render: the estimate (round.4)', () => {
  it('guided and plain: the factors on the sign, three tiles of rounded exercises, then the estimate box', () => {
    for (const step of ['guided', 'plain'] as MathStep[]) {
      const r = rig();
      const s = gen('round.4', step, 6);
      start(r, s);
      const [a, b] = s.product!;
      expect(must(r, 'round-n').textContent).toBe(`${grouped(a)} × ${grouped(b)}`);
      expect(q(r, 'round-rail')).toBeNull();
      const tile = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
      expect(all(r, 'round-opt-')).toHaveLength(3);
      tile.options.forEach((_, j) => {
        const opt = must(r, `round-opt-${j}`);
        expect(opt.tagName).toBe('BUTTON');
        expect(opt.textContent).toBe(tileText(tile, j));
        expect(opt.getAttribute('dir')).toBe('ltr');
      });
      expect(r.keypad).not.toHaveBeenCalledWith(true);
      expect(must(r, 'round-ask').textContent).toBe(MATH_ROUND.ask.exercise);
      expect(must(r, 'round-field-1').dataset.state).toBe('idle');
    }
  });

  it('solo: only the estimate number, on the keypad, no tiles', () => {
    const r = rig();
    const s = gen('round.4', 'solo', 6);
    start(r, s);
    expect(s.parts).toHaveLength(1);
    expect(all(r, 'round-opt-')).toHaveLength(0);
    expect(r.keypad).toHaveBeenCalledWith(true);
    expect(must(r, 'round-field-0').dataset.key).toBe('estimate');
    expect(must(r, 'round-ask').textContent).toBe(MATH_ROUND.ask.estimate);
  });

  it('after the tile the keypad turns on and the estimate box is active', () => {
    const r = rig();
    const s = gen('round.4', 'plain', 7);
    const ui = start(r, s);
    const tile = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    must(r, `round-opt-${tile.answer}`).click();
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(must(r, 'round-field-1').dataset.state).toBe('active');
    expect(all(r, 'round-opt-')).toHaveLength(0);
    expect(must(r, 'round-ask').textContent).toBe(MATH_ROUND.ask.estimate);
    keys(ui, String((s.parts[1] as Extract<MathPart, { kind: 'number' }>).answer));
    expect(must(r, 'round-field-1').dataset.value).toBe(String((s.parts[1] as Extract<MathPart, { kind: 'number' }>).answer));
  });
});

// ───────────────────────── real taps solve every level ─────────────────────────

describe('real taps (the solution) finish every level and step with a right answer', () => {
  for (const level of LEVELS) {
    for (const step of STEPS) {
      it(`${level} ${step}: 40 seeds`, () => {
        for (let seed = 1; seed <= 40; seed += 1) {
          const r = rig();
          const s = gen(level, step, seed);
          const ui = start(r, s);
          tapAll(r, ui, ui.solution());
          expect(r.finish, `${seed}`).toHaveBeenCalledTimes(1);
          expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
          expect(r.check).toHaveBeenCalledTimes(1);
          expect(r.checkPart).toHaveBeenCalledTimes(s.parts.length);
          expect(r.entry.mock.calls.every((c) => c[0] === true)).toBe(true);
          expect(r.entry).toHaveBeenCalledTimes(s.parts.length);
          document.body.innerHTML = '';
        }
      });
    }
  }

  it('the verdict of each part comes from ctx.math.checkPart, with the tile index or the typed number', () => {
    const r = rig();
    const s = gen('round.4', 'plain', 9);
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    const tile = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    const num = s.parts[1] as Extract<MathPart, { kind: 'number' }>;
    expect(r.checkPart.mock.calls[0]).toEqual([s, 0, tile.answer]);
    expect(r.checkPart.mock.calls[1]).toEqual([s, 1, num.answer]);
    expect(r.check.mock.calls[0]![1]).toEqual({ game: 'round', parts: [tile.answer, num.answer] });
  });

  it('the recovery variant (golden apple) plays as guided station tiles', () => {
    const r = rig();
    const s = gen('round.3', 'plain', 3, 'recovery');
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
  });

  it('the host decides nothing here: a verdict of "wrong" from ctx.math ends the exercise as wrong even for the right digits', () => {
    const r = rig({ check: () => ({ verdict: 'wrong', expected: '50', misconception: 'other' }) });
    const s = gen('round.1', 'plain', 3);
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, revealed: false, expected: '50', misconception: 'other' });
  });
});

// ───────────────────────── typing on the keypad ─────────────────────────

describe('the keypad number', () => {
  const typeable = (): RoundSpec => gen('round.2', 'plain', 11);
  const answerOf = (s: RoundSpec): string => String((s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer);

  it('digits fill the active box with commas as the number grows; back removes the last digit', () => {
    const r = rig();
    const ui = start(r, find('round.3', 'plain', () => true));
    keys(ui, '48300');
    const f = must(r, 'round-field-0');
    expect(f.dataset.value).toBe('48300');
    expect(f.querySelector('.rd-value')!.textContent).toBe('48,300');
    ui.onKey('back');
    expect(f.dataset.value).toBe('4830');
    expect(f.querySelector('.rd-value')!.textContent).toBe('4,830');
    ui.onKey('back'); ui.onKey('back'); ui.onKey('back'); ui.onKey('back'); ui.onKey('back');
    expect(f.dataset.value).toBe('');
  });

  it('a leading zero is ignored and at most six digits are taken', () => {
    const r = rig();
    const ui = start(r, typeable());
    ui.onKey('0'); ui.onKey('0');
    expect(must(r, 'round-field-0').dataset.value).toBe('');
    keys(ui, '1234567');
    expect(must(r, 'round-field-0').dataset.value).toBe('123456');
    ui.onKey('0');
    expect(must(r, 'round-field-0').dataset.value).toBe('123456');
  });

  it('a zero inside the number is kept (50 and 4,050 are typed whole)', () => {
    const r = rig();
    const ui = start(r, typeable());
    keys(ui, '4050');
    expect(must(r, 'round-field-0').dataset.value).toBe('4050');
  });

  it('✔ on an empty box uses no try and checks nothing', () => {
    const r = rig();
    const ui = start(r, typeable());
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('a right number is accepted with ✔, a wrong one shows the truth and counts as a miss', () => {
    const r = rig();
    const s = typeable();
    const ui = start(r, s);
    keys(ui, answerOf(s));
    ui.onKey('ok');
    expect(must(r, 'round-field-0').dataset.state).toBe('right');
    expect(r.entry).toHaveBeenLastCalledWith(true);

    const r2 = rig();
    const ui2 = start(r2, s);
    keys(ui2, String(Number(answerOf(s)) + 10));
    ui2.onKey('ok');
    const f = must(r2, 'round-field-0');
    expect(f.dataset.state).toBe('wrong');
    expect(f.dataset.given).toBe(String(Number(answerOf(s)) + 10));
    expect(f.dataset.value).toBe(answerOf(s));
    expect(f.querySelector('.rd-value')!.textContent).toBe(grouped(Number(answerOf(s))));
    expect(r2.entry).toHaveBeenLastCalledWith(false);
  });

  it('keys after the end are ignored', () => {
    const r = rig();
    const s = typeable();
    const ui = start(r, s);
    keys(ui, answerOf(s));
    ui.onKey('ok');
    ui.onKey('5'); ui.onKey('ok');
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.checkPart).toHaveBeenCalledTimes(1);
  });

  it('a tapped field takes the keypad (round.3 plain): the child may answer in any order and nothing is left out', () => {
    const r = rig();
    const s = gen('round.3', 'plain', 5);
    const ui = start(r, s);
    const ans = (i: number): string => String((s.parts[i] as Extract<MathPart, { kind: 'number' }>).answer);
    must(r, 'round-field-2').click();
    expect(must(r, 'mx-round').dataset.active).toBe('2');
    keys(ui, ans(2)); ui.onKey('ok');
    expect(must(r, 'round-field-2').dataset.state).toBe('right');
    expect(must(r, 'mx-round').dataset.active).toBe('3');
    keys(ui, ans(3)); ui.onKey('ok');
    expect(must(r, 'mx-round').dataset.active).toBe('0');
    keys(ui, ans(0)); ui.onKey('ok');
    keys(ui, ans(1)); ui.onKey('ok');
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true, true, true] });
  });

  it('an answered field is not tappable and a tapped field drops what was half typed', () => {
    const r = rig();
    const s = gen('round.3', 'plain', 5);
    const ui = start(r, s);
    keys(ui, '12');
    must(r, 'round-field-1').click();
    expect(must(r, 'round-field-0').dataset.value).toBe('');
    expect(must(r, 'round-field-0').dataset.state).toBe('idle');
    keys(ui, String((s.parts[1] as Extract<MathPart, { kind: 'number' }>).answer));
    ui.onKey('ok');
    expect((must(r, 'round-field-1') as HTMLButtonElement).disabled).toBe(true);
    must(r, 'round-field-1').click();
    expect(must(r, 'mx-round').dataset.active).toBe('2'); // the answered box is dead; the game moved on to the next open one
  });

  it('the estimate (round.4) is in order: the estimate box cannot be tapped before the tile', () => {
    const r = rig();
    const s = gen('round.4', 'plain', 5);
    start(r, s);
    expect((must(r, 'round-field-1') as HTMLButtonElement).disabled).toBe(true);
    must(r, 'round-field-1').click();
    expect(must(r, 'mx-round').dataset.active).toBe('0');
  });
});

// ───────────────────────── wrong answers ─────────────────────────

describe('a miss', () => {
  it('a wrong station tile: the tile is marked, the right one shows, the game goes on and ends as wrong with the tag', () => {
    const r = rig();
    const s = gen('round.2', 'guided', 3);
    const ui = start(r, s);
    tap(r, ui, ui.wrongTap());
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const arg = r.finish.mock.calls[0]![0] as { correct: boolean; revealed: boolean; partResults: boolean[]; expected: string; misconception?: string };
    expect(arg.correct).toBe(false);
    expect(arg.revealed).toBe(false);
    expect(arg.partResults).toEqual([false]);
    const part = s.parts[0] as Extract<MathPart, { kind: 'tile' }>;
    expect(arg.expected).toBe(tileText(part, part.answer));
    expect(arg.misconception).toBe((checkRoundPart(s, 0, 1 - part.answer) as { misconception?: string }).misconception);
    expect(must(r, `round-station-${part.answer}`).classList.contains('is-answer')).toBe(true);
    expect(must(r, `round-station-${1 - part.answer}`).classList.contains('is-wrong')).toBe(true);
  });

  it('a table: one wrong field does not end the table; the rest are still answered, partResults says which', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const r = rig();
      const s = gen('round.3', 'plain', seed);
      const ui = start(r, s);
      tap(r, ui, ui.wrongTap());
      tap(r, ui, ui.wrongTap()); // the ✔ that commits the wrong number
      expect(r.finish, `${seed}`).not.toHaveBeenCalled();
      expect(must(r, 'round-field-0').dataset.state).toBe('wrong');
      expect(must(r, 'mx-round').dataset.active).toBe('1');
      tapAll(r, ui, ui.solution());
      expect(r.finish).toHaveBeenCalledTimes(1);
      const arg = r.finish.mock.calls[0]![0] as { correct: boolean; partResults: boolean[]; misconception?: string; expected: string };
      expect(arg.correct).toBe(false);
      expect(arg.partResults).toEqual([false, true, true, true]);
      expect(arg.misconception).toBeTruthy();
      expect(arg.expected).toMatch(/^[\d\s]+$/);
      document.body.innerHTML = '';
    }
  });

  it('a wrong estimate tile and then a right number: the exercise is wrong, the second part right', () => {
    const r = rig();
    const s = gen('round.4', 'guided', 4);
    const ui = start(r, s);
    tap(r, ui, ui.wrongTap());
    expect(must(r, 'round-field-0').dataset.state).toBe('wrong');
    tapAll(r, ui, ui.solution());
    expect(r.finish.mock.calls[0]![0]).toMatchObject({ correct: false, partResults: [false, true] });
  });

  it('the misconception of the first miss goes to the host (double rounding is named)', () => {
    // a thousands-place answer rounded from the hundreds value: the tag comes from the real checker through ctx.math
    const s = find('round.3', 'plain', (x) => checkRoundPart(x, 2, 0).verdict === 'wrong');
    const r = rig();
    const ui = start(r, s);
    must(r, 'round-field-2').click();
    keys(ui, '1'); ui.onKey('ok');
    tapAll(r, ui, ui.solution());
    const arg = r.finish.mock.calls[0]![0] as { misconception?: string };
    expect(arg.misconception).toBe((checkRoundPart(s, 2, 1) as { misconception?: string }).misconception);
  });

  it('wrongTap is always wrong for the next entry, and null once the game is over', () => {
    for (const level of LEVELS) for (const step of STEPS) {
      for (let seed = 1; seed <= 12; seed += 1) {
        const r = rig();
        const s = gen(level, step, seed);
        const ui = start(r, s);
        const t = ui.wrongTap();
        expect(t, `${level}/${step}/${seed}`).not.toBeNull();
        tap(r, ui, t);
        if (r.checkPart.mock.calls.length === 0) tap(r, ui, ui.wrongTap()); // the ✔ after the wrong digit
        expect(r.checkPart.mock.calls[0]![2]).not.toBe(
          (() => { const p = s.parts[0]!; return p.kind === 'number' || p.kind === 'tile' ? p.answer : null; })(),
        );
        tapAll(r, ui, ui.solution());
        expect(ui.wrongTap()).toBeNull();
        expect(ui.solution()).toEqual([]);
        document.body.innerHTML = '';
      }
    }
  });
});

// ───────────────────────── a nudge uses no try ─────────────────────────

describe('a nudge from ctx.math', () => {
  it('tells the host, empties the box and neither counts an entry nor ends the part', () => {
    const reason: NudgeReason = 'want-precise';
    const r = rig({ checkPart: () => ({ verdict: 'nudge', reason }) });
    const s = gen('round.1', 'plain', 5);
    const ui = start(r, s);
    keys(ui, '40');
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith(reason);
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(must(r, 'round-field-0').dataset.value).toBe('');
    expect(must(r, 'round-field-0').dataset.state).toBe('active');
  });

  it('a nudge on a station tile leaves the tiles live', () => {
    const r = rig({ checkPart: () => ({ verdict: 'nudge', reason: 'want-precise' }) });
    const s = gen('round.1', 'guided', 5);
    start(r, s);
    must(r, 'round-station-0').click();
    expect(r.nudge).toHaveBeenCalledTimes(1);
    expect((must(r, 'round-station-0') as HTMLButtonElement).disabled).toBe(false);
    expect(r.finish).not.toHaveBeenCalled();
  });
});

// ───────────────────────── the cart and its roll never block ─────────────────────────

describe('the cart roll does not block input', () => {
  it('after a part, the next field takes digits at once, with no timer run (round.3 plain)', () => {
    vi.useFakeTimers();
    const r = rig();
    const s = gen('round.3', 'plain', 8);
    const ui = start(r, s);
    const ans = (i: number): string => String((s.parts[i] as Extract<MathPart, { kind: 'number' }>).answer);
    keys(ui, ans(0)); ui.onKey('ok');
    // the ghost cart is rolling to its station right now ...
    expect(q(r, 'round-ghost')).not.toBeNull();
    // ... and the next part is already live
    keys(ui, ans(1));
    expect(must(r, 'round-field-1').dataset.value).toBe(ans(1));
    ui.onKey('ok');
    expect(must(r, 'round-field-1').dataset.state).toBe('right');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('after a station tap (guided table) the next stations are tappable at once', () => {
    vi.useFakeTimers();
    const r = rig();
    const s = gen('round.3', 'guided', 8);
    const ui = start(r, s);
    for (let i = 0; i < 4; i += 1) {
      const p = s.parts[i] as Extract<MathPart, { kind: 'tile' }>;
      expect(must(r, 'mx-round').dataset.active).toBe(String(i));
      must(r, `round-station-${p.answer}`).click();
    }
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(ui.solution()).toEqual([]);
  });

  it('the roll goes to the station of the right answer: up or down', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = rig();
      const s = gen('round.1', 'plain', seed);
      const ui = start(r, s);
      const a = (s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer;
      keys(ui, String(a)); ui.onKey('ok');
      const lo = s.n - (s.n % 10);
      expect(must(r, 'round-cart').dataset.at, `${seed}`).toBe(a === lo ? 'lo' : 'up');
      // the stations are open now
      expect(must(r, 'round-station-0').textContent).toBe(grouped(lo));
      expect(must(r, 'round-station-1').textContent).toBe(grouped(lo + 10));
      document.body.innerHTML = '';
    }
  });

  it('a wrong answer rolls the cart to the right station too (never a derailing)', () => {
    const r = rig();
    const s = gen('round.1', 'plain', 3);
    const ui = start(r, s);
    const a = (s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer;
    keys(ui, String(a + 1000)); ui.onKey('ok');
    const lo = s.n - (s.n % 10);
    expect(must(r, 'round-cart').dataset.at).toBe(a === lo ? 'lo' : 'up');
  });

  it('plays the whoosh on a roll and a high-five when everything was right', () => {
    const r = rig();
    const s = gen('round.1', 'guided', 3);
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.sfx).toHaveBeenCalledWith('cart-whoosh');
  });

  it('the roll is CSS: no gameplay timer gates the finish (the last part finishes synchronously)', () => {
    vi.useFakeTimers();
    const r = rig();
    const s = gen('round.2', 'guided', 3);
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('dispose cancels the cosmetic timers and removes the board (nothing touches a removed DOM later)', () => {
    vi.useFakeTimers();
    const r = rig();
    const s = gen('round.3', 'plain', 8);
    const ui = start(r, s);
    keys(ui, String((s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer)); ui.onKey('ok');
    ui.dispose();
    expect(r.stage.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(() => { vi.advanceTimersByTime(5000); ui.onKey('5'); ui.autoAnswer(true); }).not.toThrow();
    expect(r.finish).not.toHaveBeenCalled();
    ui.dispose();
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('autoAnswer, solution and wrongTap', () => {
  it('autoAnswer(true) reaches a right finish through the same handlers, for every level and step', () => {
    for (const level of LEVELS) for (const step of STEPS) {
      const r = rig();
      const s = gen(level, step, 7);
      const ui = start(r, s);
      ui.autoAnswer(true);
      expect(r.finish, `${level}/${step}`).toHaveBeenCalledTimes(1);
      expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: s.parts.map(() => true) });
      expect(r.checkPart).toHaveBeenCalledTimes(s.parts.length);
      document.body.innerHTML = '';
    }
  });

  it('autoAnswer(false) reaches a wrong finish', () => {
    for (const level of LEVELS) for (const step of STEPS) {
      const r = rig();
      const s = gen(level, step, 7);
      const ui = start(r, s);
      ui.autoAnswer(false);
      expect(r.finish, `${level}/${step}`).toHaveBeenCalledTimes(1);
      const arg = r.finish.mock.calls[0]![0] as { correct: boolean; partResults: boolean[] };
      expect(arg.correct).toBe(false);
      expect(arg.partResults).toHaveLength(s.parts.length);
      expect(arg.partResults.some((x) => !x)).toBe(true);
      document.body.innerHTML = '';
    }
  });

  it('autoAnswer from the middle of a half-typed number clears it and finishes once; a second call changes nothing', () => {
    const r = rig();
    const s = gen('round.3', 'plain', 7);
    const ui = start(r, s);
    keys(ui, '99');
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledWith({ correct: true, revealed: false, partResults: [true, true, true, true] });
    ui.autoAnswer(false);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('solution from the middle of the game only holds the taps that are still needed', () => {
    const r = rig();
    const s = gen('round.3', 'guided', 7);
    const ui = start(r, s);
    expect(ui.solution()).toHaveLength(4);
    const first = ui.solution()[0]!;
    tap(r, ui, first);
    expect(ui.solution()).toHaveLength(3);
  });

  it('the solution of a keypad part is back-keys for what is typed, the digits and ✔', () => {
    const r = rig();
    const s = gen('round.1', 'plain', 7);
    const ui = start(r, s);
    const a = String((s.parts[0] as Extract<MathPart, { kind: 'number' }>).answer);
    keys(ui, '7');
    expect(ui.solution()).toEqual([mkey('back'), ...[...a].map((c) => mkey(c)), mkey('ok')]);
  });
});

// ───────────────────────── Hebrew, RTL, a11y ─────────────────────────

describe('Hebrew and RTL', () => {
  it('numbers and the rail are LTR boxes inside the board, the ask line, the labels and the note are RTL, no Latin on screen', () => {
    for (const level of LEVELS) {
      const r = rig();
      const s = gen(level, 'guided', 3);
      const ui = start(r, s);
      expect(must(r, 'round-ask').getAttribute('dir')).toBe('rtl');
      expect(must(r, 'round-note').getAttribute('dir')).toBe('rtl');
      expect(must(r, 'round-n').getAttribute('dir')).toBe('ltr');
      for (const f of all(r, 'round-field-')) expect(f.querySelector('.rd-value')!.getAttribute('dir')).toBe('ltr');
      tapAll(r, ui, ui.solution());
      const text = r.stage.textContent ?? '';
      expect(text).not.toMatch(/[A-Za-z]/);
      for (const el of r.stage.querySelectorAll('[aria-label]')) expect(el.getAttribute('aria-label')).not.toMatch(/[A-Za-z]/);
      document.body.innerHTML = '';
    }
  });

  it('the note after a part teaches the school rule with the deciding digit (5 or more: up; exactly 5: half, up)', () => {
    const r = rig();
    const s = find('round.1', 'guided', (x) => x.n % 10 === 5);
    const ui = start(r, s);
    tap(r, ui, ui.solution()[0]!);
    expect(must(r, 'round-note').textContent).toBe(MATH_ROUND.note.half);

    const r2 = rig();
    const up = find('round.1', 'guided', (x) => x.n % 10 >= 6);
    const ui2 = start(r2, up);
    tap(r2, ui2, ui2.solution()[0]!);
    expect(must(r2, 'round-note').textContent).toBe(MATH_ROUND.note.up(up.n % 10));

    const r3 = rig();
    const down = find('round.1', 'guided', (x) => x.n % 10 <= 4 && x.n % 10 > 0);
    const ui3 = start(r3, down);
    tap(r3, ui3, ui3.solution()[0]!);
    expect(must(r3, 'round-note').textContent).toBe(MATH_ROUND.note.down(down.n % 10));
  });

  it('the deciding digit of a thousands field is the hundreds digit', () => {
    const s = find('round.3', 'guided', (x) => Math.floor(x.n / 100) % 10 === 3);
    const r = rig();
    const ui = start(r, s);
    for (let i = 0; i < 2; i += 1) tap(r, ui, ui.solution()[0]!);
    tap(r, ui, ui.solution()[0]!);
    expect(must(r, 'round-note').textContent).toBe(MATH_ROUND.note.down(3));
  });

  it('the strings are Hebrew only (digits and signs allowed) and robust to odd arguments', () => {
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'function') {
        for (const a of [[1, 4], [2, 5], [0, 0], ['דוגמה', 'עוד'], [100000, 99]] as unknown[][]) {
          const t = (v as (...x: unknown[]) => unknown)(...a);
          if (typeof t === 'string') out.push(t);
        }
      } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(MATH_ROUND);
    expect(out.length).toBeGreaterThan(25);
    expect(out.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(out.filter((s) => s.trim() === '' || /\s{2}|\s[.,!?:]|^\s|\s$/.test(s))).toEqual([]);
    expect(out.filter((s) => /\d\s+\d|\d\s+[×−+=<>-]\s+\d/.test(s))).toEqual([]);
    expect(out.filter((s) => /["']/.test(s))).toEqual([]);
  });

  it('has a title for every part key the generators produce', () => {
    for (const level of LEVELS) for (const step of STEPS) {
      const s = gen(level, step, 3);
      for (const p of s.parts) {
        expect(MATH_ROUND.label, `${p.key}`).toHaveProperty([p.key]);
        expect(MATH_ROUND.ask, `${p.key}`).toHaveProperty([p.key]);
      }
    }
  });
});

// ───────────────────────── 360 × 640 ─────────────────────────

describe('fits 360 × 640', () => {
  const css = readFileSync('src/ui/screens/math/round.css', 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');

  /** The declaration block of the rule whose selector list is exactly `selector`. */
  const rule = (selector: string, from = body): string => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(from);
    if (!m) throw new Error(`no rule ${selector}`);
    return m[1]!;
  };
  const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(body)![1]!;
  const px = (block: string, prop: string): number => Number(new RegExp(`${prop}:\\s*(\\d+)px`).exec(block)![1]);

  it('uses logical properties only (no physical left/right/top/bottom, margin-left, width, height)', () => {
    expect(body).not.toMatch(/(^|[;{\s])(left|right|top|bottom)\s*:/);
    expect(body).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)/);
    expect(body).not.toMatch(/(^|[;{\s])(width|height|min-width|min-height|max-width|max-height)\s*:/);
    expect(body).not.toMatch(/translateX|translate\(/); // the roll is inset-inline-start, so it mirrors nothing in an LTR stage
  });

  it('numerals are 40 px or more in the clear font, and every tap target is 48 px or more (in every size block)', () => {
    expect(rule('.rd-digits')).toMatch(/font-size:\s*(4\d|[5-9]\d)px/);
    expect(rule('.rd-digits')).toMatch(/font-family:\s*var\(--font-clear\)/);
    const vars: Record<string, string> = { '.rd-station': '--rd-station-h', '.rd-opt': '--rd-opt-h', '.rd-field': '--rd-cell-h' };
    const blocks = [rule('.mx-round'), small, /@media \(max-height: 600px\) \{([\s\S]*?)\n\}/.exec(body)![1]!];
    for (const [sel, v] of Object.entries(vars)) {
      const min = /min-block-size:\s*(?:(\d+)px|var\((--[a-z-]+)\))/.exec(rule(sel))!;
      if (min[1]) expect(Number(min[1]), sel).toBeGreaterThanOrEqual(48);
      else expect(min[2], sel).toBe(v);
      for (const b of blocks) {
        const m = new RegExp(`${v}:\\s*(\\d+)px`).exec(b);
        if (m) expect(Number(m[1]), `${sel} ${v}`).toBeGreaterThanOrEqual(48);
      }
      expect(Number(/min-inline-size:\s*(\d+)px/.exec(rule(sel))![1]), sel).toBeGreaterThanOrEqual(48);
    }
  });

  it('two stations side by side hold a 6-character number (10,000) at 40 px', () => {
    const stage = 360 - 12; // the host stage's side padding
    const pad = 6; const gap = 8;
    const station = (Math.min(stage, 440) - 2 * pad - gap) / 2;
    const text = 5 * 0.6 * 40 + 0.3 * 40; // five digits and a comma
    expect(text).toBeLessThanOrEqual(station - 2 * 3 /* border */ - 2 * 6 /* padding */);
  });

  it('the 2 x 2 table holds a 6-digit answer (100,000) in each box', () => {
    const stage = 360 - 12;
    const pad = 6; const gap = 6;
    const cell = (Math.min(stage, 440) - 2 * pad - gap) / 2;
    const text = 6 * 0.58 * 40 + 0.28 * 40;
    expect(text).toBeLessThanOrEqual(cell - 2 * 3 - 2 * 4);
  });

  it('three round.4 tiles stacked, each holding "900 × 90" at 40 px', () => {
    const stage = 360 - 12;
    const tile = Math.min(stage, 440) - 2 * 6;
    expect(8 * 0.6 * 40).toBeLessThanOrEqual(tile - 2 * 3 - 2 * 6);
  });

  it('the height budget of the small-phone block is below what the host leaves of a 640 px screen', () => {
    // host: prompt ~50, top bar ~48, scene clamp(48, 13dvh, 112) = 83, padding ~60 → about 400 px for the stage
    const budget = 640 - 50 - 48 - 83 - 60;
    const v = (name: string): number => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(small)![1]);
    const gap = v('--rd-gap');
    const ask = v('--rd-ask-h');
    const note = v('--rd-note-h');
    const plate = v('--rd-plate-h');
    // guided table: ask, sign, stations, track, a 2 x 2 table, note
    const table = ask + plate + v('--rd-station-h') + v('--rd-track-h') + 2 * v('--rd-cell-h') + gap + note + 5 * gap;
    expect(table).toBeLessThanOrEqual(budget);
    // round.4: ask, sign, three tiles, the estimate box, note
    const estimate = ask + plate + 3 * v('--rd-opt-h') + 2 * gap + v('--rd-cell-h') + note + 5 * gap;
    expect(estimate).toBeLessThanOrEqual(budget);
  });

  it('declares a smaller layout for a 600 px high screen', () => {
    expect(body).toMatch(/@media \(max-height: 600px\)/);
  });

  it('every moving part has a reduced-motion rule (the final state is the natural one)', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.rd-cart/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.rd-ghost/);
  });

  it('the ghost cart never takes a tap', () => {
    expect(rule('.rd-ghost')).toMatch(/pointer-events:\s*none/);
  });
});
