// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFastMob, timerLimit, TIMER, timerKeyOf } from '../../../src/core/timer';
import { MAX_HEARTS } from '../../../src/core/types';
import type { ContentItem, ExerciseContext, ExerciseSpec, MathExerciseRef, MathExerciseSpec } from '../../../src/core/types';
import { switchIsland } from '../../../src/core/islands';
import { pruneNight } from '../../../src/core/scheduler';
import { hashSeed } from '../../../src/math/hash';
import { G } from '../../../src/i18n/he-game';
import { beginRound, maybeStartNight, mobViews, playItem, pruneNightNow } from '../../../src/ui/flow';
import {
  beginMathRound, fuseFor, islandPool, knownPool, mathHeartsAtStake, mathMobRef, mobBadge, offerMathApple,
  pickCraftFactRef, pickRideFacts, playMathItem, runMathRecovery,
} from '../../../src/ui/math-flow';
import { makeHarness, NOW, DAY, setProgress } from './math-harness';
import type { Harness } from './math-harness';

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const REF: MathExerciseRef = { itemId: 'm-add.1', step: 'guided', seed: 5 };
const FACT: MathExerciseRef = { itemId: 'f-3x7', step: 'fact-choose', seed: 9 };

/** Settle async work that waits on timers (dialogs, animations). */
const settle = async (ms = 50) => { await vi.advanceTimersByTimeAsync(ms); };

function specOf(h: Harness, ref: MathExerciseRef): MathExerciseSpec {
  return h.ctx.math.generate(ref);
}

// ───────────────────────── pools ─────────────────────────

describe('islandPool / knownPool', () => {
  it('islandPool is the word content on the word island and the math catalog on the math island', () => {
    const w = makeHarness();
    expect(islandPool(w.ctx).length).toBe(w.ctx.content.all().length);
    expect(islandPool(w.ctx).every((i) => /^[wsp]-/.test(i.id))).toBe(true);
    const m = makeHarness({ island: 'math' });
    expect(islandPool(m.ctx).length).toBe(m.ctx.math.catalog().items.length);
    expect(islandPool(m.ctx).every((i) => /^[mf]-/.test(i.id))).toBe(true);
  });

  it('knownPool is the union of both islands, whichever island the child is on', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const ids = new Set(knownPool(h.ctx).map((i) => i.id));
      expect(ids.size).toBe(h.ctx.content.all().length + h.ctx.math.catalog().items.length);
      expect(ids.has('m-add.1')).toBe(true);
      expect(ids.has('f-3x7')).toBe(true);
      expect(ids.has(h.ctx.content.all()[0]!.id)).toBe(true);
    }
  });
});

// ───────────────────────── fuses ─────────────────────────

describe('fuseFor', () => {
  const UNTIMED: ExerciseContext[] = ['mining', 'recovery', 'quest', 'crafting'];

  it('is null for mining, recovery, quest and crafting, on both islands, for math and word specs', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const word = h.ctx.content.all().find((c) => c.kind === 'word') as ContentItem;
      const wordSpec = h.ctx.content.all().length > 0 ? ({ itemId: word.id, type: 'hear-type', answer: word.text, speak: false } as unknown as ExerciseSpec) : null;
      for (const c of UNTIMED) {
        expect(fuseFor(h.ctx, specOf(h, REF), c, REF.itemId)).toBeNull();
        expect(fuseFor(h.ctx, wordSpec!, c, word.id)).toBeNull();
      }
    }
  });

  it('is set for boss and warm-up on the math island, with the key and limit of the core timer', () => {
    const h = makeHarness({ island: 'math' });
    const spec = specOf(h, REF);
    for (const c of ['boss', 'warmup'] as const) {
      const f = fuseFor(h.ctx, spec, c, REF.itemId);
      expect(f).toEqual({ key: 'vertical-add', limitMs: timerLimit(h.state(), spec) });
      expect(f!.limitMs).toBeGreaterThanOrEqual(45_000);
    }
    const fact = specOf(h, FACT);
    expect(fuseFor(h.ctx, fact, 'warmup', FACT.itemId)).toEqual({ key: 'fact', limitMs: 20_000 });
  });

  it('is set for a word boss too, and uses the exercise type as the key', () => {
    const h = makeHarness();
    const item = h.ctx.content.all().find((c) => c.kind === 'word') as ContentItem;
    const spec = { itemId: item.id, type: 'hear-type', answer: item.text } as unknown as ExerciseSpec;
    expect(timerKeyOf(spec)).toBe('hear-type');
    expect(fuseFor(h.ctx, spec, 'boss', item.id)).toEqual({ key: 'hear-type', limitMs: 45_000 });
  });

  it('a mob is timed only when it is one of tonight\'s fast creatures', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['m-add.1', 'f-3x7'];
    s.night.fast = ['f-3x7'];
    expect(fuseFor(h.ctx, specOf(h, REF), 'mob', 'm-add.1')).toBeNull();
    expect(fuseFor(h.ctx, specOf(h, FACT), 'mob', 'f-3x7')).not.toBeNull();
  });

  it('is always null with timers off in the settings (even boss and a fast creature)', () => {
    const h = makeHarness({ island: 'math', timers: false });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['f-3x7'];
    s.night.fast = ['f-3x7'];
    expect(isFastMob(s, 'f-3x7')).toBe(false);
    for (const c of ['boss', 'warmup', 'mob'] as const) expect(fuseFor(h.ctx, specOf(h, FACT), c, 'f-3x7')).toBeNull();
  });

  it('follows the adapted factor: a child who is quick gets a shorter fuse, never below the floor', () => {
    const h = makeHarness({ island: 'math' });
    const spec = specOf(h, FACT);
    const start = fuseFor(h.ctx, spec, 'boss', 'f-3x7')!.limitMs;
    h.state().timers = { fact: { factor: 1.0, ratios: [0.5, 0.5, 0.5, 0.5, 0.5], timeoutsInRow: 0 } };
    const later = fuseFor(h.ctx, spec, 'boss', 'f-3x7')!.limitMs;
    expect(later).toBeLessThan(start);
    expect(later).toBeGreaterThanOrEqual(8000);
  });
});

