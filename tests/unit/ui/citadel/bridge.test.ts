// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import { citadelPool } from '../../../../src/core/citadel';
import { buildBridge } from '../../../../src/core/citadel/bridge';
import { createRng } from '../../../../src/core/rng';
import type { BridgePuzzle, CitadelContent, CitadelTier, CitadelWordOutcome, ContentItem, SentenceItem } from '../../../../src/core/types';
import { CITADEL_BRIDGE as T } from '../../../../src/i18n/citadel/bridge';
import { blockWord, createBridgeStation, planBridge, typedForm } from '../../../../src/ui/screens/citadel/bridge';
import type { StationEnv, StationTap, StationUi } from '../../../../src/ui/screens/citadel/station-api';
import { BRIDGE_SENTENCES, SPLITS } from '../../core/citadel/fixtures';
import { makeHarness, setProgress } from '../math-harness';

const SENTENCES = BRIDGE_SENTENCES as SentenceItem[];

interface Rig {
  ctx: AppCtx;
  env: StationEnv;
  stage: HTMLElement;
  ui: StationUi;
  lanterns: () => number;
  records: { id: string; outcome: CitadelWordOutcome }[];
  finished: { completed: boolean; correctWords: number }[];
  keyboard: boolean[];
  sfx: string[];
  said: string[];
  /** The typed buffer of the fake host keyboard (reset when the keyboard is shown). */
  type(letters: string): void;
  back(): void;
}

/** A station over the fixture sentences, with the real store and a scripted fake host. */
function rig(tier: CitadelTier, seed: number, opts: { lanterns?: number; voice?: boolean; splits?: boolean } = {}): Rig {
  const h = makeHarness();
  for (const s of SENTENCES) setProgress(h.state(), s.id, 2);
  const base = h.ctx.content;
  const cit: CitadelContent = { families: [], homophones: [], prefixSplits: opts.splits === false ? [] : SPLITS, scrolls: [], items: [] };
  const content = {
    ...base,
    all: () => SENTENCES as ContentItem[],
    get: (id: string) => SENTENCES.find((s) => s.id === id),
    citadel: () => cit,
  };
  const said: string[] = [];
  const ctx = {
    ...h.ctx,
    content,
    tts: { available: () => opts.voice !== false, sayItem: async (it: ContentItem) => { said.push(it.id); }, say: async () => undefined, cancel: () => undefined },
  } as unknown as AppCtx;
  const stage = document.createElement('div');
  document.body.appendChild(stage);
  let lanterns = opts.lanterns ?? 3;
  const records: Rig['records'] = [];
  const finished: Rig['finished'] = [];
  const keyboard: boolean[] = [];
  let buffer = '';
  let ui: StationUi;
  const env: StationEnv = {
    ctx, stage, station: 'bridge', tier, seed,
    keyboard: (on) => { keyboard.push(on); if (on) buffer = ''; },
    lanterns: () => lanterns,
    loseLantern: () => { lanterns = Math.max(0, lanterns - 1); return lanterns; },
    record: (item, outcome) => { records.push({ id: item.id, outcome }); },
    fuse: () => undefined,
    finish: (r) => { finished.push(r); },
  };
  ui = createBridgeStation(env);
  return {
    ctx, env, stage, ui, lanterns: () => lanterns, records, finished, keyboard, sfx: h.sfx, said,
    type(letters) { for (const c of letters) { buffer += c; ui.onText?.(buffer); } },
    back() { buffer = buffer.slice(0, -1); ui.onText?.(buffer); },
  };
}

const q = (stage: HTMLElement, id: string): HTMLElement | null => stage.querySelector(`[data-testid="${id}"]`);
const tapId = (r: Rig, id: string): void => {
  const el = q(r.stage, id);
  if (!el) throw new Error(`missing ${id}`);
  el.click();
};
/** A real tap from a StationTap: the in-game keyboard keys go through the fake host buffer. */
function tapReal(r: Rig, t: StationTap): void {
  if (t.testid === 'key-backspace') r.back();
  else if (t.testid.startsWith('key-')) r.type(t.testid.slice(4));
  else tapId(r, t.testid);
}
const settle = (ms = 1500): void => { vi.advanceTimersByTime(ms); };

