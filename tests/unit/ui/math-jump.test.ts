// @vitest-environment happy-dom
/**
 * U-GATES: the diamond-pickaxe jump challenge screen (math-jump) and the rematch variant of the math boss
 * (math-boss with params.rematch = the biome): gold trim, the "הגדול/ה" name, the rematch plan and winRematch.
 * The overlay (runMath) is the scripted one of math-harness; everything else is real (store, core, math registry).
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen, ScreenFactory } from '../../../src/app/contracts';
import { islandOf } from '../../../src/core/islands';
import { jumpLevels, newLevels } from '../../../src/core/math-gates';
import { mathBossReady } from '../../../src/core/math-progression';
import { MAX_HEARTS } from '../../../src/core/types';
import type { MathBiomeId, MathExerciseSpec, SaveState } from '../../../src/core/types';
import { BOSS_FEMININE, BOSS_NAMES, G } from '../../../src/i18n/he-game';
import { MATH_COMMON } from '../../../src/i18n/math/common';
import { MATH_GATES as T } from '../../../src/i18n/math/gates';
import { BOSS_BY_BIOME } from '../../../src/ui/flow';
import { mathBossScreen } from '../../../src/ui/screens/math-boss';
import { jumpBlockReason, mathJumpScreen } from '../../../src/ui/screens/math-jump';
import type { JumpBlock } from '../../../src/ui/screens/math-jump';
import { resetCartRide } from '../../../src/ui/screens/math/cart';
import { session } from '../../../src/ui/session';
import { DAY, makeHarness, NOW, setProgress } from './math-harness';
import type { Harness } from './math-harness';

let root: HTMLElement;
const mounted: Screen[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
  root = document.createElement('div');
  document.body.appendChild(root);
  session.bossFight = null;
  resetCartRide();
});
afterEach(() => {
  for (const s of mounted.splice(0)) s.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const q = <E extends HTMLElement = HTMLElement>(id: string): E | null => root.querySelector<E>(`[data-testid="${id}"]`);
const click = (id: string): void => {
  const el = q(id);
  if (!el) throw new Error(`no [data-testid="${id}"]`);
  el.click();
};
async function mount(factory: ScreenFactory, h: Harness, params: Record<string, string> = {}): Promise<Screen> {
  const s = factory();
  mounted.push(s);
  await s.mount(root, h.ctx, params);
  return s;
}
async function until(id: string, maxMs = 60_000): Promise<HTMLElement> {
  for (let t = 0; t < maxMs; t += 100) {
    const el = q(id);
    if (el) return el;
    await vi.advanceTimersByTimeAsync(100);
  }
  throw new Error(`[data-testid="${id}"] never showed up`);
}
const settle = (ms = 600) => vi.advanceTimersByTimeAsync(ms);

/** A math island with `biome` unlocked and every earlier biome beaten (the valley fork opens towers and wells). */
function atBiome(h: Harness, biome: MathBiomeId): void {
  const s = h.state();
  const beaten: Record<string, MathBiomeId[]> = {
    towers: ['quarry', 'canyon', 'valley'], wells: ['quarry', 'canyon', 'valley'], valley: ['quarry', 'canyon'],
  };
  const done = beaten[biome] ?? ['quarry'];
  s.biomes = { unlocked: [...new Set([...done, biome])], current: biome, bossesBeaten: [...done] };
}

const jumpIds = (h: Harness, biome: MathBiomeId): string[] => jumpLevels(h.ctx.math.catalog(), biome).map((l) => `m-${l}`);
const gates = (h: Harness) => h.state().mathGates;

// ───────────────────────── the jump challenge ─────────────────────────