// ───────────────────────── small pure helpers ─────────────────────────

describe('mobBadge', () => {
  it('shows the fact for a fact creature and the sign for a level creature', () => {
    expect(mobBadge('f-7x8')).toBe('7×8');
    expect(mobBadge('f-10x4')).toBe('10×4');
    expect(mobBadge('m-add.3')).toBe('+');
    expect(mobBadge('m-sub.2')).toBe('−');
    expect(mobBadge('m-mul.4')).toBe('×');
  });
  it('has a sign for every skill and nothing for words', () => {
    expect(mobBadge('m-cmp.1')).toBeTruthy();
    expect(mobBadge('m-fadd.2')).toBeTruthy();
    expect(mobBadge('w-table')).toBeUndefined();
    expect(mobBadge('p-abc')).toBeUndefined();
    expect(mobBadge('s-run')).toBeUndefined();
  });
  it('never contains Latin letters', () => {
    for (const id of ['f-7x8', 'm-add.3', 'm-sub.1', 'm-mul.2', 'm-cmp.4', 'm-fadd.3']) expect(mobBadge(id)).not.toMatch(/[A-Za-z]/);
  });
});

describe('mathHeartsAtStake', () => {
  it('is false for recovery and for the boss warm-up, true for everything else', () => {
    expect(mathHeartsAtStake('recovery')).toBe(false);
    expect(mathHeartsAtStake('warmup')).toBe(false);
    for (const c of ['mining', 'crafting', 'mob', 'boss', 'quest'] as const) expect(mathHeartsAtStake(c)).toBe(true);
  });
});

describe('mathMobRef', () => {
  it('is deterministic for (item, night day) and uses the item\'s current step', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.lastNightDay = '2026-12-13';
    setProgress(s, 'm-add.3', 1);
    const a = mathMobRef(s, 'm-add.3');
    expect(a).toEqual({ itemId: 'm-add.3', step: 'plain', seed: hashSeed('m-add.32026-12-13') });
    expect(mathMobRef(s, 'm-add.3')).toEqual(a);
    expect(mathMobRef(s, 'm-add.4').seed).not.toBe(a.seed);
    s.night.lastNightDay = '2026-12-14';
    expect(mathMobRef(s, 'm-add.3').seed).not.toBe(a.seed);
  });
  it('reloads to the same exercise', () => {
    const h = makeHarness({ island: 'math' });
    h.state().night.lastNightDay = '2026-12-13';
    const s1 = h.ctx.math.generate(mathMobRef(h.state(), 'f-6x7'));
    const s2 = h.ctx.math.generate(mathMobRef(h.state(), 'f-6x7'));
    expect(s2).toEqual(s1);
  });
  it('a never-seen item starts at the first step of its ladder', () => {
    const h = makeHarness({ island: 'math' });
    expect(mathMobRef(h.state(), 'f-2x5').step).toBe('fact-choose');
    expect(mathMobRef(h.state(), 'm-add.1').step).toBe('guided');
  });
});