/** The puzzles the station builds for this rig, by the same core builder. */
function puzzlesOf(r: Rig, tier: CitadelTier, seed: number): BridgePuzzle[] {
  const state = r.ctx.store.get();
  const pool = citadelPool(state, SENTENCES, r.ctx.now()) as SentenceItem[];
  return buildBridge(pool, SPLITS, tier, createRng(seed));
}

/** Plays every bridge with the real taps in answer order, from the puzzle (not from solution()). */
function playByPuzzle(r: Rig, ps: BridgePuzzle[], tier: CitadelTier): void {
  for (const p of ps) {
    for (let i = 0; i < p.words.length; i++) {
      const word = p.words[i] as string;
      if (p.typed.includes(i)) {
        r.type(typedForm(word));
        continue;
      }
      const bi = p.blocks.findIndex((b, k) => blockWord(b) === word && !q(r.stage, `bridge-block-${k}`)?.hidden);
      expect(bi).toBeGreaterThanOrEqual(0);
      tapId(r, `bridge-block-${bi}`);
      const b = p.blocks[bi]!;
      if (b.bare && tier === 'iron') {
        for (const c of b.bare.prefixes) tapId(r, `bridge-chip-${c}`);
        tapId(r, 'bridge-glue');
      }
    }
    settle();
  }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

describe('planBridge', () => {
  it('is the core builder over the child pool, deterministic from the seed', () => {
    const r = rig('stone', 5);
    expect(planBridge(r.ctx, 'stone', 5)).toEqual(puzzlesOf(r, 'stone', 5));
    expect(planBridge(r.ctx, 'iron', 9)).toEqual(planBridge(r.ctx, 'iron', 9));
  });
  it('fills with bank sentences when the child has answered too few', () => {
    const h = makeHarness();
    const content = { ...h.ctx.content, all: () => SENTENCES as ContentItem[], citadel: () => ({ families: [], homophones: [], prefixSplits: SPLITS, scrolls: [], items: [] }) };
    const ctx = { ...h.ctx, content } as unknown as AppCtx;
    expect(planBridge(ctx, 'stone', 3).length).toBe(3);
  });
});

describe('typedForm', () => {
  it('drops sentence punctuation, keeps the geresh', () => {
    expect(typedForm('לים.')).toBe('לים');
    expect(typedForm('צ׳יפס!')).toBe('צ׳יפס');
  });
});

describe('stone', () => {
  it('shows the blocks shuffled, reads the sentence aloud and the page is clean', () => {
    const r = rig('stone', 3);
    const p = puzzlesOf(r, 'stone', 3)[0]!;
    const texts = p.blocks.map((_, i) => q(r.stage, `bridge-block-${i}`)!.textContent);
    expect([...texts].sort()).toEqual([...p.words].sort());
    expect(r.said).toEqual([p.sentenceId]);
    expect(q(r.stage, 'bridge-progress')!.textContent).toBe(T.bridgeOf(1, 3));
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    expect(/[A-Za-z]/.test(r.stage.textContent ?? '')).toBe(false);
    r.stage.querySelectorAll('[aria-label]').forEach((el) => expect(/[A-Za-z]/.test(el.getAttribute('aria-label')!)).toBe(false));
    expect(r.keyboard.every((k) => !k)).toBe(true);
  });

  it('real taps in answer order build all 3 bridges: 3 produced, no lantern lost, finish once', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = rig('stone', seed);
      const ps = puzzlesOf(r, 'stone', seed);
      playByPuzzle(r, ps, 'stone');
      expect(r.lanterns()).toBe(3);
      expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
      expect(r.records.map((x) => x.outcome)).toEqual(['produced', 'produced', 'produced']);
      expect(r.records.map((x) => x.id)).toEqual(ps.map((p) => p.sentenceId));
      expect(r.sfx.filter((s) => s === 'bridge-block').length).toBe(ps.reduce((n, p) => n + p.words.length, 0));
    }
  });

  it('solution() taps solve every step', () => {
    const r = rig('stone', 7);
    for (let guard = 0; guard < 60 && r.finished.length === 0; guard++) {
      const taps = r.ui.solution();
      if (taps.length === 0) { settle(); continue; }
      expect(taps).toHaveLength(1);
      tapReal(r, taps[0]!);
    }
    expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
    expect(r.lanterns()).toBe(3);
  });

  it('a wrong block plops into the lava, loses a lantern, comes back; stone records no miss', () => {
    const r = rig('stone', 4);
    const bad = r.ui.wrongTap()!;
    expect(bad).not.toBeNull();
    tapReal(r, bad);
    expect(r.lanterns()).toBe(2);
    expect(r.sfx).toContain('lava-plop');
    const el = q(r.stage, bad.testid) as HTMLButtonElement;
    expect(el.classList.contains('is-plop')).toBe(true);
    expect(el.disabled).toBe(true);
    expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.wrongBlock);
    settle(600);
    expect(el.disabled).toBe(false);
    expect(el.hidden).toBe(false);
    expect(r.records).toEqual([]);
    // finishing the run after a mistake: stars come from the lanterns, the sentence is not "produced"
    playByPuzzle(r, puzzlesOf(r, 'stone', 4), 'stone');
    expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
    expect(r.records.map((x) => x.outcome)).toEqual(['produced', 'produced']);
  });

  it('a tap on the same word placed twice or on a placed block does nothing', () => {
    const r = rig('stone', 4);
    const first = r.ui.solution()[0]!;
    tapReal(r, first);
    tapReal(r, first);
    expect(r.lanterns()).toBe(3);
    expect(q(r.stage, 'bridge-slot-0')!.textContent).toBe(puzzlesOf(r, 'stone', 4)[0]!.words[0]);
  });

  it('the avatar hops along: it stands on the last placed slot, then crosses to the far bank', () => {
    const r = rig('stone', 2);
    const avatar = q(r.stage, 'bridge-avatar')!;
    expect(avatar.parentElement!.parentElement!.dataset.testid).toBe('bridge-bank-start');
    tapReal(r, r.ui.solution()[0]!);
    expect(avatar.parentElement!.parentElement!.querySelector('[data-testid="bridge-slot-0"]')).not.toBeNull();
    const p = puzzlesOf(r, 'stone', 2)[0]!;
    for (let i = 1; i < p.words.length; i++) tapReal(r, r.ui.solution()[0]!);
    expect(q(r.stage, 'ct-bridge')!.classList.contains('is-crossed')).toBe(true);
    expect(q(r.stage, 'bridge-bank-end')!.contains(avatar)).toBe(true);
    expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.bridgeDone);
    // locked while crossing
    expect(r.ui.solution()).toEqual([]);
    settle();
    expect(q(r.stage, 'bridge-progress')!.textContent).toBe(T.bridgeOf(2, 3));
  });

  it('the scene is a tall cave over the lava: a rock ceiling, the river below the planks (review: no blank band)', () => {
    const r = rig('stone', 2);
    const scene = q(r.stage, 'bridge-scene')!;
    expect(scene.querySelector('[data-testid="bridge-cave"]')).not.toBeNull();
    expect(scene.querySelector('[data-testid="bridge-lava"]')).not.toBeNull();
    const css = readFileSync('src/ui/screens/citadel/bridge.css', 'utf8');
    // the bridge fills the stage, the scene takes the free height (capped), the river sits under the planks
    expect(/\.ct-bridge \{[^}]*flex: 1 1 auto/.exec(css)).not.toBeNull();
    const rule = /\.ct-bridge-scene \{[^}]*\}/.exec(css)![0];
    expect(rule).toContain('flex: 1 1 auto');
    expect(rule).toMatch(/min-block-size: (1[6-9]\d|2\d\d)px/);
    expect(rule).toMatch(/max-block-size: \d+px/);
    expect(/\.ct-bridge-lava \{[^}]*inset-block-start: \d+%/.exec(css)).not.toBeNull();
    expect(css).toContain('.ct-bridge-cave');
  });

  it('the hero walks across each plank as it is placed (a walk from the last stand, legs swinging)', () => {
    const r = rig('stone', 2);
    const avatar = q(r.stage, 'bridge-avatar')!;
    expect(avatar.classList.contains('is-walk')).toBe(false);
    tapReal(r, r.ui.solution()[0]!);
    expect(avatar.classList.contains('is-walk')).toBe(true);
    // the walk starts where the hero stood (FLIP offsets as css variables)
    expect(avatar.style.getPropertyValue('--walk-x')).toMatch(/px$/);
    expect(avatar.style.getPropertyValue('--walk-y')).toMatch(/px$/);
    const css = readFileSync('src/ui/screens/citadel/bridge.css', 'utf8');
    expect(css).toMatch(/\.ct-bridge-avatar\.is-walk \{[^}]*animation:/);
    expect(css).toMatch(/\.ct-bridge-avatar\.is-walk \.ct-av-legs \{[^}]*animation:/);
  });

  it('the hear button reads the sentence again', () => {
    const r = rig('stone', 3);
    tapId(r, 'bridge-hear');
    expect(r.said).toHaveLength(2);
  });
});