describe('math jump screen', () => {
  it('shows the card first: title, the target biome, the rule, a go button; no exercise yet', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(q('math-jump-title')!.textContent).toBe(T.jumpTitle);
    expect(q('jump-target')!.textContent).toContain(MATH_COMMON.biomeNames.towers);
    expect(q('jump-intro')!.textContent).toBe(T.jump.intro);
    expect(q<HTMLButtonElement>('jump-go')!.disabled).toBe(false);
    expect(q('jump-fuse-hint')).not.toBeNull();
    expect(q('back')).not.toBeNull();
    expect(h.mathRuns).toHaveLength(0);
    // nothing is marked until the child jumps
    expect(gates(h).jump.towers).toBeUndefined();
  });

  it('under the card a mine shaft shows the 5 steps as ore layers, the hero at the top (review: no blank band)', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    const shaft = q('jump-shaft')!;
    expect(shaft).not.toBeNull();
    expect(shaft.getAttribute('aria-label')).toBe(T.jump.shaftAria(0, 5));
    const layers = [...shaft.querySelectorAll<HTMLElement>('[data-testid="jump-layer"]')];
    expect(layers).toHaveLength(5);
    // deeper is richer: the last layer is the diamond, each layer its own ore
    expect(layers.map((l) => l.dataset.ore)).toEqual(['coal', 'iron', 'gold', 'ruby', 'diamond']);
    expect(layers.every((l) => l.dataset.state === 'todo')).toBe(true);
    expect(shaft.querySelector('[data-testid="jump-hero"]')).not.toBeNull();
    const css = readFileSync('src/ui/screens/math-jump.css', 'utf8');
    expect(css).toMatch(/\.jump-shaft \{[^}]*flex: 1 1 auto/);
    expect(css).toContain('prefers-reduced-motion');
  });

  it('the shaft digs down as the jump goes: right layers break open, a miss stays rock', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    h.script((n) => (n === 1 ? { correct: false } : {}));
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    // the shaft stays on screen while the card is hidden
    expect(q('jump-shaft')!.closest('[hidden]')).toBeNull();
    await until('jump-win');
    const layers = [...q('jump-shaft')!.querySelectorAll<HTMLElement>('[data-testid="jump-layer"]')];
    expect(layers.map((l) => l.dataset.state)).toEqual(['right', 'miss', 'right', 'right', 'right']);
    expect(q('jump-shaft')!.getAttribute('aria-label')).toBe(T.jump.shaftAria(5, 5));
  });

  it('timers off: no fuse hint and no fuse on any exercise', async () => {
    const h = makeHarness({ island: 'math', timers: false });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(q('jump-fuse-hint')).toBeNull();
    click('jump-go');
    await until('jump-win');
    expect(h.mathRuns).toHaveLength(5);
    for (const r of h.mathRuns) expect(r.opts.timer).toBeNull();
  });

  it('PASS 5/5: five solo exercises, hearts not at stake, a banner, every level learned, the boss ready', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-win');
    expect(h.mathRuns).toHaveLength(5);
    const expected = jumpIds(h, 'towers');
    expect(h.mathRuns.map((r) => r.spec.itemId)).toEqual(expected);
    h.mathRuns.forEach((r, i) => {
      expect(r.spec.step).toBe('solo');
      expect(r.opts.heartsAtStake).toBe(false);
      expect(r.opts.progress).toEqual({ index: i, total: 5 });
      expect(r.opts.timer).not.toBeNull();
      expect(r.opts.timer!.limitMs).toBeGreaterThan(0);
    });
    // the banner and the win card
    expect(q('jump-banner')!.textContent).toBe(T.jumped);
    expect(q('jump-win')!.textContent).toContain(T.jump.score(5, 5));
    expect(q('jump-learned')).not.toBeNull();
    expect(q('jump-missed')).toBeNull();
    // progress: every towers level is learned and counts for the boss; the island moved to the biome
    const s = h.state();
    for (const l of h.ctx.math.catalog().biomes.find((b) => b.id === 'towers')!.levels) {
      const p = s.progress[`m-${l}`];
      expect(p?.level).toBeGreaterThanOrEqual(2);
      expect(p?.correct).toBeGreaterThanOrEqual(2);
    }
    expect(s.biomes.current).toBe('towers');
    expect(gates(h).jump.towers?.failedAtRound).toBeNull();
    expect(s.hearts).toBe(MAX_HEARTS);
    expect(mathBossReady(s, h.ctx.math.catalog())).toBe(true);
    // the boss is one tap away
    expect(q('jump-boss')).not.toBeNull();
    click('jump-boss');
    await settle();
    expect(h.went.at(-1)!.id).toBe('math-boss');
  });

  it('PASS 4/5: the missed level keeps its box and is not shown as learned; a note says it returns', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    h.script((n) => ({ correct: n !== 2 }));
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-win');
    expect(q('jump-win')!.textContent).toContain(T.jump.score(4, 5));
    expect(q('jump-missed')!.textContent).toBe(T.jump.missed);
    const missed = h.mathRuns[2]!.spec.itemId;
    const p = h.state().progress[missed]!;
    expect(p.level).toBeGreaterThanOrEqual(2);
    expect(p.correct).toBeGreaterThanOrEqual(2);
    expect(p.box).toBe(0);
    expect(mathBossReady(h.state(), h.ctx.math.catalog())).toBe(true);
    // the miss is the normal kind: it goes to tonight's creatures
    expect(h.state().night.pendingMisses).toContain(missed);
  });

  it('a timeout counts as a miss (3 right + a timeout + a miss fails)', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    h.script((n) => (n === 0 ? { timedOut: true } : n === 1 ? { correct: false } : {}));
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-fail');
    expect(h.state().biomes.current).toBe('towers');
    expect(mathBossReady(h.state(), h.ctx.math.catalog())).toBe(false);
  });

  it('FAIL 3/5: nothing is lost or lifted, the right answers count as normal mastery, the try stays marked', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'wells');
    h.state().biomes.current = 'wells';
    h.state().biomes.unlocked = ['quarry', 'canyon', 'valley', 'towers', 'wells'];
    h.script((n) => ({ correct: n < 3 }));
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-fail');
    expect(h.mathRuns).toHaveLength(5); // all five are played, even after the jump is lost
    expect(q('jump-fail')!.textContent).toContain(T.jump.failBody(3, 5));
    expect(q('jump-banner')).toBeNull();
    const s = h.state();
    expect(s.biomes.current).toBe('wells'); // the island did not move
    expect(mathBossReady(s, h.ctx.math.catalog())).toBe(false);
    // normal mastery: the answered items were seen, but no level was lifted to boss-ready
    const first = s.progress[h.mathRuns[0]!.spec.itemId]!;
    expect(first.seen).toBeGreaterThanOrEqual(1);
    expect(first.correct).toBeLessThan(2);
    expect(gates(h).jump.towers).toEqual({ day: expect.any(String), failedAtRound: 0 });
    expect(s.hearts).toBe(MAX_HEARTS);
    click('jump-done');
    await settle();
    expect(h.went.at(-1)!.id).toBe('map');
  });

  it('after a fail the card says come back tomorrow; after a day and one round it opens again', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    h.script({ correct: false });
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-fail');
    root.innerHTML = '';
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(q('jump-unavailable')!.getAttribute('data-reason')).toBe('today');
    expect(q('jump-unavailable')!.textContent).toBe(T.jump.unavailable.today);
    expect(q('jump-go')).toBeNull();
    // the next day, but no round yet
    const s = h.state();
    s.mathGates.jump.towers = { day: '2026-12-12', failedAtRound: 0 };
    root.innerHTML = '';
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(q('jump-unavailable')!.getAttribute('data-reason')).toBe('afterRound');
    // one finished round later
    islandOf(h.state(), 'math')!.explore.miningRoundsDone = 1;
    root.innerHTML = '';
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(q('jump-go')).not.toBeNull();
  });

  it('a pass leaves the day marked clean: the jump is not offered again today', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await until('jump-win');
    expect(jumpBlockReason(h.state(), h.ctx.math.catalog(), 'towers', NOW)).toBe('ready');
  });

  it('abandoning mid-jump (leaving) counts as a failed try: the card is closed for today', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    const s = await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    s.unmount(); // leaves right after the first exercise was shown
    const n = h.mathRuns.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.mathRuns.length).toBeLessThanOrEqual(n + 1);
    expect(jumpBlockReason(h.state(), h.ctx.math.catalog(), 'towers', NOW)).toBe('today');
  });

  it('does not double start: a second tap on go plays one jump only', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    const go = q<HTMLButtonElement>('jump-go')!;
    go.click();
    go.click();
    await until('jump-win');
    expect(h.mathRuns).toHaveLength(5);
  });

  describe('when the jump cannot start', () => {
    const cases: [JumpBlock, (h: Harness) => void, string][] = [
      ['locked', (h: Harness) => { h.state().biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] }; }, 'towers'],
      ['beaten', (h: Harness) => { atBiome(h, 'towers'); h.state().biomes.bossesBeaten.push('towers'); }, 'towers'],
      ['ready', (h: Harness) => {
        atBiome(h, 'towers');
        for (const l of h.ctx.math.catalog().biomes.find((b) => b.id === 'towers')!.levels) setProgress(h.state(), `m-${l}`, 2);
      }, 'towers'],
      ['today', (h: Harness) => {
        atBiome(h, 'towers');
        h.state().mathGates.jump.towers = { day: '2026-12-13', failedAtRound: 0 };
      }, 'towers'],
      ['unknown', () => undefined, 'nowhere'],
    ];
    it.each(cases)('%s: a line says why, no go button, no exercise', async (reason, setup, biome) => {
      const h = makeHarness({ island: 'math' });
      setup(h);
      await mount(mathJumpScreen, h, { biome });
      expect(q('jump-unavailable')!.getAttribute('data-reason')).toBe(reason);
      expect(q('jump-unavailable')!.textContent).toBe(T.jump.unavailable[reason]);
      expect(q('jump-go')).toBeNull();
      expect(q('back')).not.toBeNull();
      expect(h.mathRuns).toHaveLength(0);
    });
  });

  it('the back button returns to the map', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('back');
    await settle();
    expect(h.went.at(-1)!.id).toBe('map');
  });

  it('a generator that fails does not burn the try', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    const real = h.ctx.math.generate.bind(h.ctx.math);
    let calls = 0;
    (h.ctx.math as { generate: typeof real }).generate = (ref) => {
      calls += 1;
      if (calls === 3) throw new Error('boom');
      return real(ref);
    };
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mount(mathJumpScreen, h, { biome: 'towers' });
    click('jump-go');
    await settle();
    expect(h.mathRuns).toHaveLength(0);
    expect(gates(h).jump.towers).toBeUndefined();
    expect(h.went.at(-1)!.id).toBe('map');
    expect(h.toasts).toContain(G.error);
    err.mockRestore();
  });

  it('has no focusable input and no Latin text on any card', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    expect(root.querySelector('input, textarea, select')).toBeNull();
    expect(root.textContent ?? '').not.toMatch(/[A-Za-z]/);
    click('jump-go');
    await until('jump-win');
    expect(root.querySelector('input, textarea, select')).toBeNull();
    expect(root.textContent ?? '').not.toMatch(/[A-Za-z]/);
    for (const el of root.querySelectorAll('[aria-label]')) expect(el.getAttribute('aria-label')).not.toMatch(/[A-Za-z]/);
  });

  it('gives every interactive element a testid', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    await mount(mathJumpScreen, h, { biome: 'towers' });
    for (const b of root.querySelectorAll('button')) expect(b.getAttribute('data-testid')).toBeTruthy();
  });

  it('the jump levels of the biome are what is played (one per hardest level, easy to hard)', () => {
    const h = makeHarness({ island: 'math' });
    const ids = jumpIds(h, 'towers');
    expect(ids).toHaveLength(5);
    expect(ids.at(-1)).toBe('m-round.4');
  });
});