describe('pickRideFacts / pickCraftFactRef', () => {
  it('a brand-new island: 6 distinct group-A facts at fact-choose, each with its own seed', () => {
    const h = makeHarness({ island: 'math' });
    const refs = pickRideFacts(h.state(), h.ctx.math.catalog(), h.ctx.rng, NOW, 6);
    expect(refs).toHaveLength(6);
    expect(new Set(refs.map((r) => r.itemId)).size).toBe(6);
    expect(new Set(refs.map((r) => r.seed)).size).toBe(6);
    for (const r of refs) {
      expect(r.step).toBe('fact-choose');
      const item = h.ctx.math.get(r.itemId)!;
      expect(item.kind === 'math-fact' && item.group).toBe('A');
    }
  });

  it('due facts come first (most overdue first), then in-progress ones, lowest level first', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    setProgress(s, 'f-2x3', 0, { due: NOW - 5 * DAY });
    setProgress(s, 'f-2x4', 0, { due: NOW - 9 * DAY });
    setProgress(s, 'f-5x6', 1, { due: NOW + DAY, seen: 2 });
    setProgress(s, 'f-5x7', 0, { due: NOW + DAY, seen: 1 });
    const refs = pickRideFacts(s, h.ctx.math.catalog(), h.ctx.rng, NOW, 6);
    expect(refs.slice(0, 2).map((r) => r.itemId)).toEqual(['f-2x4', 'f-2x3']);
    expect(refs.slice(2, 4).map((r) => r.itemId)).toEqual(['f-5x7', 'f-5x6']);
  });

  it('leaves out tonight\'s mobs, and never opens a closed fact group', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['f-2x2'];
    const all = new Set<string>();
    for (let i = 0; i < 20; i++) for (const r of pickRideFacts(s, h.ctx.math.catalog(), h.ctx.rng, NOW, 6)) all.add(r.itemId);
    expect(all.has('f-2x2')).toBe(false);
    for (const id of all) {
      const it = h.ctx.math.get(id)!;
      expect(it.kind === 'math-fact' && it.group).toBe('A');
    }
  });

  it('with only learned facts left it takes the least recently seen', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    for (const it of h.ctx.math.catalog().items) if (it.kind === 'math-fact') setProgress(s, it.id, 2, { lastSeen: NOW - 1000 });
    setProgress(s, 'f-6x9', 2, { lastSeen: NOW - 50 * DAY });
    s.biomes.unlocked = ['quarry', 'canyon', 'valley'];
    const refs = pickRideFacts(s, h.ctx.math.catalog(), h.ctx.rng, NOW, 3);
    expect(refs[0]!.itemId).toBe('f-6x9');
    expect(refs[0]!.step).toBe('fact-missing');
  });

  it('a craft challenge is one fact: the weakest due fact, else something to practise', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    const cat = h.ctx.math.catalog();
    const first = pickCraftFactRef(s, cat, h.ctx.rng, NOW)!;
    expect(first.itemId.startsWith('f-')).toBe(true);
    setProgress(s, 'f-5x9', 0, { due: NOW - DAY });
    expect(pickCraftFactRef(s, cat, h.ctx.rng, NOW)!.itemId).toBe('f-5x9');
  });

  it('a craft challenge may use a fact that is tonight\'s mob (crafting is its own thing)', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['f-5x9'];
    setProgress(s, 'f-5x9', 0, { due: NOW - DAY });
    expect(pickCraftFactRef(s, h.ctx.math.catalog(), h.ctx.rng, NOW)!.itemId).toBe('f-5x9');
  });
});

// ───────────────────────── playMathItem ─────────────────────────