describe('iron', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it('a bare block opens the glue bench; chips and glue complete the word; every real tap solves', () => {
    for (const seed of seeds) {
      const r = rig('iron', seed);
      const ps = puzzlesOf(r, 'iron', seed);
      expect(q(r.stage, 'bridge-shelf')!.hidden).toBe(false);
      expect([...r.stage.querySelectorAll('.ct-bridge-chip')].map((c) => c.textContent)).toEqual(['ו', 'ה', 'ב', 'כ', 'ל', 'מ', 'ש']);
      playByPuzzle(r, ps, 'iron');
      expect(r.lanterns()).toBe(3);
      expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
      expect(r.records.every((x) => x.outcome === 'produced')).toBe(true);
    }
  });

  it('solution() walks block, chips, glue as one step', () => {
    const r = rig('iron', 3);
    for (let guard = 0; guard < 80 && r.finished.length === 0; guard++) {
      const taps = r.ui.solution();
      if (taps.length === 0) { settle(); continue; }
      for (const t of taps) tapReal(r, t);
    }
    expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
    expect(r.lanterns()).toBe(3);
  });

  it('a ה after ב, כ or ל falls off: no lantern, the rule is shown, the stack stays', () => {
    let found = 0;
    for (let seed = 1; seed < 120 && found < 3; seed++) {
      const r = rig('iron', seed);
      // advance to the first bare block of the first bridge
      let bare: { index: number; prefixes: string } | null = null;
      for (let guard = 0; guard < 12 && !bare; guard++) {
        const taps = r.ui.solution();
        if (taps.length > 1) {
          const idx = Number(taps[0]!.testid.replace('bridge-block-', ''));
          const pre = taps.filter((t) => t.testid.startsWith('bridge-chip-')).map((t) => t.testid.slice('bridge-chip-'.length)).join('');
          bare = { index: idx, prefixes: pre };
        } else if (taps.length === 1) tapReal(r, taps[0]!);
        else break;
      }
      if (!bare || !/[בכל]$/.test(bare.prefixes) || bare.prefixes.endsWith('ה')) continue;
      found += 1;
      tapId(r, `bridge-block-${bare.index}`);
      expect(q(r.stage, 'bridge-bench')!.hidden).toBe(false);
      for (const c of bare.prefixes) tapId(r, `bridge-chip-${c}`);
      expect(r.lanterns()).toBe(3);
      tapId(r, 'bridge-chip-ה');
      expect(r.lanterns()).toBe(3);
      expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.heFalls(bare.prefixes.slice(-1)));
      expect(r.sfx).not.toContain('lava-plop');
      expect(q(r.stage, 'bridge-bench')!.querySelector('.ct-bridge-fallen')).not.toBeNull();
      expect([...q(r.stage, 'bridge-stack')!.children].map((c) => c.textContent).join('')).toBe(bare.prefixes);
      settle(800);
      expect(q(r.stage, 'bridge-bench')!.querySelector('.ct-bridge-fallen')).toBeNull();
      tapId(r, 'bridge-glue');
      expect(r.lanterns()).toBe(3);
      expect(q(r.stage, 'bridge-bench')!.hidden).toBe(true);
    }
    expect(found).toBeGreaterThanOrEqual(1);
  });

  it('a wrong chip falls into the lava and loses a lantern; the sentence is a miss once', () => {
    const r = rig('iron', 2);
    // go to the first bare block
    for (let guard = 0; guard < 12 && r.ui.solution().length === 1; guard++) tapReal(r, r.ui.solution()[0]!);
    const taps = r.ui.solution();
    expect(taps.length).toBeGreaterThan(1);
    tapReal(r, taps[0]!);
    const bad = r.ui.wrongTap()!;
    expect(bad.testid.startsWith('bridge-chip-')).toBe(true);
    tapReal(r, bad);
    expect(r.lanterns()).toBe(2);
    expect(r.sfx).toContain('lava-plop');
    expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.wrongPrefix);
    expect(r.records.filter((x) => x.outcome === 'wrong')).toHaveLength(1);
    tapReal(r, bad);
    expect(r.lanterns()).toBe(1);
    expect(r.records.filter((x) => x.outcome === 'wrong')).toHaveLength(1);
    // still solvable: the stack was not changed by the wrong chips
    const rest = r.ui.solution();
    for (const t of rest) tapReal(r, t);
    expect(q(r.stage, 'bridge-bench')!.hidden).toBe(true);
  });

  it('gluing before the prefix is complete costs a lantern and keeps the stack', () => {
    for (let seed = 1; seed < 60; seed++) {
      const r = rig('iron', seed);
      for (let guard = 0; guard < 12 && r.ui.solution().length === 1; guard++) tapReal(r, r.ui.solution()[0]!);
      const taps = r.ui.solution();
      const chips = taps.filter((t) => t.testid.startsWith('bridge-chip-'));
      if (chips.length < 2) continue;
      tapReal(r, taps[0]!);
      tapReal(r, chips[0]!);
      tapId(r, 'bridge-glue');
      expect(r.lanterns()).toBe(2);
      expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.glueMore);
      expect(q(r.stage, 'bridge-stack')!.children).toHaveLength(1);
      return;
    }
    throw new Error('no two-letter prefix in 60 seeds');
  });

  it('the glue button is off with an empty stack, chips are off with no bare block open', () => {
    const r = rig('iron', 2);
    expect((q(r.stage, 'bridge-chip-ל') as HTMLButtonElement).disabled).toBe(true);
    for (let guard = 0; guard < 12 && r.ui.solution().length === 1; guard++) tapReal(r, r.ui.solution()[0]!);
    tapReal(r, r.ui.solution()[0]!);
    expect((q(r.stage, 'bridge-chip-ל') as HTMLButtonElement).disabled).toBe(false);
    expect((q(r.stage, 'bridge-glue') as HTMLButtonElement).disabled).toBe(true);
    // the other blocks wait while gluing
    expect([...r.stage.querySelectorAll<HTMLButtonElement>('.ct-bridge-block')].every((b) => b.disabled || b.hidden)).toBe(true);
  });

  it('a bare block tapped out of turn plops (a wrong block)', () => {
    const r = rig('iron', 2);
    const bad = r.ui.wrongTap()!;
    tapReal(r, bad);
    expect(r.lanterns()).toBe(2);
    expect(q(r.stage, 'bridge-bench')!.hidden).toBe(true);
  });
});