describe('jumpBlockReason', () => {
  it('is null for an open biome and names the reason otherwise', () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    const cat = h.ctx.math.catalog();
    expect(jumpBlockReason(h.state(), cat, 'towers', NOW)).toBeNull();
    expect(jumpBlockReason(h.state(), cat, 'farm', NOW)).toBe('locked');
    expect(jumpBlockReason(h.state(), cat, 'valley', NOW)).toBe('beaten');
    h.state().mathGates.jump.towers = { day: '2026-12-13', failedAtRound: 3 };
    expect(jumpBlockReason(h.state(), cat, 'towers', NOW)).toBe('today');
    expect(jumpBlockReason(h.state(), cat, 'towers', NOW + DAY)).toBe('afterRound');
  });
});

// ───────────────────────── the awakened (rematch) boss ─────────────────────────

describe('math boss rematch', () => {
  const FACTS = ['f-6x6', 'f-6x7', 'f-6x8', 'f-6x9', 'f-7x7', 'f-7x8'];

  /** The valley boss was beaten in phase 1 and add.7–sub.8 are new: awakened. `learnNew` makes the rematch ready. */
  function awakenedValley(h: Harness, learnNew = true): void {
    const s = h.state();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    for (const l of ['add.6', 'sub.5', 'sub.6']) setProgress(s, `m-${l}`, 2);
    for (const f of FACTS) setProgress(s, f, 2);
    s.mathGates.awakened = ['valley'];
    if (learnNew) for (const l of newLevels(h.ctx.math.catalog(), 'valley')) setProgress(s, `m-${l}`, 2);
  }

  it('the card is the gold, bigger boss: "הגדול" in the name, a gold trim, the reward and the fight rule', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    await mount(mathBossScreen, h, { rematch: 'valley' });
    const kind = BOSS_BY_BIOME.valley;
    expect(q('boss-name')!.textContent).toBe(MATH_COMMON.awakenedBossName(kind as never));
    expect(q('boss-name')!.textContent).toMatch(/הגדול$/);
    expect(q('boss-name')!.textContent).toContain(BOSS_NAMES[kind]);
    expect(q('screen-math-boss')).not.toBeNull();
    expect(q('boss-panel')!.getAttribute('data-rematch')).toBe('valley');
    expect(q('boss-panel')!.classList.contains('boss-rematch')).toBe(true);
    expect(q('rematch-banner')!.textContent).toBe(T.rematch.title);
    expect(q('rematch-reward')!.textContent).toBe(T.rematch.reward);
    expect(q('rematch-fight-note')!.textContent).toBe(T.rematch.fightNote);
    expect(q('req-words')!.textContent).toContain(T.rematch.reqNew(4, 4));
    expect(q('boss-status')!.textContent).toBe(G.boss.ready);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(false);
    expect(q('boss-sleeping')).toBeNull();
  });

  it('a normal boss card has none of the rematch trim', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathBossScreen, h);
    expect(q('boss-panel')!.getAttribute('data-rematch')).toBeNull();
    expect(q('rematch-banner')).toBeNull();
    expect(q('rematch-reward')).toBeNull();
  });

  it('the feminine name agrees (הגדולה) and the win title is feminine too', () => {
    expect(BOSS_FEMININE.has('well-spirit')).toBe(true);
    expect(MATH_COMMON.awakenedBossName('well-spirit')).toBe('רוח הבאר הגדולה');
    expect(T.rematch.winTitle('רוח הבאר הגדולה', true)).toBe('רוח הבאר הגדולה נפלה!');
    expect(T.rematch.winTitle('גולם הספרות הגדול', false)).toBe('גולם הספרות הגדול נפל!');
  });

  it('asleep until the new levels are learned: the card says how many are done', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h, false);
    const fresh = newLevels(h.ctx.math.catalog(), 'valley');
    setProgress(h.state(), `m-${fresh[0]}`, 2);
    await mount(mathBossScreen, h, { rematch: 'valley' });
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(q('boss-sleeping')).not.toBeNull();
    expect(q('req-words')!.getAttribute('data-ok')).toBe('false');
    expect(q('req-words')!.textContent).toContain(T.rematch.reqNew(1, fresh.length));
    expect(q('boss-name')!.textContent).toMatch(/הגדול$/);
  });

  it('a creature waiting, or fewer than 3 hearts, keeps it asleep', async () => {
    const h = makeHarness({ island: 'math', hearts: 2 });
    awakenedValley(h);
    await mount(mathBossScreen, h, { rematch: 'valley' });
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(q('req-hearts')!.getAttribute('data-ok')).toBe('false');
  });

  it('a biome that is not awakened sends the child back (no card to fight)', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    h.state().mathGates.awakened = [];
    await mount(mathBossScreen, h, { rematch: 'valley' });
    await settle();
    expect(h.toasts).toContain(T.rematch.gone);
    expect(h.went.at(-1)!.id).toBe('world');
    expect(q('boss-fight')).toBeNull();
  });

  async function startFight(h: Harness): Promise<void> {
    await mount(mathBossScreen, h, { rematch: 'valley' });
    click('boss-fight');
    await until('fight-go');
    click('fight-go');
  }

  it('the fight: warm-ups, then 6 timed exercises, at least 3 from the new levels; 4 right wins', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    const seenCurrent: string[] = [];
    h.script((_n, _spec) => { seenCurrent.push(h.state().biomes.current); return {}; });
    await startFight(h);
    await until('rematch-win');
    const warm = h.mathRuns.filter((r) => r.opts.context === 'warmup');
    const fight = h.mathRuns.filter((r) => r.opts.context === 'boss');
    expect(warm).toHaveLength(2);
    expect(fight).toHaveLength(4); // stops at the 4th hit
    for (const r of fight) { expect(r.opts.heartsAtStake).toBe(true); expect(r.opts.timer).not.toBeNull(); }
    // the planned 6: re-derive from the plan the screen used (its first 4 run before the win)
    const fresh = new Set(newLevels(h.ctx.math.catalog(), 'valley').map((l) => `m-${l}`));
    const ids = fight.map((r) => r.spec.itemId);
    expect(ids.length).toBe(4);
    expect(ids.filter((id) => fresh.has(id)).length).toBeGreaterThanOrEqual(2);
    // the overlay reads the biome's boss from the store: the valley during the fight
    expect(new Set(seenCurrent)).toEqual(new Set(['valley']));
  });

  it('the plan is the core rematch plan: the fight reaches into the new levels', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    h.script((n) => ({ correct: n < 2 })); // warm-ups right, the whole fight missed (3 misses end it)
    await startFight(h);
    await until('boss-lose');
    const fight = h.mathRuns.filter((r) => r.opts.context === 'boss');
    expect(fight.length).toBeGreaterThanOrEqual(3);
    const fresh = new Set(newLevels(h.ctx.math.catalog(), 'valley').map((l) => `m-${l}`));
    expect(fight.some((r) => fresh.has(r.spec.itemId))).toBe(true);
  });

  it('a win pays once: +2 emeralds and an apple, no skin, no unlock, the biome leaves awakened, current is restored', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    const skinsBefore = [...h.state().skins];
    const beatenBefore = [...h.state().biomes.bossesBeaten];
    await startFight(h);
    await until('rematch-win');
    const s = h.state();
    expect(s.inventory.emerald).toBe(2);
    expect(s.inventory.apple).toBe(1);
    expect(s.skins).toEqual(skinsBefore);
    expect(s.biomes.bossesBeaten).toEqual(beatenBefore);
    expect(s.mathGates.awakened).toEqual([]);
    expect(s.mathGates.rematchWon).toEqual(['valley']);
    expect(s.biomes.current).toBe('towers');
    expect(q('rematch-win')!.textContent).toContain(T.rematch.winTitle(MATH_COMMON.awakenedBossName(BOSS_BY_BIOME.valley as never), false));
    expect(q('rematch-win-reward')!.textContent).toBe(T.rematch.winReward);
    expect(q('boss-unlocked')).toBeNull();
    expect(h.world.expandForBiome).not.toHaveBeenCalled();
    click('boss-done');
    await settle();
    expect(h.went.at(-1)!.id).toBe('world');
    // the card is gone for good: no second payment
    root.innerHTML = '';
    await mount(mathBossScreen, h, { rematch: 'valley' });
    await settle();
    expect(h.went.at(-1)!.id).toBe('world');
    expect(h.state().inventory.emerald).toBe(2);
  });

  it('a loss keeps the biome awakened, pays nothing, restores current, and retry returns to the same rematch', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    h.script((n) => ({ correct: n < 2 }));
    await startFight(h);
    await until('boss-lose');
    const s = h.state();
    expect(s.mathGates.awakened).toEqual(['valley']);
    expect(s.mathGates.rematchWon).toEqual([]);
    expect(s.inventory.emerald ?? 0).toBe(0);
    expect(s.biomes.current).toBe('towers');
    click('boss-retry');
    await settle();
    expect(h.went.at(-1)).toEqual({ id: 'math-boss', params: { rematch: 'valley' } });
  });

  it('the last heart lost in the fight stops it and goes to rest, with current restored', async () => {
    const h = makeHarness({ island: 'math', hearts: 3 });
    awakenedValley(h);
    h.script({ correct: false }); // no sparks, every fight miss costs a heart
    await startFight(h);
    for (let t = 0; t < 20_000 && h.went.at(-1)?.id !== 'recovery'; t += 100) await vi.advanceTimersByTimeAsync(100);
    expect(h.went.at(-1)!.id).toBe('recovery');
    expect(h.state().hearts).toBe(0);
    expect(h.state().biomes.current).toBe('towers');
    expect(h.state().mathGates.awakened).toEqual(['valley']);
  });

  it('has no focusable input and no Latin text', async () => {
    const h = makeHarness({ island: 'math' });
    awakenedValley(h);
    await mount(mathBossScreen, h, { rematch: 'valley' });
    expect(root.querySelector('input, textarea, select')).toBeNull();
    expect(root.textContent ?? '').not.toMatch(/[A-Za-z]/);
    for (const b of root.querySelectorAll('button')) expect(b.getAttribute('data-testid')).toBeTruthy();
  });
});

// keep the types honest: a spec of the jump is a plain math exercise
const _typecheck = (s: MathExerciseSpec, st: SaveState): [string, number] => [s.itemId, st.hearts];
void _typecheck;