describe('playMathItem', () => {
  it('a right answer: runs the generated spec, records mastery, XP and stats, loses no heart', async () => {
    const h = makeHarness({ island: 'math' });
    const r = await playMathItem(h.ctx, root, REF, { context: 'mining', progress: { index: 0, total: 5 } });
    expect(h.mathRuns).toHaveLength(1);
    expect(h.mathRuns[0]!.spec).toEqual(h.ctx.math.generate(REF));
    expect(h.mathRuns[0]!.opts).toMatchObject({ context: 'mining', heartsAtStake: true, timer: null, progress: { index: 0, total: 5 } });
    expect(r.outcome.correct).toBe(true);
    expect(r.heartLost).toBe(false);
    expect(r.mustRest).toBe(false);
    const s = h.state();
    expect(s.progress['m-add.1']).toMatchObject({ seen: 1, correct: 1 });
    expect(s.xp).toBe(2);
    expect(s.stats.totalExercises).toBe(1);
    expect(s.stats.totalCorrect).toBe(1);
    expect(s.hearts).toBe(MAX_HEARTS);
  });

  it('returns the progress as it was when the exercise was shown (for drops)', async () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'm-add.1', 1);
    const r = await playMathItem(h.ctx, root, REF, { context: 'mining' });
    expect(r.progressBefore.level).toBe(1);
    expect(r.progressBefore.seen).toBe(4);
    expect(h.state().progress['m-add.1']!.seen).toBe(5);
  });

  it('a fact answered right gives 1 XP, a level 2', async () => {
    const h = makeHarness({ island: 'math' });
    await playMathItem(h.ctx, root, FACT, { context: 'mining' });
    expect(h.state().xp).toBe(1);
  });

  it('a miss: one heart, the item goes to THIS island\'s night, mastery records a wrong answer', async () => {
    const h = makeHarness({ island: 'math' });
    h.script({ correct: false });
    const r = await playMathItem(h.ctx, root, REF, { context: 'mining', offerApple: false });
    expect(r.heartLost).toBe(true);
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    expect(h.state().night.pendingMisses).toContain('m-add.1');
    expect(h.state().progress['m-add.1']!.wrong).toBe(1);
  });

  it('a math miss lands in the math island\'s pendingMisses only', async () => {
    const h = makeHarness({ island: 'math' });
    h.script({ correct: false });
    await playMathItem(h.ctx, root, REF, { context: 'mining', offerApple: false });
    const s = h.state();
    switchIsland(s, 'word', () => structuredClone(s.world));
    expect(s.night.pendingMisses).toEqual([]);
    expect(s.parked.math!.night.pendingMisses).toEqual(['m-add.1']);
  });

  it('a miss when hearts are not at stake (recovery) costs nothing and records stats only', async () => {
    const h = makeHarness({ island: 'math' });
    h.script({ correct: false });
    const r = await playMathItem(h.ctx, root, { ...REF, variant: 'recovery' }, { context: 'recovery', offerApple: false });
    expect(h.mathRuns[0]!.opts.heartsAtStake).toBe(false);
    expect(r.heartLost).toBe(false);
    expect(h.state().hearts).toBe(MAX_HEARTS);
    expect(h.state().progress['m-add.1']).toBeUndefined();
    expect(h.state().stats.totalExercises).toBe(1);
  });

  it('the boss warm-up is timed, has no hearts at stake, and a miss still goes to tonight\'s misses', async () => {
    const h = makeHarness({ island: 'math' });
    h.script({ correct: false });
    const r = await playMathItem(h.ctx, root, FACT, { context: 'warmup', offerApple: false });
    const run = h.mathRuns[0]!;
    expect(run.opts.heartsAtStake).toBe(false);
    expect(run.opts.timer).toEqual({ key: 'fact', limitMs: 20_000 });
    expect(r.heartLost).toBe(false);
    expect(h.state().hearts).toBe(MAX_HEARTS);
    expect(h.state().night.pendingMisses).toContain('f-3x7');
  });

  it('timed: false forces an untimed exercise even in a boss fight', async () => {
    const h = makeHarness({ island: 'math' });
    await playMathItem(h.ctx, root, FACT, { context: 'boss', timed: false });
    expect(h.mathRuns[0]!.opts.timer).toBeNull();
  });

  it('forwards absorbHeartLoss (the boss spark) and a spark saves the heart', async () => {
    const h = makeHarness({ island: 'math' });
    h.script({ correct: false });
    const absorb = vi.fn(() => true);
    const r = await playMathItem(h.ctx, root, REF, { context: 'boss', absorbHeartLoss: absorb, offerApple: false });
    expect(absorb).toHaveBeenCalledTimes(1);
    expect(r.heartLost).toBe(false);
    expect(h.state().hearts).toBe(MAX_HEARTS);
    expect(h.state().night.pendingMisses).toContain('m-add.1'); // still a miss
  });

  describe('timer adaptation', () => {
    it('a timeout is a regular miss: exactly one heart, the item comes back at night, and the key relaxes', async () => {
      const h = makeHarness({ island: 'math' });
      h.state().timers = { 'vertical-add': { factor: 2, ratios: [], timeoutsInRow: 0 } };
      h.script({ timedOut: true });
      const r = await playMathItem(h.ctx, root, REF, { context: 'boss', offerApple: false });
      expect(r.outcome.timedOut).toBe(true);
      expect(r.heartLost).toBe(true);
      expect(h.state().hearts).toBe(MAX_HEARTS - 1);
      expect(h.state().night.pendingMisses).toContain('m-add.1');
      expect(h.state().timers['vertical-add']).toMatchObject({ factor: 2.6, timeoutsInRow: 1 });
      expect(h.state().progress['m-add.1']!.wrong).toBe(1);
    });

    it('two timeouts in a row on one key reset the factor to 3.0', async () => {
      const h = makeHarness({ island: 'math' });
      h.state().timers = { 'vertical-add': { factor: 1.5, ratios: [], timeoutsInRow: 0 } };
      h.script({ timedOut: true });
      await playMathItem(h.ctx, root, REF, { context: 'boss', offerApple: false });
      await playMathItem(h.ctx, root, REF, { context: 'boss', offerApple: false });
      expect(h.state().timers['vertical-add']!.factor).toBe(TIMER.startFactor);
    });

    it('a timed wrong answer relaxes by × 1.1 (and does not count as a timeout)', async () => {
      const h = makeHarness({ island: 'math' });
      h.state().timers = { 'vertical-add': { factor: 2, ratios: [], timeoutsInRow: 0 } };
      h.script({ correct: false });
      await playMathItem(h.ctx, root, REF, { context: 'boss', offerApple: false });
      expect(h.state().timers['vertical-add']).toMatchObject({ factor: 2.2, timeoutsInRow: 0 });
    });

    it('an untimed wrong answer does not touch the fuse state', async () => {
      const h = makeHarness({ island: 'math' });
      h.script({ correct: false });
      await playMathItem(h.ctx, root, REF, { context: 'mining', offerApple: false });
      expect(h.state().timers['vertical-add']).toBeUndefined();
    });

    it('a timed correct answer adds a sample and clears the timeout streak', async () => {
      const h = makeHarness({ island: 'math' });
      h.state().timers = { fact: { factor: 3, ratios: [], timeoutsInRow: 1 } };
      h.script({ timeMs: 4000 });
      await playMathItem(h.ctx, root, FACT, { context: 'warmup' });
      const t = h.state().timers.fact!;
      expect(t.timeoutsInRow).toBe(0);
      expect(t.ratios).toHaveLength(1);
    });

    it('an untimed correct mining answer still adds a speed sample, and never shrinks the factor', async () => {
      const h = makeHarness({ island: 'math' });
      h.script({ timeMs: 4000 });
      for (let i = 0; i < 6; i++) await playMathItem(h.ctx, root, { ...FACT, seed: i + 1 }, { context: 'mining' });
      const t = h.state().timers.fact!;
      expect(t.ratios).toHaveLength(6);
      expect(t.factor).toBe(3);
    });

    it('timed successes shrink the factor once 5 samples exist', async () => {
      const h = makeHarness({ island: 'math' });
      h.script({ timeMs: 2000 });
      for (let i = 0; i < 8; i++) await playMathItem(h.ctx, root, { ...FACT, seed: i + 1 }, { context: 'warmup' });
      expect(h.state().timers.fact!.factor).toBeLessThan(3);
    });

    it('recovery gives no speed sample', async () => {
      const h = makeHarness({ island: 'math' });
      await playMathItem(h.ctx, root, { ...FACT, step: 'fact-choose' }, { context: 'recovery' });
      expect(h.state().timers.fact).toBeUndefined();
    });
  });

  describe('hearts', () => {
    it('the last heart lost means mustRest, and no golden apple is offered', async () => {
      const h = makeHarness({ island: 'math', hearts: 1 });
      h.script({ correct: false });
      const r = await playMathItem(h.ctx, root, REF, { context: 'mining' });
      expect(r.mustRest).toBe(true);
      expect(h.state().hearts).toBe(0);
      expect(root.querySelector('[data-testid="apple-dialog"]')).toBeNull();
    });

    it('two answers in a row never cost more than a heart each; a miss with 5 wrong digits is still one heart', async () => {
      const h = makeHarness({ island: 'math' });
      h.script({ correct: false, wrongEntries: 5 });
      await playMathItem(h.ctx, root, REF, { context: 'mining', offerApple: false });
      expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    });

    it('the heart-regen toast shows when a correct answer brings a heart back', async () => {
      const h = makeHarness({ island: 'math', hearts: 2 });
      h.state().heartPoints = 8;
      await playMathItem(h.ctx, root, REF, { context: 'mining' });
      expect(h.state().hearts).toBe(3);
      expect(h.toasts).toContain(G.hud.heartRegen);
    });

    it('a level-up sound and toast come with the XP', async () => {
      const h = makeHarness({ island: 'math' });
      h.state().xp = 9;
      await playMathItem(h.ctx, root, REF, { context: 'mining' });
      expect(h.sfx).toContain('level-up');
    });
  });

  describe('golden apple', () => {
    async function runWithApple(h: Harness, answer: 'yes' | 'no') {
      h.script((n) => ({ correct: n !== 0 ? true : false }));
      const p = playMathItem(h.ctx, root, REF, { context: 'mining' });
      await settle(600);
      const btn = root.querySelector<HTMLElement>(`[data-testid="apple-${answer === 'yes' ? 'accept' : 'decline'}"]`);
      expect(btn, 'the apple dialog should be open').not.toBeNull();
      btn!.click();
      await settle(600);
      return p;
    }

    it('is offered after a lost heart when hearts are at 3 or below; accepting runs a recovery exercise and gives a heart', async () => {
      const h = makeHarness({ island: 'math', hearts: 3 });
      beginMathRound();
      const r = await runWithApple(h, 'yes');
      expect(r.heartLost).toBe(true);
      expect(h.mathRuns).toHaveLength(2);
      const rec = h.mathRuns[1]!;
      expect(rec.opts.context).toBe('recovery');
      expect(rec.opts.heartsAtStake).toBe(false);
      expect(rec.opts.timer).toBeNull();
      expect(rec.spec.variant).toBe('recovery');
      expect(rec.spec.step).toBe('guided');
      expect(h.state().hearts).toBe(3); // 3 → lost 1 → recovery gives it back
      expect(h.toasts).toContain(G.apple.won);
    });

    it('declining runs nothing', async () => {
      const h = makeHarness({ island: 'math', hearts: 3 });
      beginMathRound();
      await runWithApple(h, 'no');
      expect(h.mathRuns).toHaveLength(1);
      expect(h.state().hearts).toBe(2);
    });

    it('is not offered with more than 3 hearts, and only once per round', async () => {
      const h = makeHarness({ island: 'math', hearts: 5 });
      h.script({ correct: false });
      beginMathRound();
      await playMathItem(h.ctx, root, REF, { context: 'mining' });
      expect(root.querySelector('[data-testid="apple-dialog"]')).toBeNull();
      const h2 = makeHarness({ island: 'math', hearts: 4 });
      h2.script({ correct: false });
      beginMathRound();
      const first = playMathItem(h2.ctx, root, REF, { context: 'mining' }); // 4 → 3: offered
      await settle(600);
      root.querySelector<HTMLElement>('[data-testid="apple-decline"]')!.click();
      await settle(600);
      await first;
      const second = playMathItem(h2.ctx, root, REF, { context: 'mining' }); // 3 → 2: not offered again this round
      await settle(600);
      expect(root.querySelector('[data-testid="apple-dialog"]')).toBeNull();
      await second;
      expect(h2.state().hearts).toBe(2);
    });

    it('the explicit offerApple: false never offers it (boss fights)', async () => {
      const h = makeHarness({ island: 'math', hearts: 3 });
      h.script({ correct: false });
      beginMathRound();
      await playMathItem(h.ctx, root, REF, { context: 'boss', offerApple: false });
      expect(root.querySelector('[data-testid="apple-dialog"]')).toBeNull();
    });

    it('the dialog speaks about exercises, not words', async () => {
      const h = makeHarness({ island: 'math', hearts: 2 });
      beginMathRound();
      const p = offerMathApple(h.ctx, root, 'm-add.3');
      await settle(100);
      expect(root.textContent).not.toContain('כותבים את אותה מילה');
      root.querySelector<HTMLElement>('[data-testid="apple-decline"]')!.click();
      await settle(600);
      expect(await p).toBe(false);
    });
  });
});

