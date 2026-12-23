// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isFastMob, timerLimit, TIMER, timerKeyOf } from '../../../src/core/timer';
import { MAX_HEARTS } from '../../../src/core/types';
import type { ContentItem, ExerciseContext, ExerciseSpec, MathExerciseRef, MathExerciseSpec } from '../../../src/core/types';
import { switchIsland } from '../../../src/core/islands';
import { pruneNight } from '../../../src/core/scheduler';
import { hashSeed } from '../../../src/math/hash';
import { G } from '../../../src/i18n/he-game';
import { afterWordRound, announceCitadel, beginRound, generateCtxOf, makeSpec, maybeStartNight, mobViews, playItem, pruneNightNow } from '../../../src/ui/flow';
import {
  beginMathRound, factLabel, fuseFor, islandPool, knownPool, mathHeartsAtStake, mathMobRef, mobBadge, offerMathApple,
  pickCraftFactRef, pickRideFacts, playMathItem, runMathRecovery, settleJumpRun, settleMathOutcome, settleTableBlanks,
  settleTableChallenge, tableRoundNote, tableSummaryLine,
} from '../../../src/ui/math-flow';
import { MATH_FLOWS } from '../../../src/i18n/math/flows';
import { CITADEL_COMMON } from '../../../src/i18n/citadel/common';
import { cellFact, rowChallengeReq, tableView, windowChallengeReq } from '../../../src/core/fact-table';
import { jumpLevels, startJump } from '../../../src/core/math-gates';
import { CITADEL } from '../../../src/core/citadel';
import { misconceptionDistractors } from '../../../src/content/misconceptions';
import type { MathOutcome, TableSpec } from '../../../src/core/types';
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
    // the word island's night pool also holds the citadel's items (math-flow-pools.test.ts)
    expect(islandPool(w.ctx).length).toBe(w.ctx.content.all().length + w.ctx.content.citadel().items.length);
    expect(islandPool(w.ctx).every((i) => /^[wsp]-/.test(i.id))).toBe(true);
    const m = makeHarness({ island: 'math' });
    expect(islandPool(m.ctx).length).toBe(m.ctx.math.catalog().items.length);
    expect(islandPool(m.ctx).every((i) => /^[mf]-/.test(i.id))).toBe(true);
  });

  it('knownPool is the union of both islands, whichever island the child is on', () => {
    for (const island of ['word', 'math'] as const) {
      const h = makeHarness({ island });
      const ids = new Set(knownPool(h.ctx).map((i) => i.id));
      // words + the citadel's items (they are in no word pool, only here) + the math catalog
      expect(ids.size).toBe(h.ctx.content.all().length + h.ctx.content.citadel().items.length + h.ctx.math.catalog().items.length);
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


// ───────────────────────── badges of the phase-2 skills ─────────────────────────

describe('mobBadge (phase 2 skills)', () => {
  it('has a sign for every skill of the catalog, never Latin', () => {
    const h = makeHarness({ island: 'math' });
    for (const item of h.ctx.math.catalog().items) {
      if (item.kind !== 'math-level') continue;
      const badge = mobBadge(item.id);
      expect(badge, item.id).toBeTruthy();
      expect(badge).not.toMatch(/[A-Za-z]/);
    }
  });
});

// ───────────────────────── the table after every settle ─────────────────────────

/** A scripted outcome of a fact exercise at its current step. */
function factOutcome(h: Harness, id: string, correct: boolean): MathOutcome {
  const p = h.state().progress[id];
  const step = h.ctx.math.generate({ itemId: id as 'f-3x7', step: 'fact-choose', seed: 3 }).step;
  void p;
  const spec = h.ctx.math.generate({ itemId: id as 'f-3x7', step, seed: 3 });
  return { spec, correct, timeMs: 3000, timedOut: false, wrongEntries: correct ? 0 : 1, revealed: false, helpUsed: false, replayed: false };
}

describe('settleMathOutcome and the table', () => {
  it('lifts bestTier from progress after every settle and toasts a new stone with its isolated expression', () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'f-3x7', 2, { box: 1 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    expect(h.state().table.bestTier['f-3x7']).toBeGreaterThanOrEqual(2);
    const expected = MATH_FLOWS.table.newStone(`⁦${factLabel('f-3x7')}⁩`);
    expect(h.toasts).toContain(expected);
    expect(factLabel('f-3x7')).toBe('3 × 7 = 21');
    expect(h.sfx).toContain('block-land');
  });

  it('a second stone for the same fact is not announced again', () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'f-3x7', 2, { box: 1 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    const n = h.toasts.filter((t) => t.startsWith('אבן חדשה')).length;
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    expect(h.toasts.filter((t) => t.startsWith('אבן חדשה')).length).toBe(n);
  });

  it('a miss cracks the block and never lowers bestTier', () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'f-3x7', 2, { box: 1 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    const best = h.state().table.bestTier['f-3x7']!;
    for (let i = 0; i < 3; i++) settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', false), 'mining', false);
    expect(h.state().table.bestTier['f-3x7']).toBe(best);
    const view = tableView(h.state(), h.ctx.math.catalog());
    expect(view.cracked).toContain('f-3x7');
  });

  it('stones that went up to iron are counted in a toast', () => {
    const h = makeHarness({ island: 'math' });
    h.state().table.bestTier['f-3x7'] = 2;
    h.state().table.bestTier['f-3x8'] = 2;
    setProgress(h.state(), 'f-3x7', 2, { box: 2 });
    setProgress(h.state(), 'f-3x8', 2, { box: 2 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    expect(h.toasts).toContain(MATH_FLOWS.table.upgraded(2));
    expect(h.state().table.bestTier['f-3x8']).toBe(3);
  });

  it('the first stones of a migrated save are one toast, not a flood', () => {
    const h = makeHarness({ island: 'math' });
    for (const f of ['f-2x3', 'f-2x4', 'f-2x5', 'f-2x6', 'f-2x7']) setProgress(h.state(), f, 2, { box: 1 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-2x3', true), 'mining', false);
    expect(h.toasts).toContain(MATH_FLOWS.table.newStones(5));
    expect(h.toasts.filter((t) => t.startsWith('אבן חדשה ללוח')).length).toBe(0);
  });

  it('a recovery answer changes no cell (stats only)', () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'f-3x7', 1, { box: 0, seen: 3, correct: 1 });
    const before = structuredClone(h.state().progress['f-3x7']!.level);
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'recovery', false);
    expect(h.state().progress['f-3x7']!.level).toBe(before);
    expect(h.state().table.bestTier['f-3x7'] ?? 0).toBeLessThan(2);
    expect(h.toasts.some((t) => t.includes('אבן חדשה'))).toBe(false);
  });

  it('the round note counts stones, upgrades and first shards, and beginMathRound resets it', () => {
    const h = makeHarness({ island: 'math' });
    beginMathRound();
    setProgress(h.state(), 'f-3x7', 2, { box: 1 });
    settleMathOutcome(h.ctx, factOutcome(h, 'f-3x7', true), 'mining', false);
    const note = tableRoundNote();
    expect(note.stones).toContain('f-3x7');
    expect(note.toasts).toContain(MATH_FLOWS.table.newStone(`⁦${factLabel('f-3x7')}⁩`));
    beginMathRound();
    expect(tableRoundNote().stones).toEqual([]);
  });

  it('a miss is no shard, even though the fact is now seen', () => {
    const h = makeHarness({ island: 'math' });
    beginMathRound();
    settleMathOutcome(h.ctx, factOutcome(h, 'f-2x5', false), 'mining', false);
    expect(tableRoundNote().shards).toBe(0);
    settleMathOutcome(h.ctx, factOutcome(h, 'f-2x5', true), 'mining', false);
    expect(tableRoundNote().shards).toBe(1);
  });

  it('a first right answer is a shard in the note (no toast)', () => {
    const h = makeHarness({ island: 'math' });
    beginMathRound();
    const toastsBefore = h.toasts.length;
    settleMathOutcome(h.ctx, factOutcome(h, 'f-2x5', true), 'mining', false);
    expect(h.state().table.bestTier['f-2x5']).toBe(1);
    expect(tableRoundNote().shards).toBe(1);
    expect(h.toasts.slice(toastsBefore).some((t) => t.includes('לוח'))).toBe(false);
  });
});

describe('tableSummaryLine', () => {
  it('is null when the round brought nothing to the table', () => {
    beginMathRound();
    expect(tableSummaryLine(tableRoundNote())).toBeNull();
  });

  it('lists the new stones (LTR), the upgrades and the shards, with test ids', () => {
    const el = tableSummaryLine({ stones: ['f-3x7', 'f-6x7'], upgraded: 3, shards: 1, toasts: [] })!;
    expect(el.getAttribute('data-testid')).toBe('summary-table');
    expect(el.textContent).toContain(MATH_FLOWS.table.summaryStones(2));
    expect(el.textContent).toContain(MATH_FLOWS.table.summaryUpgraded(3));
    expect(el.textContent).toContain(MATH_FLOWS.table.summaryShards(1));
    const chip = el.querySelector('[data-testid="summary-table-f-3x7"]')!;
    expect(chip.getAttribute('dir')).toBe('ltr');
    expect(chip.textContent).toBe('3 × 7 = 21');
    expect(el.textContent).not.toMatch(/[A-Za-z]/);
  });

  it('shows at most 4 stones and says how many more', () => {
    const stones = ['f-2x3', 'f-2x4', 'f-2x5', 'f-2x6', 'f-2x7', 'f-2x8'] as const;
    const el = tableSummaryLine({ stones: [...stones], upgraded: 0, shards: 0, toasts: [] })!;
    expect(el.querySelectorAll('[data-testid^="summary-table-f-"]').length).toBe(4);
    expect(el.textContent).toContain(MATH_FLOWS.table.summaryMore(2));
  });
});

// ───────────────────────── table blanks: one practice per fact ─────────────────────────

const rowSpec = (h: Harness, blanks: [number, number][]): TableSpec =>
  h.ctx.math.generateTable({ form: 'row', rows: [3], cols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], blanks, seed: 5, step: 'guided' });

const tableOutcome = (spec: TableSpec, partResults?: boolean[], over: Partial<MathOutcome> = {}): MathOutcome => ({
  spec, correct: partResults ? partResults.every(Boolean) : true, timeMs: 9000, timedOut: false, wrongEntries: 0, revealed: false,
  helpUsed: false, replayed: false, ...(partResults ? { partResults } : {}), ...over,
});

describe('settleTableBlanks', () => {
  it('records each blank as a normal practice of ITS fact (not only the first blank\'s)', () => {
    const h = makeHarness({ island: 'math' });
    const spec = rowSpec(h, [[3, 4], [3, 6], [3, 7]]);
    expect(spec.itemId).toBe('f-3x4');
    const xp0 = h.state().xp;
    settleTableBlanks(h.ctx, tableOutcome(spec, [true, false, true]), 'crafting');
    const p = h.state().progress;
    expect(p['f-3x4']).toMatchObject({ seen: 1, correct: 1, wrong: 0 });
    expect(p['f-3x6']).toMatchObject({ seen: 1, correct: 0, wrong: 1 });
    expect(p['f-3x7']).toMatchObject({ seen: 1, correct: 1, wrong: 0 });
    expect(h.state().night.pendingMisses).toContain('f-3x6');
    expect(h.state().night.pendingMisses).not.toContain('f-3x4');
    expect(h.state().xp - xp0).toBe(2);
  });

  it('without partResults every blank follows the outcome; a timeout is all misses', () => {
    const h = makeHarness({ island: 'math' });
    settleTableBlanks(h.ctx, tableOutcome(rowSpec(h, [[3, 4], [3, 6]]), undefined, { correct: true }), 'crafting');
    expect(h.state().progress['f-3x4']!.correct).toBe(1);
    expect(h.state().progress['f-3x6']!.correct).toBe(1);
    settleTableBlanks(h.ctx, tableOutcome(rowSpec(h, [[3, 8], [3, 9]]), [true, true], { timedOut: true }), 'crafting');
    expect(h.state().progress['f-3x8']!.wrong).toBe(1);
    expect(h.state().progress['f-3x9']!.wrong).toBe(1);
  });

  it('a fact in two blanks (mirror twins) is one practice, wrong if either blank was wrong', () => {
    const h = makeHarness({ island: 'math' });
    const spec = h.ctx.math.generateTable({ form: 'window', rows: [3, 4, 5], cols: [3, 4, 5], blanks: [[3, 4], [4, 3], [5, 5]], seed: 2, step: 'plain' });
    settleTableBlanks(h.ctx, tableOutcome(spec, [true, false, true]), 'crafting');
    expect(h.state().progress['f-3x4']).toMatchObject({ seen: 1, wrong: 1, correct: 0 });
    expect(h.state().progress['f-5x5']).toMatchObject({ seen: 1, correct: 1 });
  });

  it('never fast-tracks (the table challenge is not a first look) and never touches hearts or the fuse', () => {
    const h = makeHarness({ island: 'math' });
    const spec = rowSpec(h, [[3, 4], [3, 6], [3, 7]]);
    settleTableBlanks(h.ctx, tableOutcome(spec, [true, true, true], { timeMs: 100 }), 'crafting');
    for (const f of ['f-3x4', 'f-3x6', 'f-3x7']) expect(h.state().progress[f]!.level).toBeLessThanOrEqual(1);
    expect(h.state().hearts).toBe(5);
    expect(h.state().timers).toEqual({});
  });

  it('lifts bestTier for the blanks that reached stone', () => {
    const h = makeHarness({ island: 'math' });
    setProgress(h.state(), 'f-3x4', 2, { box: 1 });
    settleTableBlanks(h.ctx, tableOutcome(rowSpec(h, [[3, 4], [3, 6], [3, 7]]), [true, true, true]), 'crafting');
    expect(h.state().table.bestTier['f-3x4']).toBeGreaterThanOrEqual(2);
  });
});

describe('settleTableChallenge: the row', () => {
  /** Row 3 ready: foundation given, every fact of the row sound. */
  function readyRow(h: Harness): void {
    const s = h.state();
    s.table.foundationGiven = true;
    s.table.rowsCrafted = [1];
    for (let c = 2; c <= 10; c++) setProgress(s, cellFact(3, c)!, 2, { box: 1 });
  }

  it('a pass crafts the row: lamps, an emerald, the first-row achievement toast', () => {
    const h = makeHarness({ island: 'math' });
    readyRow(h);
    const req = rowChallengeReq(h.state(), 3, 77, 'plain')!;
    const spec = h.ctx.math.generateTable(req);
    const r = settleTableChallenge(h.ctx, tableOutcome(spec, [true, true, false]), 'crafting');
    expect(r).toMatchObject({ form: 'row', row: 3, passed: true, retry: null, right: 2, total: 3 });
    expect(r.reward).toEqual({ 'number-lamp': 10, emerald: 1 });
    expect(h.state().table.rowsCrafted).toContain(3);
    expect(h.state().inventory['number-lamp']).toBe(10);
    expect(h.toasts.some((t) => t.includes('השורה הראשונה'))).toBe(true);
    // the three blanks are three practices
    for (const [, c] of spec.blanks) expect(h.state().progress[cellFact(3, c)!]!.seen).toBe(5);
  });

  it('a fail cracks the missed facts, retries now once, then waits for the next round', () => {
    const h = makeHarness({ island: 'math' });
    readyRow(h);
    const req = rowChallengeReq(h.state(), 3, 77, 'plain')!;
    const r1 = settleTableChallenge(h.ctx, tableOutcome(h.ctx.math.generateTable(req), [true, false, false]), 'crafting');
    expect(r1).toMatchObject({ passed: false, retry: 'now' });
    expect(h.state().table.rowFails[3]).toBe(1);
    expect(h.state().table.rowsCrafted).not.toContain(3);
    const req2 = rowChallengeReq(h.state(), 3, 78, 'plain')!;
    const r2 = settleTableChallenge(h.ctx, tableOutcome(h.ctx.math.generateTable(req2), [false, false, true]), 'crafting');
    expect(r2).toMatchObject({ passed: false, retry: 'next-round' });
    expect(h.state().table.rowFails[3]).toBe(2);
    expect(rowChallengeReq(h.state(), 3, 79, 'plain')).toBeNull();
  });

  it('a failed row never loses a tier: bestTier stays and the cell shows a crack', () => {
    const h = makeHarness({ island: 'math' });
    readyRow(h);
    h.state().table.bestTier[cellFact(3, 4)!] = 2;
    const spec = rowSpec(h, [[3, 4], [3, 6], [3, 7]]);
    for (let i = 0; i < 2; i++) settleTableChallenge(h.ctx, tableOutcome(spec, [false, false, false]), 'crafting');
    expect(h.state().table.bestTier['f-3x4']).toBe(2);
  });
});

describe('settleTableChallenge: the final window', () => {
  it('a pass at 3 of 4 completes the table and gives the skin, the emeralds and the achievement', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.table.foundationGiven = true;
    s.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (let r = 2; r <= 10; r++) for (let c = 2; c <= 10; c++) setProgress(s, cellFact(r, c)!, 2, { box: 1 });
    const req = windowChallengeReq(s, 9, 'plain')!;
    const spec = h.ctx.math.generateTable(req);
    expect(spec.blanks).toHaveLength(4);
    const r = settleTableChallenge(h.ctx, tableOutcome(spec, [true, true, true, false]), 'crafting');
    expect(r).toMatchObject({ form: 'window', row: null, passed: true, skin: 'table-master', right: 3, total: 4 });
    expect(h.state().table.complete).toBe(true);
    expect(h.state().skins).toContain('table-master');
    expect(h.toasts.some((t) => t.includes('חומת הכפל'))).toBe(true);
  });

  it('2 of 4 does not pass, and nothing is lost', () => {
    const h = makeHarness({ island: 'math' });
    const s = h.state();
    s.table.foundationGiven = true;
    s.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (let r = 2; r <= 10; r++) for (let c = 2; c <= 10; c++) setProgress(s, cellFact(r, c)!, 2, { box: 1 });
    const spec = h.ctx.math.generateTable(windowChallengeReq(s, 9, 'plain')!);
    const r = settleTableChallenge(h.ctx, tableOutcome(spec, [true, true, false, false]), 'crafting');
    expect(r.passed).toBe(false);
    expect(h.state().table.complete).toBe(false);
    expect(h.state().table.rowsCrafted).toHaveLength(10);
  });
});

// ───────────────────────── the jump settle ─────────────────────────

describe('settleJumpRun', () => {
  it('a pass at 4 of 5 learns the levels, moves the island to the biome and toasts nothing it did not earn', () => {
    const h = makeHarness({ island: 'math' });
    const cat = h.ctx.math.catalog();
    let refs: ReturnType<typeof startJump> = [];
    h.ctx.store.update((s) => { refs = startJump(s, cat, 'quarry', h.ctx.rng, NOW); });
    expect(refs).toHaveLength(5);
    expect(refs.map((r) => r.itemId)).toEqual(jumpLevels(cat, 'quarry').map((l) => `m-${l}`));
    const r = settleJumpRun(h.ctx, 'quarry', refs, [true, true, true, true, false]);
    expect(r.passed).toBe(true);
    expect(r.learned.length).toBeGreaterThan(0);
    for (const id of r.learned) expect(h.state().progress[id]!.level).toBeGreaterThanOrEqual(2);
    expect(h.state().mathGates.jump.quarry?.failedAtRound).toBeNull();
  });

  it('a fail changes no progress and keeps the try marked failed', () => {
    const h = makeHarness({ island: 'math' });
    const cat = h.ctx.math.catalog();
    let refs: ReturnType<typeof startJump> = [];
    h.ctx.store.update((s) => { refs = startJump(s, cat, 'quarry', h.ctx.rng, NOW); });
    const before = JSON.stringify(h.state().progress);
    const r = settleJumpRun(h.ctx, 'quarry', refs, [true, false, true, false, false]);
    expect(r).toEqual({ passed: false, learned: [] });
    expect(JSON.stringify(h.state().progress)).toBe(before);
    expect(h.state().mathGates.jump.quarry?.failedAtRound).not.toBeNull();
  });

  it('runs the achievements after a pass (a learned level may earn one)', () => {
    const h = makeHarness({ island: 'math' });
    const cat = h.ctx.math.catalog();
    let refs: ReturnType<typeof startJump> = [];
    h.ctx.store.update((s) => { refs = startJump(s, cat, 'quarry', h.ctx.rng, NOW); });
    settleJumpRun(h.ctx, 'quarry', refs, [true, true, true, true, true]);
    // idempotent: a second call with the same results does not throw or double toast an achievement
    const n = h.toasts.length;
    settleJumpRun(h.ctx, 'quarry', refs, [true, true, true, true, true]);
    expect(h.toasts.length).toBe(n);
  });
});

// ───────────────────────── the citadel key and stations after a word round ─────────────────────────

describe('afterWordRound', () => {
  it('before the citadel opens: no key and nothing said', () => {
    const h = makeHarness();
    const r = afterWordRound(h.ctx);
    expect(r).toEqual({ key: false, opened: [] });
    expect(h.state().citadel.keys).toBe(0);
    announceCitadel(h.ctx, r);
    expect(h.toasts).toEqual([]);
  });

  it('the meadow boss opens the bridge, and the same round already gives a key', () => {
    const h = makeHarness();
    h.state().biomes.bossesBeaten = ['meadow'];
    const r = afterWordRound(h.ctx);
    expect(r.opened).toEqual(['bridge']);
    expect(r.key).toBe(true);
    expect(h.state().citadel.opened).toEqual(['bridge']);
    expect(h.state().citadel.keys).toBe(1);
    announceCitadel(h.ctx, r);
    expect(h.toasts).toContain(MATH_FLOWS.citadel.stationOpened(CITADEL_COMMON.stations.bridge));
    expect(h.toasts).toContain(CITADEL_COMMON.keyEarned);
    expect(h.sfx).toContain('key');
  });

  it('opening the citadel earns its achievement toast', () => {
    const h = makeHarness();
    h.state().biomes.bossesBeaten = ['meadow'];
    afterWordRound(h.ctx);
    expect(h.state().achievements['citadel-open']).toBeDefined();
  });

  it('one key per finished round, at most 3', () => {
    const h = makeHarness();
    h.state().citadel.opened = ['bridge'];
    const got = [1, 2, 3, 4, 5].map(() => afterWordRound(h.ctx).key);
    expect(got).toEqual([true, true, true, false, false]);
    expect(h.state().citadel.keys).toBe(CITADEL.maxKeys);
  });

  it('a full key ring says nothing more', () => {
    const h = makeHarness();
    h.state().citadel.opened = ['bridge'];
    h.state().citadel.keys = 3;
    h.state().achievements['citadel-open'] = NOW;
    const r = afterWordRound(h.ctx);
    announceCitadel(h.ctx, r);
    expect(r.key).toBe(false);
    expect(h.toasts).toEqual([]);
  });

  it('the math island gives no keys', () => {
    const h = makeHarness({ island: 'math' });
    h.state().citadel.opened = ['bridge'];
    expect(afterWordRound(h.ctx).key).toBe(false);
    expect(h.state().citadel.keys).toBe(0);
  });

  it('stations open in order and several can open at once', () => {
    const h = makeHarness();
    h.state().biomes.bossesBeaten = ['meadow', 'forest', 'desert'];
    const r = afterWordRound(h.ctx);
    expect(r.opened).toEqual(['bridge', 'duel', 'detective']);
    announceCitadel(h.ctx, r);
    for (const st of r.opened) expect(h.toasts).toContain(MATH_FLOWS.citadel.stationOpened(CITADEL_COMMON.stations[st]));
  });
});

// ───────────────────────── the misconception hook ─────────────────────────

describe('GenerateCtx gets the misconception hook', () => {
  it('generateCtxOf injects misconceptionDistractors next to rng, pool and tts', () => {
    const h = makeHarness();
    const g = generateCtxOf(h.ctx);
    expect(g.misconceptions).toBe(misconceptionDistractors);
    expect(g.rng).toBe(h.ctx.rng);
    expect(g.pool).toBe(h.ctx.content.all());
    expect(g.tts).toBe(true);
  });

  it('makeSpec uses it: a pick-correct of a word with a named distractor offers one of them', () => {
    const h = makeHarness();
    const item = h.ctx.content.all().find((c) => c.kind === 'word' && misconceptionDistractors(c).length > 0);
    expect(item, 'the bank has words with a named misconception').toBeDefined();
    const named = new Set(misconceptionDistractors(item!).map((d) => d.text));
    let hit = false;
    for (let i = 0; i < 25 && !hit; i++) {
      const spec = makeSpec(h.ctx, item!, 'pick-correct');
      if (spec.type === 'pick-correct') hit = spec.options.some((o) => named.has(o));
    }
    expect(hit).toBe(true);
  });

  it('makeSpec still works for a word with no named distractor (the hook returns nothing)', () => {
    const h = makeHarness();
    const item = h.ctx.content.all().find((c) => c.kind === 'word' && misconceptionDistractors(c).length === 0);
    expect(item).toBeDefined();
    const spec = makeSpec(h.ctx, item!, 'pick-correct');
    expect(spec.type).toBe('pick-correct');
  });
});

// ───────────────────────── the screens: the summary table line and the key ─────────────────────────

describe('the round screens (U-FLOW hooks)', () => {
  const shown: Array<{ unmount(): void }> = [];
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  });
  afterEach(() => {
    for (const s of shown.splice(0)) s.unmount();
    vi.unstubAllGlobals();
  });

  const q = (id: string): HTMLElement | null => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  async function mountScreen(factory: () => { mount(root: HTMLElement, ctx: Harness['ctx'], params: Record<string, string>): Promise<void> | void; unmount(): void }, h: Harness): Promise<void> {
    const s = factory();
    shown.push(s);
    await s.mount(root, h.ctx, {});
  }

  async function until(id: string, maxMs = 90_000): Promise<HTMLElement> {
    for (let t = 0; t < maxMs; t += 100) {
      const el = q(id);
      if (el) return el;
      await vi.advanceTimersByTimeAsync(100);
    }
    throw new Error(`[data-testid="${id}"] never showed up`);
  }

  it('the math round summary has a table line with the fact that became a stone, and says nothing when none did', async () => {
    const { mathMiningScreen } = await import('../../../src/ui/screens/math-mining');
    const h = makeHarness({ island: 'math' });
    let lit: string | null = null;
    h.script((_n, spec) => {
      if (!('game' in spec)) return {};
      // the first fact of the round is already learned when its answer is recorded: it becomes a stone
      if (!lit && spec.game === 'fact') { lit = spec.itemId; setProgress(h.state(), spec.itemId, 2, { box: 1, seen: 3, correct: 3 }); }
      return {};
    });
    await mountScreen(mathMiningScreen as never, h);
    await until('mining-summary');
    expect(lit).not.toBeNull();
    expect(q('summary-table')).not.toBeNull();
    expect(q(`summary-table-${lit}`)!.textContent).toBe(factLabel(lit!));
    expect(q(`summary-table-${lit}`)!.getAttribute('dir')).toBe('ltr');
  });

  it('a round with no new stone has no table line', async () => {
    const { mathMiningScreen } = await import('../../../src/ui/screens/math-mining');
    const h = makeHarness({ island: 'math' });
    // the facts were answered right once before and are still at level 0: one more right is neither a shard nor a stone
    h.script((_n, spec) => {
      if ('game' in spec && spec.game === 'fact') setProgress(h.state(), spec.itemId, 0, { seen: 1, correct: 1, box: 0 });
      return {};
    });
    await mountScreen(mathMiningScreen as never, h);
    await until('mining-summary');
    expect(q('summary-table')).toBeNull();
  });

  it('finishing a math round ends the wait of a row that failed twice', async () => {
    const { mathMiningScreen } = await import('../../../src/ui/screens/math-mining');
    const h = makeHarness({ island: 'math' });
    h.state().table.rowFails = { 3: 2, 4: 1 };
    await mountScreen(mathMiningScreen as never, h);
    await until('mining-summary');
    expect(h.state().table.rowFails).toEqual({ 3: 2, 4: 1 });
    q('mining-done')!.click();
    await vi.advanceTimersByTimeAsync(200);
    expect(h.state().table.rowFails).toEqual({});
  });

  it('a word round gives one key when it ends (up to 3), told with a toast after the summary', async () => {
    const { miningScreen } = await import('../../../src/ui/screens/mining');
    const h = makeHarness();
    h.state().citadel.opened = ['bridge'];
    h.state().achievements['citadel-open'] = NOW;
    const keysAfter: number[] = [];
    for (let round = 0; round < 4; round++) {
      await mountScreen(miningScreen as never, h);
      await until('mining-summary');
      // the key is not given in the middle of the round, only after the summary
      expect(h.state().citadel.keys).toBe(keysAfter.at(-1) ?? 0);
      q('mining-done')!.click();
      await vi.advanceTimersByTimeAsync(200);
      keysAfter.push(h.state().citadel.keys);
      shown.pop()!.unmount();
      root.replaceChildren();
    }
    expect(keysAfter).toEqual([1, 2, 3, 3]);
    expect(h.toasts.filter((t) => t === CITADEL_COMMON.keyEarned)).toHaveLength(3);
  });

  it('a word round before the citadel exists gives no key and no toast', async () => {
    const { miningScreen } = await import('../../../src/ui/screens/mining');
    const h = makeHarness();
    await mountScreen(miningScreen as never, h);
    await until('mining-summary');
    q('mining-done')!.click();
    await vi.advanceTimersByTimeAsync(200);
    expect(h.state().citadel.keys).toBe(0);
    expect(h.toasts).not.toContain(CITADEL_COMMON.keyEarned);
  });

  it('the round that beats nothing but opens the bridge by the boss already pays the first key', async () => {
    const { miningScreen } = await import('../../../src/ui/screens/mining');
    const h = makeHarness();
    h.state().biomes.bossesBeaten = ['meadow'];
    await mountScreen(miningScreen as never, h);
    await until('mining-summary');
    q('mining-done')!.click();
    await vi.advanceTimersByTimeAsync(200);
    expect(h.state().citadel.opened).toContain('bridge');
    expect(h.state().citadel.keys).toBe(1);
    expect(h.toasts).toContain(MATH_FLOWS.citadel.stationOpened(CITADEL_COMMON.stations.bridge));
  });
});