describe('diamond', () => {
  it('typed words: keyboard on at their turn and off after; blocks wait; page is clean', () => {
    const r = rig('diamond', 2);
    const ps = puzzlesOf(r, 'diamond', 2);
    const p = ps[0]!;
    expect(p.typed.length).toBeGreaterThan(0);
    expect(p.blocks).toHaveLength(p.words.length - p.typed.length);
    // before the typed turn: blocks until the first typed index
    for (let i = 0; i < p.typed[0]!; i++) tapReal(r, r.ui.solution()[0]!);
    expect(r.keyboard[r.keyboard.length - 1]).toBe(true);
    expect(q(r.stage, 'bridge-prompt')!.textContent).toBe(T.promptTyped);
    expect([...r.stage.querySelectorAll<HTMLButtonElement>('.ct-bridge-block')].every((b) => b.disabled || b.hidden)).toBe(true);
    expect(r.ui.wrongTap()).toBeNull();
    expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    const typedWord = typedForm(p.words[p.typed[0]!]!);
    r.type(typedWord.slice(0, -1));
    expect(q(r.stage, `bridge-slot-${p.typed[0]}`)!.textContent).toBe(typedWord.slice(0, -1));
    expect(r.lanterns()).toBe(3);
    r.type(typedWord.slice(-1));
    expect(q(r.stage, `bridge-slot-${p.typed[0]}`)!.textContent).toBe(p.words[p.typed[0]!]);
    expect(r.lanterns()).toBe(3);
  });

  it('typing every typed word in full and placing the blocks builds all 3 bridges', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = rig('diamond', seed);
      playByPuzzle(r, puzzlesOf(r, 'diamond', seed), 'diamond');
      expect(r.lanterns()).toBe(3);
      expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
      expect(r.keyboard[r.keyboard.length - 1]).toBe(false);
    }
  });

  it('solution() gives the keys of the word (the same final letters as the keyboard)', () => {
    const r = rig('diamond', 3);
    for (let guard = 0; guard < 100 && r.finished.length === 0; guard++) {
      const taps = r.ui.solution();
      if (taps.length === 0) { settle(); continue; }
      for (const t of taps) tapReal(r, t);
    }
    expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
  });

  it('a wrong full-length word loses one lantern, stays in the slot, then fixes with backspace', () => {
    const r = rig('diamond', 2);
    const p = puzzlesOf(r, 'diamond', 2)[0]!;
    for (let i = 0; i < p.typed[0]!; i++) tapReal(r, r.ui.solution()[0]!);
    const want = typedForm(p.words[p.typed[0]!]!);
    const wrong = (want[0] === 'ת' ? 'א' : 'ת') + want.slice(1);
    r.type(wrong);
    expect(r.lanterns()).toBe(2);
    expect(q(r.stage, 'bridge-feedback')!.textContent).toBe(T.wrongTyped);
    expect(q(r.stage, `bridge-slot-${p.typed[0]}`)!.textContent).toBe(wrong);
    // the same wrong text re-routed (a submit) is not punished twice
    r.ui.onText!(wrong);
    expect(r.lanterns()).toBe(2);
    // solution() erases and retypes
    const taps = r.ui.solution();
    expect(taps.filter((t) => t.testid === 'key-backspace')).toHaveLength(wrong.length);
    for (const t of taps) tapReal(r, t);
    expect(q(r.stage, `bridge-slot-${p.typed[0]}`)!.textContent).toBe(p.words[p.typed[0]!]);
    expect(r.records.filter((x) => x.outcome === 'wrong')).toHaveLength(1);
  });

  it('with no voice the sentence is shown as a hint', () => {
    const r = rig('diamond', 2, { voice: false });
    expect(q(r.stage, 'bridge-hint')!.textContent).toContain(puzzlesOf(r, 'diamond', 2)[0]!.words.join(' '));
    const r2 = rig('diamond', 2);
    expect(q(r2.stage, 'bridge-hint')).toBeNull();
  });
});

