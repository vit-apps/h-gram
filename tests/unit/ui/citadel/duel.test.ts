// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DUEL } from '../../../../src/core/citadel/duel';
import type { CitadelTier, CitadelWordOutcome, ContentItem } from '../../../../src/core/types';
import { CITADEL_DUEL as T } from '../../../../src/i18n/citadel/duel';
import { createHebrewKeyboard } from '../../../../src/ui/components/keyboard';
import { createDuelStation } from '../../../../src/ui/screens/citadel/duel';
import type { StationEnv, StationUi } from '../../../../src/ui/screens/citadel/station-api';
import { makeHarness } from '../math-harness';
import type { Harness } from '../math-harness';

interface Finish { completed: boolean; correctWords: number }
interface Rig {
  h: Harness;
  ui: StationUi;
  stage: HTMLElement;
  records: { id: string; outcome: CitadelWordOutcome }[];
  finishes: Finish[];
  keyboard: boolean[];
  lanterns: () => number;
  lost: () => number;
}

let rigs: Rig[] = [];

/** One duel run on a stage with the real in-game keyboard (the host's job) routed into onText. */
function mount(tier: CitadelTier, seed = 3): Rig {
  const h = makeHarness({ seed });
  const stage = document.createElement('div');
  const kbHost = document.createElement('div');
  document.body.append(stage, kbHost);
  const records: Rig['records'] = [];
  const finishes: Finish[] = [];
  const keyboard: boolean[] = [];
  let left = 3;
  let value = '';
  let ui: StationUi | null = null;
  const env: StationEnv = {
    ctx: h.ctx, stage, station: 'duel', tier, seed,
    keyboard(on) {
      keyboard.push(on);
      kbHost.replaceChildren();
      value = '';
      if (!on) return;
      kbHost.append(createHebrewKeyboard({
        onKey: (ch) => { value += ch; ui?.onText?.(value); },
        onBackspace: () => { value = [...value].slice(0, -1).join(''); ui?.onText?.(value); },
        onSubmit: () => undefined,
      }));
    },
    lanterns: () => left,
    loseLantern: () => { left -= 1; return left; },
    record(item: ContentItem, outcome: CitadelWordOutcome) { records.push({ id: item.id, outcome }); },
    fuse: () => undefined,
    finish: (r) => { finishes.push({ completed: r.completed, correctWords: r.correctWords }); },
  };
  ui = createDuelStation(env);
  const rig: Rig = { h, ui, stage, records, finishes, keyboard, lanterns: () => left, lost: () => 3 - left };
  rigs.push(rig);
  return rig;
}