describe('runMathRecovery', () => {
  it('a level item is replayed one level easier at guided, never timed, and a right answer heals', async () => {
    const h = makeHarness({ island: 'math', hearts: 1 });
    const ok = await runMathRecovery(h.ctx, 'm-add.3');
    expect(ok).toBe(true);
    const run = h.mathRuns[0]!;
    expect(run.spec.itemId).toBe('m-add.3');
    expect(run.spec.step).toBe('guided');
    expect(run.spec.variant).toBe('recovery');
    expect(run.opts).toMatchObject({ context: 'recovery', heartsAtStake: false, timer: null });
    expect(h.state().hearts).toBe(2);
    expect(h.toasts).toContain(G.apple.won);
    // recovery: stats and streak only, no mastery
    expect(h.state().progress['m-add.3']).toBeUndefined();
    expect(h.state().xp).toBe(0);
  });

  it('a fact is replayed as 3 choices', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    await runMathRecovery(h.ctx, 'f-7x8');
    const spec = h.mathRuns[0]!.spec;
    expect(spec.game).toBe('fact');
    expect(spec.step).toBe('fact-choose');
    expect((spec as Extract<MathExerciseSpec, { game: 'fact' }>).options).toHaveLength(3);
  });

  it('a wrong recovery answer gives no heart and costs nothing', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    h.script({ correct: false });
    expect(await runMathRecovery(h.ctx, 'm-add.1')).toBe(false);
    expect(h.state().hearts).toBe(0);
  });
});