describe('lanterns and the run end', () => {
  it('when the last lantern goes out the station stops: no finish, further taps ignored, the host ends the run', () => {
    const r = rig('stone', 4, { lanterns: 1 });
    tapReal(r, r.ui.wrongTap()!);
    expect(r.lanterns()).toBe(0);
    const right = r.ui.solution();
    expect(r.finished).toEqual([]);
    r.ui.autoAnswer(true);
    r.ui.autoAnswer(false);
    settle();
    expect(r.lanterns()).toBe(0);
    expect(r.finished).toEqual([]);
    expect(right).toHaveLength(0);
  });

  it('the last lantern lost in iron records the miss before the host ends the run', () => {
    const r = rig('iron', 2, { lanterns: 1 });
    for (let guard = 0; guard < 12 && r.ui.solution().length === 1; guard++) tapReal(r, r.ui.solution()[0]!);
    tapReal(r, r.ui.solution()[0]!);
    tapReal(r, r.ui.wrongTap()!);
    expect(r.lanterns()).toBe(0);
    expect(r.records.map((x) => x.outcome)).toContain('wrong');
  });

  it('three mistakes across bridges give stars from the lanterns only (lanterns lost through env)', () => {
    const r = rig('stone', 6);
    for (let k = 0; k < 2; k++) tapReal(r, r.ui.wrongTap()!);
    expect(r.lanterns()).toBe(1);
    settle(600);
    playByPuzzle(r, puzzlesOf(r, 'stone', 6), 'stone');
    expect(r.finished).toHaveLength(1);
    expect(r.lanterns()).toBe(1);
  });
});