const q = (root: ParentNode, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
/** A real tap: the element's own click handler, found by data-testid (like page.tap in e2e). */
function tap(rig: Rig, id: string): void {
  const el = q(rig.stage, id) ?? q(document.body, id);
  if (!el) throw new Error(`no element ${id}`);
  el.click();
}
const tapAll = (rig: Rig, ids: { testid: string }[]): void => { for (const t of ids) tap(rig, t.testid); };
const solve = (rig: Rig): void => tapAll(rig, rig.ui.solution());
const blunder = (rig: Rig): void => {
  const w = rig.ui.wrongTap();
  if (!w) throw new Error('no wrong tap');
  tap(rig, w.testid);
};
const text = (rig: Rig, id: string): string => q(rig.stage, id)?.textContent ?? '';
const advance = (ms = 3000): void => { vi.advanceTimersByTime(ms); };
const pips = (rig: Rig): string[] => Array.from({ length: 5 }, (_, i) => q(rig.stage, `duel-pip-${i}`)?.dataset.state ?? '?');
const ringState = (rig: Rig): { hits: string; knight: string } => {
  const r = q(rig.stage, 'duel-ring') as HTMLElement;
  return { hits: r.dataset.hits ?? '', knight: r.dataset.knight ?? '' };
};

beforeEach(() => { document.body.replaceChildren(); vi.useFakeTimers(); rigs = []; });
afterEach(() => { for (const r of rigs) r.ui.dispose(); vi.useRealTimers(); });

const TIERS: CitadelTier[] = ['stone', 'iron', 'diamond'];

// ───────────────────────── stone ─────────────────────────

describe('duel, stone: the sentence is read aloud, tap 1 of 2 swords', () => {
  it('shows the ring, 5 pips, the sentence with one gap and two swords; no keyboard', () => {
    const rig = mount('stone');
    expect(q(rig.stage, 'duel-ring')).not.toBeNull();
    expect(pips(rig)).toEqual(['now', 'pending', 'pending', 'pending', 'pending']);
    expect(text(rig, 'duel-round')).toBe(T.roundOf(1, 5));
    expect(rig.stage.querySelectorAll('[data-testid^="duel-gap-"]')).toHaveLength(1);
    expect(rig.stage.querySelectorAll('[data-testid^="duel-sword-"]')).toHaveLength(2);
    expect(text(rig, 'duel-prompt')).toBe(T.prompt);
    expect(rig.keyboard).toEqual([]);
  });

  it('reads the sentence aloud at the start of the round, and again on the hear button', () => {
    const say = vi.fn(async () => undefined);
    const rig = mount('stone');
    rig.h.ctx.tts.sayItem = say;
    tap(rig, 'duel-hear');
    expect(say).toHaveBeenCalledTimes(1);
    expect((say.mock.calls[0] as unknown as [ContentItem])[0].kind).toBe('sentence');
  });

  it('speaks on the first round (before any tap)', () => {
    const h = makeHarness({ seed: 3 });
    const say = vi.fn(async () => undefined);
    h.ctx.tts.sayItem = say;
    const stage = document.createElement('div');
    document.body.append(stage);
    const ui = createDuelStation({
      ctx: h.ctx, stage, station: 'duel', tier: 'stone', seed: 3, keyboard: () => undefined, lanterns: () => 3,
      loseLantern: () => 2, record: () => undefined, fuse: () => undefined, finish: () => undefined,
    });
    expect(say).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('a right sword is a hit: the gap fills, the knight is knocked back, a chosen word is recorded, no lantern lost', () => {
    const rig = mount('stone');
    solve(rig);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('right');
    expect(ringState(rig)).toEqual({ hits: '1', knight: 'in' });
    expect(pips(rig)[0]).toBe('hit');
    expect(text(rig, 'duel-score')).toBe(T.score(1, 0));
    expect(rig.records).toHaveLength(1);
    expect(rig.records[0]?.outcome).toBe('chosen');
    expect(rig.lost()).toBe(0);
    expect(rig.h.sfx).toContain('correct');
    expect(T.hitLines as readonly string[]).toContain(text(rig, 'duel-banner'));
    expect(rig.ui.solution()).toEqual([]);
  });

  it('a hit moves on by itself to round 2', () => {
    const rig = mount('stone');
    solve(rig);
    expect(text(rig, 'duel-round')).toBe(T.roundOf(1, 5));
    advance(1100);
    expect(text(rig, 'duel-round')).toBe(T.roundOf(2, 5));
    expect(pips(rig).slice(0, 2)).toEqual(['hit', 'now']);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('open');
  });

  it('a wrong sword costs a lantern (never a heart), shows the right spelling and records a miss', () => {
    const rig = mount('stone');
    const hearts = rig.h.state().hearts;
    const right = (rig.ui.solution()[0] as { testid: string }).testid;
    blunder(rig);
    const gap = q(rig.stage, 'duel-gap-0') as HTMLElement;
    expect(gap.dataset.state).toBe('wrong');
    expect(gap.dataset.word).not.toBe('');
    expect(text(rig, 'duel-banner')).toBe(T.missLine(gap.dataset.word as string));
    expect(rig.lost()).toBe(1);
    expect(rig.records).toEqual([{ id: expect.any(String), outcome: 'wrong' }]);
    expect(rig.h.state().hearts).toBe(hearts);
    expect(pips(rig)[0]).toBe('miss');
    expect(text(rig, 'duel-score')).toBe(T.score(0, 1));
    expect(ringState(rig).hits).toBe('0');
    expect(right).toMatch(/^duel-sword-[01]$/);
  });

  it('after a miss the skip button moves on at once; otherwise it moves on after a pause', () => {
    const rig = mount('stone');
    expect((q(rig.stage, 'duel-next') as HTMLButtonElement).hidden).toBe(true);
    blunder(rig);
    expect((q(rig.stage, 'duel-next') as HTMLButtonElement).hidden).toBe(false);
    tap(rig, 'duel-next');
    expect(text(rig, 'duel-round')).toBe(T.roundOf(2, 5));
    blunder(rig);
    advance(2700);
    expect(text(rig, 'duel-round')).toBe(T.roundOf(3, 5));
  });

  it('taps while a result is showing are ignored', () => {
    const rig = mount('stone');
    solve(rig);
    q(rig.stage, 'duel-sword-0')?.click();
    q(rig.stage, 'duel-sword-1')?.click();
    expect(rig.records).toHaveLength(1);
    expect(rig.lost()).toBe(0);
  });
});

// ───────────────────────── iron ─────────────────────────

describe('duel, iron: read it yourself, and a 2nd gap when the pair is in the sentence', () => {
  it('is not read aloud and has no hear button', () => {
    const h = makeHarness({ seed: 4 });
    const say = vi.fn(async () => undefined);
    h.ctx.tts.sayItem = say;
    const stage = document.createElement('div');
    document.body.append(stage);
    const ui = createDuelStation({
      ctx: h.ctx, stage, station: 'duel', tier: 'iron', seed: 4, keyboard: () => undefined, lanterns: () => 3,
      loseLantern: () => 2, record: () => undefined, fuse: () => undefined, finish: () => undefined,
    });
    expect(say).not.toHaveBeenCalled();
    expect(q(stage, 'duel-hear')).toBeNull();
    expect(q(stage, 'duel-prompt')?.textContent).toBe(T.promptRead);
    ui.dispose();
  });

  /** A seed whose iron duel has a 2-gap round, and the number of the round. */
  function twoGap(): { seed: number; round: number } {
    for (let seed = 1; seed <= 400; seed++) {
      const rig = mount('iron', seed);
      for (let r = 0; r < 5; r++) {
        if (q(rig.stage, 'duel-gap-1')) { rig.ui.dispose(); return { seed, round: r }; }
        solve(rig);
        advance(1100);
      }
      rig.ui.dispose();
    }
    throw new Error('no 2-gap iron round in 400 seeds');
  }

  it('a 2-gap round: the 2nd gap opens after the 1st is right; both right is one hit', () => {
    const { seed, round } = twoGap();
    const rig = mount('iron', seed);
    for (let r = 0; r < round; r++) { solve(rig); advance(1100); }
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('open');
    expect(q(rig.stage, 'duel-gap-1')?.dataset.state).toBe('wait');
    expect(rig.ui.solution()).toHaveLength(2);
    tap(rig, rig.ui.solution()[0]!.testid);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('right');
    expect(q(rig.stage, 'duel-gap-1')?.dataset.state).toBe('open');
    expect(text(rig, 'duel-prompt')).toBe(T.promptSecond);
    expect(rig.ui.solution()).toHaveLength(1);
    expect(ringState(rig).hits).toBe(String(round));
    tap(rig, rig.ui.solution()[0]!.testid);
    expect(ringState(rig).hits).toBe(String(round + 1));
    expect(rig.records.filter((r) => r.outcome === 'chosen')).toHaveLength(round + 1);
    expect(rig.lost()).toBe(0);
  });

  it('a 2-gap round: a wrong 2nd gap loses the round (one lantern) and shows the answer', () => {
    const { seed, round } = twoGap();
    const rig = mount('iron', seed);
    for (let r = 0; r < round; r++) { solve(rig); advance(1100); }
    tap(rig, rig.ui.solution()[0]!.testid);
    blunder(rig);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('right');
    expect(q(rig.stage, 'duel-gap-1')?.dataset.state).toBe('wrong');
    expect(rig.lost()).toBe(1);
    expect(pips(rig)[round]).toBe('miss');
  });

  it('a wrong first gap marks both gaps wrong and costs exactly one lantern', () => {
    const { seed, round } = twoGap();
    const rig = mount('iron', seed);
    for (let r = 0; r < round; r++) { solve(rig); advance(1100); }
    blunder(rig);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('wrong');
    expect(q(rig.stage, 'duel-gap-1')?.dataset.state).toBe('wrong');
    expect(rig.lost()).toBe(1);
  });
});

// ───────────────────────── diamond ─────────────────────────

describe('duel, diamond: type the gap word on the in-game keyboard', () => {
  it('turns the keyboard on, shows no swords, and never has a focusable input', () => {
    const rig = mount('diamond');
    expect(rig.keyboard).toEqual([true]);
    expect(q(document.body, 'keyboard')).not.toBeNull();
    expect(rig.stage.querySelectorAll('[data-testid^="duel-sword-"]')).toHaveLength(0);
    expect(document.body.querySelectorAll('input, textarea, select, [contenteditable]')).toHaveLength(0);
    expect(text(rig, 'duel-prompt')).toBe(T.promptTyped);
  });

  it('typing the word with real key taps is a hit and records a produced word', () => {
    const rig = mount('diamond');
    const taps = rig.ui.solution();
    expect(taps.length).toBeGreaterThan(0);
    expect(taps.every((t) => t.testid.startsWith('key-'))).toBe(true);
    // each tap lands in the gap before the word is complete
    tap(rig, taps[0]!.testid);
    expect(text(rig, 'duel-gap-0').trim().length).toBeGreaterThan(0);
    expect(ringState(rig).hits).toBe('0');
    tapAll(rig, taps.slice(1));
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('right');
    expect(ringState(rig).hits).toBe('1');
    expect(rig.records[0]?.outcome).toBe('produced');
    expect(rig.lost()).toBe(0);
  });

  it('backspace lets the child fix a letter before the word is complete', () => {
    const rig = mount('diamond');
    const taps = rig.ui.solution();
    if (taps.length < 2) return;
    tap(rig, taps[0]!.testid);
    tap(rig, 'key-backspace');
    expect(text(rig, 'duel-gap-0').trim()).toBe('');
    tapAll(rig, taps);
    expect(ringState(rig).hits).toBe('1');
  });

  it('typing the other pair word costs a lantern and shows the right spelling', () => {
    const rig = mount('diamond');
    rig.ui.autoAnswer(false);
    expect(q(rig.stage, 'duel-gap-0')?.dataset.state).toBe('wrong');
    expect(rig.lost()).toBe(1);
    expect(rig.records[0]?.outcome).toBe('wrong');
    expect(ringState(rig).hits).toBe('0');
  });

  it('typing the other pair word with real key taps is judged as soon as it is complete', () => {
    const rig = mount('diamond');
    const g0 = q(rig.stage, 'duel-gap-0') as HTMLElement;
    expect(g0.dataset.state).toBe('open');
    const wrongLetters = [...'אאאאאאאאא'].slice(0, rig.ui.solution().length);
    for (const ch of wrongLetters) tap(rig, `key-${ch}`);
    expect(rig.lost()).toBe(1);
  });

  it('has no wrong single tap (a key tap alone is never a verdict)', () => {
    expect(mount('diamond').ui.wrongTap()).toBeNull();
  });

  it('turns the keyboard off on dispose', () => {
    const rig = mount('diamond');
    rig.ui.dispose();
    expect(rig.keyboard[0]).toBe(true);
    expect(rig.keyboard.at(-1)).toBe(false);
    expect(q(document.body, 'keyboard')).toBeNull();
    expect(rig.stage.children).toHaveLength(0);
  });
});

// ───────────────────────── the whole duel ─────────────────────────

describe('the 5-0 path', () => {
  for (const tier of TIERS) {
    it(`${tier}: five right words win flawlessly: knight out on the 3rd hit, back for round 4, slow-motion finish`, () => {
      const rig = mount(tier);
      const outs: string[] = [];
      for (let r = 0; r < 5; r++) {
        expect(text(rig, 'duel-round')).toBe(T.roundOf(r + 1, 5));
        if (r === 3) expect(text(rig, 'duel-banner')).toBe(T.knightBack);
        solve(rig);
        outs.push(ringState(rig).knight);
        if (r < 4) advance(1100); else advance(2900);
      }
      expect(outs.slice(0, 3)).toEqual(['in', 'in', 'out']);
      expect(text(rig, 'duel-banner')).toBe(T.flawless);
      expect(pips(rig)).toEqual(['hit', 'hit', 'hit', 'hit', 'hit']);
      expect(outs[4]).toBe('out');
      expect(q(rig.stage, 'duel-ring')?.classList.contains('cd-slowmo')).toBe(true);
      expect(rig.lost()).toBe(0);
      expect(rig.finishes).toEqual([]);
      advance(1600);
      expect(rig.finishes).toEqual([{ completed: true, correctWords: 5 }]);
      expect(rig.records).toHaveLength(5);
      expect(rig.records.every((x) => x.outcome === (tier === 'diamond' ? 'produced' : 'chosen'))).toBe(true);
      expect(rig.h.sfx).toContain('victory');
      expect(rig.h.sfx).toContain('mob-defeat');
    });
  }

  it('the knight is knocked back one block per hit (--kpos) before the knockout', () => {
    const rig = mount('stone');
    const ring = q(rig.stage, 'duel-ring') as HTMLElement;
    expect(ring.style.getPropertyValue('--kpos')).toBe('0');
    solve(rig);
    expect(ring.style.getPropertyValue('--kpos')).toBe('1');
    advance(1100);
    solve(rig);
    expect(ring.style.getPropertyValue('--kpos')).toBe('2');
    expect(DUEL.knockout).toBe(3);
    advance(1100);
    solve(rig);
    expect(ringState(rig).knight).toBe('out');
    expect(text(rig, 'duel-banner')).toBe(T.knockout);
  });
});

describe('a mixed duel', () => {
  it('3 hits and 2 misses: finished, 3 correct words, 2 lanterns lost, a win without the flawless line', () => {
    const rig = mount('stone');
    const plan = ['hit', 'miss', 'hit', 'miss', 'hit'] as const;
    for (const step of plan) {
      if (step === 'hit') solve(rig); else blunder(rig);
      advance(3000);
    }
    expect(text(rig, 'duel-banner')).toBe(T.win);
    expect(rig.lost()).toBe(2);
    expect(pips(rig)).toEqual(['hit', 'miss', 'hit', 'miss', 'hit']);
    advance(1600);
    expect(rig.finishes).toEqual([{ completed: true, correctWords: 3 }]);
    expect(rig.records.map((r) => r.outcome)).toEqual(['chosen', 'wrong', 'chosen', 'wrong', 'chosen']);
  });

  it('1 hit and 2 misses to the end of the rounds leaves the duel finished but not won', () => {
    const rig = mount('stone');
    const plan = ['miss', 'hit', 'hit', 'miss', 'hit'] as const;
    plan.forEach((step, i) => {
      if (step === 'hit') solve(rig); else blunder(rig);
      advance(i < 4 ? 3000 : 1100);
    });
    expect(rig.lost()).toBe(2);
    expect(rig.finishes).toEqual([]);
    advance(1600);
    expect(rig.finishes[0]?.completed).toBe(true);
  });
});

describe('the lantern-out path', () => {
  for (const tier of TIERS) {
    it(`${tier}: three wrong words blow out the last lantern: the run ends early, not completed`, () => {
      const rig = mount(tier);
      for (let i = 0; i < 3; i++) {
        expect(rig.finishes).toEqual([]);
        if (tier === 'diamond') rig.ui.autoAnswer(false); else blunder(rig);
        expect(rig.lost()).toBe(i + 1);
        if (i < 2) advance(2700);
      }
      expect(rig.lanterns()).toBe(0);
      expect(text(rig, 'duel-banner')).toBe(T.lanternsOut);
      expect(q(rig.stage, 'duel-ring')?.classList.contains('cd-knight-wins')).toBe(true);
      expect(rig.ui.solution()).toEqual([]);
      advance(1600);
      expect(rig.finishes).toEqual([{ completed: false, correctWords: 0 }]);
      // nothing more is taken after the end
      rig.ui.autoAnswer(false);
      advance(5000);
      expect(rig.lost()).toBe(3);
      expect(rig.finishes).toHaveLength(1);
    });
  }

  it('hits before the lanterns go out are paid out in correctWords', () => {
    const rig = mount('stone');
    solve(rig); advance(1100);
    solve(rig); advance(1100);
    blunder(rig); advance(2700);
    blunder(rig); advance(2700);
    blunder(rig);
    advance(1600);
    expect(rig.finishes).toEqual([{ completed: false, correctWords: 2 }]);
  });

  it('records every wrong word as a miss', () => {
    const rig = mount('stone');
    blunder(rig); advance(2700);
    blunder(rig);
    expect(rig.records.map((r) => r.outcome)).toEqual(['wrong', 'wrong']);
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('the test bridge (solution, wrongTap, autoAnswer)', () => {
  it('autoAnswer(true) and autoAnswer(false) do what real taps do', () => {
    for (const tier of TIERS) {
      const a = mount(tier, 8);
      a.ui.autoAnswer(true);
      expect(ringState(a).hits).toBe('1');
      expect(a.lost()).toBe(0);
      const b = mount(tier, 8);
      b.ui.autoAnswer(false);
      expect(ringState(b).hits).toBe('0');
      expect(b.lost()).toBe(1);
    }
  });

  it('autoAnswer is ignored while a result shows', () => {
    const rig = mount('stone');
    rig.ui.autoAnswer(true);
    rig.ui.autoAnswer(false);
    expect(rig.lost()).toBe(0);
    expect(rig.records).toHaveLength(1);
  });

  it('solution() and wrongTap() name elements that exist on the stage', () => {
    for (const tier of ['stone', 'iron'] as const) {
      const rig = mount(tier, 5);
      for (const t of rig.ui.solution()) expect(q(rig.stage, t.testid)).not.toBeNull();
      const w = rig.ui.wrongTap();
      expect(w).not.toBeNull();
      expect(q(rig.stage, (w as { testid: string }).testid)).not.toBeNull();
      expect(rig.ui.solution()[0]?.testid).not.toBe(w?.testid);
    }
    const d = mount('diamond', 5);
    for (const t of d.ui.solution()) expect(q(document.body, t.testid)).not.toBeNull();
  });

  it('autoAnswer(true) five times ends the duel as a 5-0', () => {
    const rig = mount('stone');
    for (let i = 0; i < 5; i++) { rig.ui.autoAnswer(true); advance(3000); }
    advance(1600);
    expect(rig.finishes).toEqual([{ completed: true, correctWords: 5 }]);
  });
});

// ───────────────────────── content, determinism, hygiene ─────────────────────────

describe('rounds, determinism and hygiene', () => {
  it('the same seed gives the same first sentence; another seed can differ', () => {
    const sentences = (seed: number): string[] => {
      const rig = mount('stone', seed);
      const out: string[] = [];
      for (let r = 0; r < 5; r++) { out.push(rig.stage.querySelector('[data-testid="duel-sentence"]')?.textContent ?? ''); solve(rig); advance(1100); }
      return out;
    };
    expect(sentences(21)).toEqual(sentences(21));
    expect(new Set([1, 2, 3, 4, 5, 6].map((s) => sentences(s).join('|'))).size).toBeGreaterThan(1);
  });

  it('no two neighbouring rounds are the same sentence', () => {
    const rig = mount('stone', 9);
    const seen: string[] = [];
    for (let r = 0; r < 5; r++) { seen.push(text(rig, 'duel-sentence')); solve(rig); advance(1100); }
    expect(new Set(seen).size).toBe(5);
  });

  it('every interactive element has a data-testid and a name; swords and buttons have no inline latin text', () => {
    for (const tier of TIERS) {
      const rig = mount(tier);
      const all = Array.from(rig.stage.querySelectorAll('button, [role="button"], a, input'));
      for (const el of all) {
        expect(el.getAttribute('data-testid')).toBeTruthy();
        expect((el.getAttribute('aria-label') ?? el.textContent ?? '').trim()).not.toBe('');
      }
      expect(rig.stage.querySelectorAll('input, textarea, [contenteditable]')).toHaveLength(0);
      rig.ui.dispose();
    }
  });

  it('everything the child reads is Hebrew (no Latin letters on screen, in aria-label or title)', () => {
    const LATIN = /[A-Za-z]/;
    for (const tier of TIERS) {
      const rig = mount(tier);
      const check = (): void => {
        expect(LATIN.test(rig.stage.textContent ?? '')).toBe(false);
        for (const el of Array.from(rig.stage.querySelectorAll('*'))) {
          for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(LATIN.test(el.getAttribute(a) ?? '')).toBe(false);
        }
      };
      check();
      rig.ui.autoAnswer(false);
      check();
      rig.ui.dispose();
    }
  });

  it('every i18n string is Hebrew only', () => {
    const ONLY = /^[א-ת׳״־0-9 .,:;!?()\-–×−+=/]+$/;
    const out: string[] = [];
    for (const [k, v] of Object.entries(T)) {
      if (typeof v === 'string') out.push(v);
      else if (Array.isArray(v)) out.push(...(v as string[]));
      else if (typeof v === 'function') out.push((v as (...a: never[]) => string)(...([3, 5] as never[])));
      else out.push(...Object.values(v as Record<string, string>));
      expect(k).toBeTruthy();
    }
    out.push(T.score(2, 3), T.roundOf(2, 5), T.missLine('עור'), T.gapLabel('אור'), T.swordLabel('קן'), T.hitStreak(4));
    for (const s of out) expect(ONLY.test(s), s).toBe(true);
    // plural imperative, never a singular gendered form
    expect(T.prompt).not.toMatch(/(^|\s)(בחר|בחרי|קרא|קראי|הקלד|הקלידי)(\s|$)/);
  });

  it('dispose stops the timers: nothing is finished or recorded afterwards', () => {
    const rig = mount('stone');
    for (let i = 0; i < 5; i++) { solve(rig); if (i < 4) advance(1100); }
    rig.ui.dispose();
    advance(10_000);
    expect(rig.finishes).toEqual([]);
    expect(rig.stage.children).toHaveLength(0);
  });

  it('a run with a different lantern budget in the host does not change the duel (it only reads loseLantern)', () => {
    const rig = mount('iron', 12);
    blunder(rig);
    expect(rig.lanterns()).toBe(2);
    advance(2700);
    solve(rig);
    expect(ringState(rig).hits).toBe('1');
  });
});