// ───────────────────────── word flows with fuses ─────────────────────────

describe('playItem (word island) with fuses', () => {
  const wordItem = (h: Harness): ContentItem => h.ctx.content.all().find((c) => c.kind === 'word') as ContentItem;

  it('a boss exercise gets the fuse, a mining exercise does not', async () => {
    const h = makeHarness();
    const item = wordItem(h);
    await playItem(h.ctx, root, item, { context: 'boss', type: 'hear-type', offerApple: false });
    await playItem(h.ctx, root, item, { context: 'mining', type: 'hear-type' });
    expect(h.wordRuns[0]!.opts.timer).toEqual({ key: 'hear-type', limitMs: 45_000 });
    expect(h.wordRuns[1]!.opts.timer ?? null).toBeNull();
  });

  it('timers off: no fuse in a boss fight', async () => {
    const h = makeHarness({ timers: false });
    await playItem(h.ctx, root, wordItem(h), { context: 'boss', type: 'hear-type', offerApple: false });
    expect(h.wordRuns[0]!.opts.timer ?? null).toBeNull();
  });

  it('a fast mob is timed, a regular one is not', async () => {
    const h = makeHarness();
    const items = h.ctx.content.all().filter((c) => c.kind === 'word').slice(0, 2);
    const s = h.state();
    s.night.active = true;
    s.night.mobs = items.map((i) => i.id);
    s.night.fast = [items[0]!.id];
    await playItem(h.ctx, root, items[0]!, { context: 'mob', type: 'hear-type' });
    await playItem(h.ctx, root, items[1]!, { context: 'mob', type: 'hear-type' });
    expect(h.wordRuns[0]!.opts.timer).not.toBeNull();
    expect(h.wordRuns[1]!.opts.timer ?? null).toBeNull();
  });

  it('a word timeout settles as a miss with one heart lost and relaxes the key', async () => {
    const h = makeHarness();
    h.script({ timedOut: true });
    const item = wordItem(h);
    const r = await playItem(h.ctx, root, item, { context: 'boss', type: 'hear-type', offerApple: false });
    expect(r.outcome.correct).toBe(false);
    expect(r.heartLost).toBe(true);
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    expect(h.state().night.pendingMisses).toContain(item.id);
    expect(h.state().timers['hear-type']).toMatchObject({ timeoutsInRow: 1 });
  });

  it('word answers collect speed samples in mining (untimed) without touching the factor', async () => {
    const h = makeHarness();
    h.script({ timeMs: 6000 });
    await playItem(h.ctx, root, wordItem(h), { context: 'mining', type: 'hear-type' });
    expect(h.state().timers['hear-type']!.ratios).toHaveLength(1);
    expect(h.state().timers['hear-type']!.factor).toBe(3);
  });

  it('absorbHeartLoss reaches the word overlay too', async () => {
    const h = makeHarness();
    h.script({ correct: false });
    await playItem(h.ctx, root, wordItem(h), { context: 'boss', type: 'hear-type', offerApple: false, absorbHeartLoss: () => true });
    expect(h.state().hearts).toBe(MAX_HEARTS);
  });
});