describe('the test bridge', () => {
  it('autoAnswer(true) steps one word through the same handlers; repeated, it finishes the run', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      const r = rig(tier, 5);
      for (let guard = 0; guard < 200 && r.finished.length === 0; guard++) {
        r.ui.autoAnswer(true);
        settle(1200);
      }
      expect(r.finished).toEqual([{ completed: true, correctWords: 3 }]);
      expect(r.lanterns()).toBe(3);
    }
  });

  it('autoAnswer(false) loses exactly one lantern per call, in every tier', () => {
    for (const tier of ['stone', 'iron', 'diamond'] as const) {
      const r = rig(tier, 5);
      r.ui.autoAnswer(false);
      expect(r.lanterns()).toBe(2);
      settle(700);
      r.ui.autoAnswer(false);
      expect(r.lanterns(), tier).toBe(1);
    }
  });

  it('wrongTap names a real element and solution names real elements (until the keyboard)', () => {
    for (const tier of ['stone', 'iron'] as const) {
      const r = rig(tier, 3);
      const bad = r.ui.wrongTap()!;
      expect(q(r.stage, bad.testid)).not.toBeNull();
      for (const t of r.ui.solution()) expect(q(r.stage, t.testid)).not.toBeNull();
    }
  });

  it('every button has a data-testid and no focusable tab stop', () => {
    const r = rig('iron', 3);
    r.stage.querySelectorAll('button').forEach((b) => expect(b.getAttribute('data-testid')).toBeTruthy());
    r.stage.querySelectorAll('button').forEach((b) => expect(b.getAttribute('tabindex')).toBe('-1'));
  });
});