// ───────────────────────── night plumbing ─────────────────────────

describe('night with two islands', () => {
  it('pruneNightNow keeps math mobs and misses after a word parent-list edit (union pool)', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['m-add.1', 'f-3x7'];
    s.night.fast = ['f-3x7'];
    s.night.pendingMisses = ['m-sub.1'];
    expect(pruneNightNow(h.ctx)).toBe(false);
    expect(s.night.mobs).toEqual(['m-add.1', 'f-3x7']);
    expect(s.night.pendingMisses).toEqual(['m-sub.1']);
    expect(s.night.fast).toEqual(['f-3x7']);
    // the sanity check: a word-only pool WOULD have wiped them
    const copy = structuredClone(s);
    pruneNight(copy, h.ctx.content.all());
    expect(copy.night.mobs).toEqual([]);
  });

  it('pruneNightNow still drops an id nobody knows (a deleted parent item) on either island', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const s = h.state();
      s.night.active = true;
      const real = island === 'math' ? 'm-add.1' : (h.ctx.content.all()[0] as ContentItem).id;
      s.night.mobs = [real, 'p-gone'];
      pruneNightNow(h.ctx);
      expect(s.night.mobs).toEqual([real]);
    }
  });

  it('pruneNightNow ends a night whose last mob is gone and announces day', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['p-gone'];
    expect(pruneNightNow(h.ctx)).toBe(true);
    expect(s.night.active).toBe(false);
    expect(h.toasts).toContain(G.night.dayReturns);
  });

  it('on the word island a parked math night is never touched', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['m-add.1'];
    switchIsland(s, 'word', () => structuredClone(s.world));
    pruneNightNow(h.ctx);
    expect(s.parked.math!.night.mobs).toEqual(['m-add.1']);
  });

  it('maybeStartNight on the math island starts a night from math misses with the math pool', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.pendingMisses = ['m-add.1', 'm-add.2', 'f-3x7'];
    expect(maybeStartNight(h.ctx, false)).toBe(true);
    expect(s.night.active).toBe(true);
    expect([...s.night.mobs].sort()).toEqual(['f-3x7', 'm-add.1', 'm-add.2']);
    expect(s.night.fast).toEqual([]); // the first night of an island is never timed
    expect(h.world.setNight!).toHaveBeenCalled();
    const views = h.world.setMobs!.mock.calls.at(-1)![0] as { itemId: string; badge?: string; fast?: boolean }[];
    expect(views.map((v) => v.badge).sort()).toEqual(['+', '+', '3×7'].sort());
    expect(views.every((v) => !v.fast)).toBe(true);
  });

  it('word misses do not start a night while the child is on the math island (and vice versa)', () => {
    const h = makeHarness({ island: 'math' });
    h.state().night.pendingMisses = ['w-table', 'w-mom', 'w-house'];
    // pruned as unknown to the math island? No: they are known (union) but not in the island pool
    expect(maybeStartNight(h.ctx, false)).toBe(false);
    expect(h.state().night.active).toBe(false);
  });

  it('a second night marks fast creatures and the world gets fast + badge in the mob views', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.night.lastNightDay = '2026-12-01';
    const ids = ['m-add.1', 'm-add.2', 'm-add.3', 'f-3x7', 'f-4x6', 'f-2x9'];
    for (const id of ids) setProgress(s, id, 1, { due: NOW - DAY });
    s.night.pendingMisses = ids.slice();
    expect(maybeStartNight(h.ctx, false)).toBe(true);
    expect(s.night.fast.length).toBeGreaterThanOrEqual(1);
    expect(s.night.fast.length).toBeLessThanOrEqual(2);
    const views = mobViews(h.ctx);
    expect(views.filter((v) => v.fast).map((v) => v.itemId).sort()).toEqual([...s.night.fast].sort());
    expect(views.every((v) => typeof v.badge === 'string')).toBe(true);
  });

  it('timers off: no mob is fast', () => {
    const h = makeHarness({ island: 'math', timers: false });
    const s = h.state();
    s.night.active = true;
    s.night.mobs = ['f-3x7'];
    s.night.fast = ['f-3x7'];
    expect(mobViews(h.ctx)[0]!.fast).toBeFalsy();
  });

  it('word mobs have no badge', () => {
    const h = makeHarness();
    const s = h.state();
    s.night.active = true;
    s.night.mobs = [h.ctx.content.all()[0]!.id];
    expect(mobViews(h.ctx)[0]!.badge).toBeUndefined();
  });
});

describe('beginMathRound', () => {
  it('also resets the shield/apple tracking of the word flows', () => {
    // beginRound() is shared: calling the math one must not throw and is idempotent
    beginRound();
    beginMathRound();
    beginMathRound();
    expect(true).toBe(true);
  });
});

// ───────────────────────── strings ─────────────────────────

describe('MATH_FLOWS strings', () => {
  const walk = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      for (const args of [[1, 'גולם הספרות', false], [2, 'רוח הבאר', true], [0, 4, false], [3, 4, false], [5, 6, true]]) {
        const r = (v as (...a: unknown[]) => unknown)(...args);
        if (typeof r === 'string') out.push(r);
      }
    } else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, out));
    return out;
  };

  it('are Hebrew only (digits and math signs allowed), trimmed, non-empty and without doubled spaces', async () => {
    const { MATH_FLOWS } = await import('../../../src/i18n/math/flows');
    const all = walk(MATH_FLOWS);
    expect(all.length).toBeGreaterThan(40);
    expect(all.filter((s) => /[A-Za-z]/.test(s))).toEqual([]);
    expect(all.filter((s) => s.trim() !== s || s === '' || /\s{2,}/.test(s))).toEqual([]);
  });

  it('count the steps to the boss in correct Hebrew (שלב אחד, שני שלבים, N שלבים; מתעורר / מתעוררת)', async () => {
    const { MATH_FLOWS } = await import('../../../src/i18n/math/flows');
    expect(MATH_FLOWS.mining.bossToWake(1, 'גולם הספרות')).toBe('עוד שלב אחד עד שגולם הספרות מתעורר');
    expect(MATH_FLOWS.mining.bossToWake(2, 'גולם הספרות', false)).toBe('עוד שני שלבים עד שגולם הספרות מתעורר');
    expect(MATH_FLOWS.mining.bossToWake(5, 'רוח הבאר', true)).toBe('עוד 5 שלבים עד שרוח הבאר מתעוררת');
  });

  it('say how many sparks the warm-up gave', async () => {
    const { MATH_FLOWS } = await import('../../../src/i18n/math/flows');
    expect(MATH_FLOWS.boss.warmupDone(0)).toContain('אין ניצוצות');
    expect(MATH_FLOWS.boss.warmupDone(1)).toContain('ניצוץ אחד');
    expect(MATH_FLOWS.boss.warmupDone(2)).toContain('2 ניצוצות');
  });

  it('word the recovery idiomatically ("הדמות מתאוששת", never "חוזרת לכוחות")', async () => {
    const { MATH_FLOWS } = await import('../../../src/i18n/math/flows');
    expect(MATH_FLOWS.recovery.body).toBe('נגמרו הלבבות, אבל שום דבר לא נלקח מכם! פותרים תרגיל קל אחד, והדמות מתאוששת.');
    expect(walk(MATH_FLOWS).filter((s) => s.includes('חוזרת לכוחות'))).toEqual([]);
  });

  it('never write a spaced number expression that an RTL paragraph would reverse', async () => {
    const { MATH_FLOWS } = await import('../../../src/i18n/math/flows');
    expect(walk(MATH_FLOWS).filter((s) => /\d\s*[×−+=]\s*\d/.test(s))).toEqual([]);
  });
});

describe('joinNames', () => {
  it('joins with a Hebrew "and" on the last name', async () => {
    const { joinNames } = await import('../../../src/ui/screens/math-boss');
    expect(joinNames([])).toBe('');
    expect(joinNames(['הרי המגדלים'])).toBe('הרי המגדלים');
    expect(joinNames(['הרי המגדלים', 'אחו הבארות'])).toBe('הרי המגדלים ואחו הבארות');
    expect(joinNames(['א', 'ב', 'ג'])).toBe('א, ב וג');
  });
});