describe('lifecycle', () => {
  it('dispose clears the stage, hides the keyboard and cancels pending timers (no late finish)', () => {
    const r = rig('stone', 2);
    const p = puzzlesOf(r, 'stone', 2);
    // finish the first bridge, then dispose while crossing
    for (let i = 0; i < p[0]!.words.length; i++) tapReal(r, r.ui.solution()[0]!);
    r.ui.dispose();
    expect(r.stage.childElementCount).toBe(0);
    expect(r.keyboard[r.keyboard.length - 1]).toBe(false);
    settle(5000);
    expect(r.stage.childElementCount).toBe(0);
    expect(r.finished).toEqual([]);
  });

  it('an empty bank ends the run at once, never stuck', () => {
    const r = rig('stone', 2);
    r.ui.dispose();
    const h = makeHarness();
    const ctx = { ...h.ctx, content: { ...h.ctx.content, all: () => [] as ContentItem[], citadel: () => ({ families: [], homophones: [], prefixSplits: [], scrolls: [], items: [] }) } } as unknown as AppCtx;
    const stage = document.createElement('div');
    const finished: unknown[] = [];
    createBridgeStation({
      ctx, stage, station: 'bridge', tier: 'stone', seed: 1, keyboard: () => undefined, lanterns: () => 3, loseLantern: () => 2,
      record: () => undefined, fuse: () => undefined, finish: (x) => { finished.push(x); },
    });
    expect(stage.textContent).toBe(T.empty);
    settle(10);
    expect(finished).toEqual([{ completed: false, correctWords: 0 }]);
  });
});

describe('strings', () => {
  it('no Latin letters, and the ה rule names its letter', () => {
    const all: string[] = [];
    for (const v of Object.values(T)) if (typeof v === 'string') all.push(v);
    all.push(T.bridgeOf(2, 3), T.heFalls('ל'));
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(T.heFalls('ל')).toContain('ל');
  });
});
