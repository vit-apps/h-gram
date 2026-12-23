// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, Screen, ScreenFactory } from '../../../src/app/contracts';
import { exploreOf } from '../../../src/core/explore';
import { islandOf } from '../../../src/core/islands';
import { FAST_MOB } from '../../../src/core/timer';
import type { ExploreState } from '../../../src/core/explore';
import { MAX_HEARTS } from '../../../src/core/types';
import type { ItemProgress, MathBiomeId, MathExerciseSpec, SaveState } from '../../../src/core/types';
import { G } from '../../../src/i18n/he-game';
import { MATH_COMMON } from '../../../src/i18n/math/common';
import { MATH_FLOWS } from '../../../src/i18n/math/flows';
import { mathBossScreen } from '../../../src/ui/screens/math-boss';
import { mathMiningScreen } from '../../../src/ui/screens/math-mining';
import { mathOrderScreen } from '../../../src/ui/screens/math-order';
import { mathRideScreen } from '../../../src/ui/screens/math-ride';
import { nightScreen, fightMob } from '../../../src/ui/screens/night';
import { recoveryScreen } from '../../../src/ui/screens/recovery';
import { craftingScreen } from '../../../src/ui/screens/crafting';
import { questScreen } from '../../../src/ui/screens/quest';
import { resetCartRide } from '../../../src/ui/screens/math/cart';
import { session } from '../../../src/ui/session';
import { DAY, makeHarness, NOW, setProgress } from './math-harness';
import type { Harness } from './math-harness';

let root: HTMLElement;
const mounted: Screen[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  // reduced motion: particles never wait for an animation that happy-dom does not run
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

const q = <T extends HTMLElement = HTMLElement>(id: string): T | null => root.querySelector<T>(`[data-testid="${id}"]`);
const qa = (id: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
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

/** Advance the fake clock until `id` shows up (animations and sleeps pass), or fail. */
async function until(id: string, maxMs = 60_000): Promise<HTMLElement> {
  for (let t = 0; t < maxMs; t += 100) {
    const el = q(id);
    if (el) return el;
    await vi.advanceTimersByTimeAsync(100);
  }
  throw new Error(`[data-testid="${id}"] never showed up`);
}

const learn = (s: SaveState, ids: string[], level = 2, extra: Partial<ItemProgress> = {}) => { for (const id of ids) setProgress(s, id, level, extra); };
const specs = (h: Harness): MathExerciseSpec[] => h.mathRuns.map((r) => r.spec);

/** A state on the math island at `biome`, with every earlier biome beaten. */
function atBiome(h: Harness, biome: MathBiomeId): void {
  const s = h.state();
  const order: MathBiomeId[] = ['quarry', 'canyon', 'valley', 'towers', 'wells'];
  const upTo: MathBiomeId[] = biome === 'wells' ? ['quarry', 'canyon', 'valley'] : order.slice(0, order.indexOf(biome));
  s.biomes = { unlocked: [...new Set([...upTo, biome])], current: biome, bossesBeaten: [...upTo] };
}

const QUARRY = ['m-add.1', 'm-add.2', 'm-add.3', 'm-add.4'];

// ───────────────────────── the math round ─────────────────────────

describe('math mining screen', () => {
  it('a fresh island: 5 exercises (4 level + 1 fact in the middle), all untimed, hearts at stake, then the summary', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    expect(h.mathRuns).toHaveLength(5);
    const isFact = specs(h).map((s) => s.game === 'fact');
    expect(isFact.filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(isFact[0]).toBe(false); // the fact is a breather in the middle, never the first exercise
    expect(isFact[4]).toBe(false);
    for (const run of h.mathRuns) {
      expect(run.opts.context).toBe('mining');
      expect(run.opts.heartsAtStake).toBe(true);
      expect(run.opts.timer).toBeNull();
    }
    expect(h.mathRuns.map((r) => r.opts.progress)).toEqual([0, 1, 2, 3, 4].map((index) => ({ index, total: 5 })));
    expect(q('mining-score')!.textContent).toBe(G.mining.correctCount(5, 5));
  });

  it('the first round of a new island is about add.1 and one group-A fact (gameplay §7.6)', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    for (const s of specs(h)) {
      if (s.game === 'fact') { expect(['f-2', 'f-5', 'f-10'].some((p) => s.itemId.startsWith(p) || s.itemId.includes('x2') || s.itemId.includes('x5') || s.itemId.includes('x10') || s.itemId.startsWith('f-10'))).toBe(true); expect(s.step).toBe('fact-choose'); }
      else expect(s.itemId).toBe('m-add.1');
    }
  });

  it('every right answer drops material from the quarry table; the inventory grows by exactly the drops shown', async () => {
    const h = makeHarness({ island: 'math' });
    const before = structuredClone(h.state().inventory);
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    const after = h.state().inventory as Record<string, number>;
    const gained = Object.entries(after).filter(([k, v]) => v > ((before as Record<string, number>)[k] ?? 0)).map(([k]) => k);
    expect(gained.length).toBeGreaterThan(0);
    const quarry = new Set(['number-stone', 'terracotta', 'wood', 'stone', 'stick', 'coal', 'apple', 'planks', 'iron']);
    expect(gained.filter((k) => !quarry.has(k))).toEqual([]);
    // the summary shows them
    expect(root.querySelector('[data-testid="mining-summary"] [data-testid="drop-row"]')).not.toBeNull();
  });

  it('a perfect round pays the bonus (+5 XP, +1 apple) and says so', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    expect(h.state().achievements['perfect-round']).toBeDefined();
    expect(h.state().inventory.apple).toBeGreaterThanOrEqual(1);
    expect(h.sfx).toContain('victory');
    expect(h.state().xp).toBeGreaterThanOrEqual(5 + 3 * 2 + 1);
  });

  it('a miss keeps the round going, is not perfect, and the item goes to the math island\'s night only', async () => {
    const h = makeHarness({ island: 'math' });
    h.script((n) => ({ correct: n !== 1 }));
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    expect(h.mathRuns).toHaveLength(5);
    expect(q('mining-score')!.textContent).toBe(G.mining.correctCount(4, 5));
    expect(h.state().achievements['perfect-round']).toBeUndefined();
    expect(h.state().night.pendingMisses).toContain(specs(h)[1]!.itemId);
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
  });

  it('a gentle second chance: after a miss the later copies of that item are guided', async () => {
    const h = makeHarness({ island: 'math' });
    learn(h.state(), ['m-add.1'], 1);
    h.script((n) => ({ correct: n !== 0 }));
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    const later = specs(h).slice(1).filter((s) => s.itemId === specs(h)[0]!.itemId);
    for (const s of later) expect(s.step).toBe('guided');
  });

  it('the summary names the boss and how many levels are missing', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    const label = q('boss-meter-label')!.textContent!;
    expect(label).toContain('גולם הספרות');
    expect(label).toMatch(/עוד/);
    expect(label).not.toMatch(/[A-Za-z]/);
  });

  it('"again" goes to another math round, "done" to the island', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    click('mining-again');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.went.at(-1)).toEqual({ id: 'math-mining', params: undefined });
    const h2 = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h2);
    await until('mining-summary');
    click('mining-done');
    await vi.advanceTimersByTimeAsync(600);
    expect(h2.went.at(-1)!.id).toBe('world');
  });

  it('counts the round, never offers a word event, and may spawn a glowing rock', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    click('mining-done');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.state().explore.miningRoundsDone).toBe(1);
    expect(h.state().events.pending).toEqual([]);
    expect(h.state().events.lastDailyDay).toBeNull();
  });

  it('losing the last heart sends the child to rest with the item, and the round stops there', async () => {
    const h = makeHarness({ island: 'math', hearts: 1 });
    h.script((n) => ({ correct: n !== 1 }));
    await mount(mathMiningScreen, h);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.mathRuns).toHaveLength(2);
    expect(h.went.at(-1)).toEqual({ id: 'recovery', params: { itemId: h.mathRuns[1]!.spec.itemId } });
    expect(q('mining-summary')).toBeNull();
  });

  it('with no hearts it goes straight to rest', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    await mount(mathMiningScreen, h);
    expect(h.went.at(-1)!.id).toBe('recovery');
    expect(h.mathRuns).toHaveLength(0);
  });

  it('a valley round has 3 level slots and 2 facts', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'valley');
    learn(h.state(), [...QUARRY, 'm-sub.1', 'm-sub.2', 'm-sub.3', 'm-sub.4', 'm-add.5']);
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    expect(specs(h).filter((s) => s.game === 'fact')).toHaveLength(2);
    expect(specs(h).filter((s) => s.game !== 'fact')).toHaveLength(3);
  });

  it('a round at the towers can show the skyline of right towers (when the tower game provides it)', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'towers');
    learn(h.state(), [...QUARRY, 'm-sub.1', 'm-sub.2', 'm-sub.3', 'm-sub.4', 'm-add.5', 'm-add.6', 'm-sub.5', 'm-sub.6']);
    learn(h.state(), ['m-mul.1'], 1);
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    const towers = specs(h).filter((s) => s.game === 'tower').length;
    const mod = await import('../../../src/ui/screens/math/tower');
    const has = typeof (mod as unknown as { towerSkyline?: unknown }).towerSkyline === 'function';
    expect(!!q('round-skyline')).toBe(has && towers >= 3);
  });

  it('has no focusable input and no Latin text anywhere', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathMiningScreen, h);
    await until('mining-summary');
    expect(root.querySelector('input, textarea, select')).toBeNull();
    const text = root.textContent ?? '';
    expect(text).not.toMatch(/[A-Za-z]/);
  });

  it('a screen torn down mid-round stops (no exercise after unmount)', async () => {
    const h = makeHarness({ island: 'math' });
    const s = await mount(mathMiningScreen, h);
    await vi.advanceTimersByTimeAsync(10);
    s.unmount();
    const n = h.mathRuns.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.mathRuns.length).toBeLessThanOrEqual(n + 1);
    expect(h.went).toEqual([]);
  });
});

// ───────────────────────── the math boss ─────────────────────────

describe('math boss screen', () => {
  function readyQuarry(h: Harness): void { learn(h.state(), QUARRY, 2); }

  it('asleep: the fight button is disabled and the card says what is missing', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathBossScreen, h);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(q('req-words')!.getAttribute('data-ok')).toBe('false');
    expect(q('req-words')!.textContent).toContain('0 מתוך 4');
    expect(q('req-hearts')!.getAttribute('data-ok')).toBe('true');
    expect(root.textContent).toContain('גולם הספרות');
  });

  it('asleep: the boss sleeps with floating Zs, awake: it does not', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathBossScreen, h);
    expect(q('boss-sleeping')).not.toBeNull();
    expect(q('boss-sleeping')!.querySelectorAll('.pz')).toHaveLength(3);
    const h2 = makeHarness({ island: 'math' });
    readyQuarry(h2);
    root.innerHTML = '';
    await mount(mathBossScreen, h2);
    expect(q('boss-sleeping')).toBeNull();
    expect(root.querySelector('.boss-art.boss-asleep')).toBeNull();
    expect(root.querySelector('.boss-art')).not.toBeNull();
  });

  it('awake: the card shows the fuse hint and the warm-up note; the hint hides with timers off', async () => {
    const h = makeHarness({ island: 'math' });
    readyQuarry(h);
    await mount(mathBossScreen, h);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(false);
    expect(q('boss-fuse-hint')).not.toBeNull();
    expect(q('boss-warmup-note')).not.toBeNull();
    const h2 = makeHarness({ island: 'math', timers: false });
    readyQuarry(h2);
    root.innerHTML = '';
    await mount(mathBossScreen, h2);
    expect(q('boss-fuse-hint')).toBeNull();
  });

  it('a creature waiting or fewer than 3 hearts keeps the boss asleep', async () => {
    const h = makeHarness({ island: 'math', hearts: 2 });
    readyQuarry(h);
    await mount(mathBossScreen, h);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(q('req-hearts')!.getAttribute('data-ok')).toBe('false');
    const h2 = makeHarness({ island: 'math' });
    readyQuarry(h2);
    h2.state().night.active = true;
    h2.state().night.mobs = ['m-add.1'];
    root.innerHTML = '';
    await mount(mathBossScreen, h2);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(q('req-mobs')!.getAttribute('data-ok')).toBe('false');
  });

  async function startFight(h: Harness) {
    readyQuarry(h);
    await mount(mathBossScreen, h);
    click('boss-fight');
  }

  it('the whole fight: 2 timed warm-up facts with no hearts at stake, then timed exercises; 4 right wins and stops', async () => {
    const h = makeHarness({ island: 'math' });
    await startFight(h);
    await until('fight-go');
    expect(h.mathRuns).toHaveLength(2);
    for (const run of h.mathRuns) {
      expect(run.opts.context).toBe('warmup');
      expect(run.opts.heartsAtStake).toBe(false);
      expect(run.opts.timer).toEqual({ key: 'fact', limitMs: 20_000 });
      expect(run.spec.game).toBe('fact');
    }
    expect(q('warmup-sparks')!.getAttribute('data-sparks')).toBe('2');
    click('fight-go');
    await until('boss-win');
    expect(h.mathRuns).toHaveLength(2 + 4); // stops as soon as the 4th hit lands
    for (const run of h.mathRuns.slice(2)) {
      expect(run.opts.context).toBe('boss');
      expect(run.opts.heartsAtStake).toBe(true);
      expect(run.opts.timer).not.toBeNull();
    }
    expect(h.mathRuns.slice(2).map((r) => r.opts.progress)).toEqual([0, 1, 2, 3].map((index) => ({ index, total: 6 })));
  });

  it('a win marks the boss beaten, opens canyon, gives the skin, 2 emeralds and an apple, expands the world', async () => {
    const h = makeHarness({ island: 'math' });
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-win');
    const s = h.state();
    expect(s.biomes.bossesBeaten).toContain('quarry');
    expect(s.biomes.unlocked).toContain('canyon');
    expect(s.biomes.current).toBe('canyon');
    expect(s.skins).toContain('digit-miner');
    expect(s.inventory.emerald).toBe(2);
    expect(s.inventory.apple).toBe(1);
    expect(h.world.expandForBiome).toHaveBeenCalledWith('canyon');
    expect(h.world.setBoss).toHaveBeenCalledWith(null);
    expect(q('boss-unlocked')!.textContent).toContain('מכתש החיסור');
    expect(q('boss-reward')).not.toBeNull();
    click('boss-done');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.went.at(-1)!.id).toBe('world');
  });

  it('beating the valley opens BOTH forks (and the phase-2 temple), names them, and moves current to the towers', async () => {
    const h = makeHarness({ island: 'math' });
    atBiome(h, 'valley');
    // phase 2 appends add.7, sub.7, add.8, sub.8 to the valley (plan 2026-12-23 §A.6): the boss needs them too
    learn(h.state(), ['m-add.6', 'm-sub.5', 'm-sub.6', 'm-add.7', 'm-sub.7', 'm-add.8', 'm-sub.8']);
    for (const id of ['f-6x6', 'f-6x7', 'f-6x8', 'f-6x9', 'f-7x7', 'f-7x8']) setProgress(h.state(), id, 2);
    h.state().biomes.unlocked = ['quarry', 'canyon', 'valley'];
    await mount(mathBossScreen, h);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(false);
    click('boss-fight');
    await until('fight-go');
    click('fight-go');
    await until('boss-win');
    const s = h.state();
    expect(s.biomes.unlocked).toEqual(expect.arrayContaining(['towers', 'wells']));
    expect(s.biomes.current).toBe('towers');
    expect(h.world.expandForBiome).toHaveBeenCalledWith('towers');
    expect(h.world.expandForBiome).toHaveBeenCalledWith('wells');
    const text = q('boss-unlocked')!.textContent!;
    expect(text).toContain('הרי המגדלים');
    // three names now (plan 2026-12-23 §A.6: the valley also opens the temple): "א, ב וג"
    expect(text).toContain('אחו הבארות');
    expect(text).toContain('והיכל הגבישים');
  });

  it('a boss that is already beaten stays asleep (no second reward)', async () => {
    const h = makeHarness({ island: 'math' });
    h.state().biomes.bossesBeaten.push('quarry');
    await startFight(h);
    expect(q<HTMLButtonElement>('boss-fight')!.disabled).toBe(true);
    expect(h.mathRuns).toHaveLength(0);
  });

  it('a spark absorbs the heart of one fight mistake (the mistake still counts), the next one costs a heart', async () => {
    const h = makeHarness({ island: 'math' });
    // warm-ups right (2 sparks); in the fight: miss, miss, miss, then right
    h.script((n) => ({ correct: n < 2 || n > 4 }));
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-lose');
    // 3 misses (> 2 allowed) end the fight; 2 sparks absorbed 2 of them, the 3rd cost one heart
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    expect(h.state().night.pendingMisses.length).toBeGreaterThanOrEqual(3);
    expect(q('boss-lose')!.textContent).toContain(G.boss.loseBody(0, 6, 4).slice(0, 12));
  });

  it('with no sparks every fight mistake costs a heart, and 3 misses lose the fight', async () => {
    const h = makeHarness({ island: 'math' });
    h.script((n) => ({ correct: n >= 2 ? n > 4 : false }));
    await startFight(h);
    await until('fight-go');
    expect(q('warmup-sparks')!.getAttribute('data-sparks')).toBe('0');
    click('fight-go');
    await until('boss-lose');
    expect(h.state().hearts).toBe(MAX_HEARTS - 3);
    expect(h.mathRuns).toHaveLength(2 + 3);
    // a warm-up miss cost no heart and went to tonight's creatures
    expect(h.state().night.pendingMisses).toContain(h.mathRuns[0]!.spec.itemId);
  });

  it('losing offers a retry that goes back to the math boss, or the island', async () => {
    const h = makeHarness({ island: 'math' });
    h.script((n) => ({ correct: n < 2 }));
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-lose');
    click('boss-retry');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.went.at(-1)!.id).toBe('math-boss');
  });

  it('timers off in the settings: no fuse on the warm-ups or the fight', async () => {
    const h = makeHarness({ island: 'math', timers: false });
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-win');
    for (const run of h.mathRuns) expect(run.opts.timer).toBeNull();
  });

  it('a timeout in the fight is just a miss (one heart), and the fuse key relaxes', async () => {
    const h = makeHarness({ island: 'math' });
    // warm-ups missed (no sparks, no hearts at stake); the first fight exercise times out; the rest are right
    h.script((n) => (n < 2 ? { correct: false } : n === 2 ? { timedOut: true } : {}));
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-win');
    expect(h.mathRuns).toHaveLength(2 + 5);
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    const key = h.mathRuns[2]!.opts.timer!.key;
    expect(h.state().timers[key]).toBeDefined();
    expect(h.state().night.pendingMisses).toContain(h.mathRuns[2]!.spec.itemId);
  });

  it('the last heart lost mid-fight stops the fight and goes to rest', async () => {
    const h = makeHarness({ island: 'math', hearts: 3 });
    h.script({ correct: false }); // no sparks, every fight exercise missed
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await vi.advanceTimersByTimeAsync(20_000);
    // 3 hearts, 3 misses: the third one empties the bar. The fight is also lost then, but rest comes first
    expect(h.state().hearts).toBe(0);
    expect(h.mathRuns).toHaveLength(2 + 3);
    expect(h.went.at(-1)!.id).toBe('recovery');
  });

  it('the foe\'s health follows the hits through session.bossFight and is cleared at the end', async () => {
    const h = makeHarness({ island: 'math' });
    const seen: ({ hits: number; max: number } | null)[] = [];
    const orig = h.ctx.runMath;
    (h.ctx as { runMath: typeof orig }).runMath = async (spec, opts) => { seen.push(session.bossFight ? { ...session.bossFight } : null); return orig.call(h.ctx, spec, opts); };
    await startFight(h);
    await until('fight-go');
    click('fight-go');
    await until('boss-win');
    expect(seen.slice(2).map((s) => s?.hits)).toEqual([0, 1, 2, 3]);
    expect(session.bossFight).toBeNull();
  });
});

// ───────────────────────── the minecart ride ─────────────────────────

describe('math ride screen', () => {
  function withOre(h: Harness, block: 'coal-ore' | 'iron-ore' | 'gold-ore' | 'diamond-ore' = 'coal-ore'): void {
    const ex = exploreOf(h.state()) as ExploreState;
    ex.ores.push({ id: 7, block, x: 1, y: 2, z: 3, day: '2026-12-13' });
  }

  it('no such ore: back to the island with a word', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathRideScreen, h, { ore: '99' });
    expect(h.went.at(-1)!.id).toBe('world');
    expect(h.toasts).toContain(MATH_FLOWS.ride.noOre);
    const h2 = makeHarness({ island: 'math' });
    await mount(mathRideScreen, h2);
    expect(h2.went.at(-1)!.id).toBe('world');
  });

  it('six untimed facts, hearts at stake, each at the fact\'s step; then the loot spills at the ore', async () => {
    const h = makeHarness({ island: 'math' });
    withOre(h);
    await mount(mathRideScreen, h, { ore: '7' });
    await until('mining-summary');
    expect(h.mathRuns).toHaveLength(6);
    expect(new Set(h.mathRuns.map((r) => r.spec.itemId)).size).toBe(6);
    for (const run of h.mathRuns) {
      expect(run.spec.game).toBe('fact');
      expect(run.spec.step).toBe('fact-choose');
      expect(run.opts).toMatchObject({ context: 'mining', heartsAtStake: true, timer: null });
    }
    // 6/6 on coal: 3 units of coal (2 each) + 1 bonus = 7, lying on the island as ground drops
    const ground = exploreOf(h.state()).drops.filter((d) => d.item === 'coal').reduce((n, d) => n + d.count, 0);
    expect(ground).toBe(7);
    expect(exploreOf(h.state()).ores).toEqual([]);
    expect(h.world.setBlock).toHaveBeenCalledWith(1, 2, 3, null);
    expect(q('ore-result')!.textContent).toBe(G.ore.lootOnGround);
    expect(q('ride-perfect')).not.toBeNull();
    expect(q('mining-again')).toBeNull();
  });

  it('half right: ceil(3/2) = 2 units of loot, no bonus', async () => {
    const h = makeHarness({ island: 'math' });
    withOre(h);
    h.script((n) => ({ correct: n < 3 }));
    await mount(mathRideScreen, h, { ore: '7' });
    await until('mining-summary');
    const ground = exploreOf(h.state()).drops.filter((d) => d.item === 'coal').reduce((n, d) => n + d.count, 0);
    expect(ground).toBe(4);
    expect(q('ride-perfect')).toBeNull();
    expect(h.state().hearts).toBe(MAX_HEARTS - 3);
  });

  it('no right answer: the ore waits and the child can ride again', async () => {
    const h = makeHarness({ island: 'math', hearts: 50 }); // a 0/6 ride would otherwise end in rest first
    withOre(h);
    h.script({ correct: false });
    await mount(mathRideScreen, h, { ore: '7' });
    await until('mining-summary');
    expect(exploreOf(h.state()).ores).toHaveLength(1);
    expect(exploreOf(h.state()).drops).toEqual([]);
    expect(q('ore-result')!.textContent).toBe(G.ore.stillHere);
    expect(h.world.setBlock).not.toHaveBeenCalled();
    click('mining-again');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.went.at(-1)).toEqual({ id: 'math-ride', params: { ore: '7' } });
  });

  it('empty hearts mid-ride go to rest and leave the ore', async () => {
    const h = makeHarness({ island: 'math', hearts: 1 });
    withOre(h);
    h.script((n) => ({ correct: n !== 1 }));
    await mount(mathRideScreen, h, { ore: '7' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.went.at(-1)!.id).toBe('recovery');
    expect(exploreOf(h.state()).ores).toHaveLength(1);
  });

  it('resets the cart streak at the start and when the screen goes away', async () => {
    const h = makeHarness({ island: 'math' });
    withOre(h);
    const cart = await import('../../../src/ui/screens/math/cart');
    const s = await mount(mathRideScreen, h, { ore: '7' });
    expect(cart.cartRideStreak(h.clock.now())).toBe(0);
    s.unmount();
    expect(cart.cartRideStreak(h.clock.now())).toBe(0);
  });
});

// ───────────────────────── the builder's order ─────────────────────────

describe('math order screen', () => {
  /** A child who has done a math round today. */
  function afterRound(h: Harness): void {
    const s = h.state();
    s.explore.miningRoundsDone = 1;
    setProgress(s, 'm-add.1', 1, { lastSeen: NOW });
    setProgress(s, 'm-add.2', 0, { lastSeen: NOW });
    setProgress(s, 'f-2x5', 0, { lastSeen: NOW });
  }

  it('says what to do first when no round was played today', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(mathOrderScreen, h);
    expect(q('order-accept')).toBeNull();
    expect(q('order-none')!.getAttribute('data-why')).toBe('round');
    expect(q('order-none')!.textContent).toBe(MATH_FLOWS.order.needRound);
  });

  it('a waiting night, today\'s order done and empty hearts each have their own words', async () => {
    const h = makeHarness({ island: 'math' });
    afterRound(h);
    h.state().night.active = true;
    h.state().night.mobs = ['m-add.1'];
    await mount(mathOrderScreen, h);
    expect(q('order-none')!.getAttribute('data-why')).toBe('night');

    const h2 = makeHarness({ island: 'math' });
    afterRound(h2);
    h2.state().orderDay = '2026-12-13';
    root.innerHTML = '';
    await mount(mathOrderScreen, h2);
    expect(q('order-none')!.getAttribute('data-why')).toBe('done');

    const h3 = makeHarness({ island: 'math', hearts: 0 });
    afterRound(h3);
    root.innerHTML = '';
    await mount(mathOrderScreen, h3);
    expect(q('order-none')!.getAttribute('data-why')).toBe('hearts');
  });

  it('ready: the ask and the accept button; the villager is called the builder', async () => {
    const h = makeHarness({ island: 'math' });
    afterRound(h);
    await mount(mathOrderScreen, h);
    expect(q('order-accept')).not.toBeNull();
    expect(root.textContent).toContain(MATH_COMMON.builder);
  });

  it('two rounds of 4 (one fact each), untimed, hearts at stake, quest context; then +1 emerald and 2 signature blocks, once', async () => {
    const h = makeHarness({ island: 'math' });
    afterRound(h);
    const stones = (h.state().inventory['number-stone'] as number | undefined) ?? 0;
    await mount(mathOrderScreen, h);
    click('order-accept');
    await until('order-part');
    expect(h.mathRuns).toHaveLength(4);
    click('order-continue');
    await until('order-done');
    expect(h.mathRuns).toHaveLength(8);
    for (const run of h.mathRuns) {
      expect(run.opts.context).toBe('quest');
      expect(run.opts.heartsAtStake).toBe(true);
      expect(run.opts.timer).toBeNull();
    }
    expect(specs(h).slice(0, 4).filter((s) => s.game === 'fact')).toHaveLength(1);
    expect(specs(h).slice(4).filter((s) => s.game === 'fact')).toHaveLength(1);
    const s = h.state();
    expect(s.inventory.emerald).toBe(1);
    expect((s.inventory['number-stone'] as number) - stones).toBe(2);
    expect(islandOf(s, 'math')!.orderDay).toBe('2026-12-13');
    expect(s.achievements['quest-done']).toBeDefined();
    expect(q('order-done')!.textContent).toContain(MATH_FLOWS.order.doneBody);
    click('order-finish');
    await vi.advanceTimersByTimeAsync(600);
    expect(h.went.at(-1)!.id).toBe('world');
  });

  it('the part dialog shows between the two rounds only, not after the last', async () => {
    const h = makeHarness({ island: 'math' });
    afterRound(h);
    await mount(mathOrderScreen, h);
    click('order-accept');
    await until('order-part');
    expect(q('order-part')!.textContent).toContain(G.quest.part(1, 2));
    click('order-continue');
    await until('order-done');
    expect(q('order-part')).toBeNull();
  });

  it('after the order the screen says it is done for today', async () => {
    const h = makeHarness({ island: 'math' });
    afterRound(h);
    await mount(mathOrderScreen, h);
    click('order-accept');
    await until('order-part');
    click('order-continue');
    await until('order-done');
    root.innerHTML = '';
    mounted.splice(0).forEach((s) => s.unmount());
    await mount(mathOrderScreen, h);
    expect(q('order-none')!.getAttribute('data-why')).toBe('done');
  });

  it('empty hearts mid-order go to rest, with nothing paid', async () => {
    const h = makeHarness({ island: 'math', hearts: 1 });
    afterRound(h);
    h.script((n) => ({ correct: n !== 1 }));
    await mount(mathOrderScreen, h);
    click('order-accept');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.went.at(-1)!.id).toBe('recovery');
    expect(h.state().inventory.emerald ?? 0).toBe(0);
    expect(islandOf(h.state(), 'math')!.orderDay).toBeNull();
  });

  it('the trade tab shows the emerald trade and trading costs one emerald for blocks', async () => {
    const h = makeHarness({ island: 'math' });
    (h.state().inventory as Record<string, number>).emerald = 2;
    await mount(mathOrderScreen, h);
    click('tab-trade');
    expect(q('emerald-count')).not.toBeNull();
    const block = root.querySelector<HTMLElement>('[data-testid^="trade-block-"]');
    if (block) {
      block.click();
      expect(h.state().inventory.emerald).toBe(1);
    } else {
      expect(q('trade-empty') ?? root.querySelector('[data-testid^="trade-skin-"]')).not.toBeNull();
    }
    click('tab-order');
    expect(q('order-none') ?? q('order-accept')).not.toBeNull();
  });

  it('the villager on the math island opens the builder instead of the word quest', async () => {
    const h = makeHarness({ island: 'math' });
    await mount(questScreen, h);
    expect(h.went.at(-1)!.id).toBe('math-order');
    const w = makeHarness();
    await mount(questScreen, w);
    expect(w.went).toEqual([]);
    expect(q('quest-none') ?? q('quest-ask')).not.toBeNull();
  });
});

// ───────────────────────── the night (both islands) ─────────────────────────

describe('night screen', () => {
  function night(h: Harness, mobs: string[], fast: string[] = []): void {
    const s = h.state();
    s.night.active = true;
    s.night.lastNightDay = '2026-12-12';
    s.night.mobs = mobs;
    s.night.fast = fast;
  }

  it('math creatures wear their exercise as a badge; a fast one has the fuse mark, the fast name and the note', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['f-3x7', 'm-add.2'], ['f-3x7']);
    await mount(nightScreen, h);
    const cards = qa('mob-card');
    expect(cards).toHaveLength(2);
    expect(cards[0]!.getAttribute('data-fast')).toBe('true');
    expect(cards[0]!.querySelector('[data-testid="mob-badge"]')!.textContent).toBe('3×7');
    expect(cards[0]!.querySelector('[data-testid="mob-fast"]')).not.toBeNull();
    expect(Object.values(MATH_COMMON.fastMobNames)).toContain(cards[0]!.querySelector('.mob-name')!.textContent);
    expect(cards[1]!.getAttribute('data-fast')).toBe('false');
    expect(cards[1]!.querySelector('[data-testid="mob-badge"]')!.textContent).toBe('+');
    expect(cards[1]!.querySelector('[data-testid="mob-fast"]')).toBeNull();
    expect(q<HTMLElement>('night-fast-note')!.hidden).toBe(false);
    expect(root.textContent).toContain(MATH_FLOWS.night.body);
  });

  it('with the timer switch off there is no fuse mark and no note', async () => {
    const h = makeHarness({ island: 'math', timers: false });
    night(h, ['f-3x7'], ['f-3x7']);
    await mount(nightScreen, h);
    expect(q('mob-fast')).toBeNull();
    expect(q<HTMLElement>('night-fast-note')!.hidden).toBe(true);
  });

  it('word creatures keep their own text and have no badge', async () => {
    const h = makeHarness();
    night(h, [h.ctx.content.all()[0]!.id]);
    await mount(nightScreen, h);
    expect(q('mob-badge')).toBeNull();
    expect(root.textContent).toContain(G.night.body);
  });

  it('a regular math creature: the item\'s own exercise at its step, seeded by the night day, untimed; a win clears it', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['m-add.2', 'f-3x7']);
    setProgress(h.state(), 'm-add.2', 1, { due: NOW - DAY });
    expect(await fightMob(h.ctx, root, 'm-add.2')).toBe('defeated');
    const run = h.mathRuns[0]!;
    expect(run.opts.context).toBe('mob');
    expect(run.opts.timer).toBeNull();
    expect(run.spec.step).toBe('plain');
    const again = h.ctx.math.generate({ itemId: 'm-add.2', step: 'plain', seed: run.spec.seed });
    expect(again).toEqual(run.spec);
    expect(h.state().night.mobs).toEqual(['f-3x7']);
    expect(h.world.defeatMob).toHaveBeenCalled();
  });

  it('a fast creature burns a fuse and drops one more common stack when it falls', async () => {
    const withFast = makeHarness({ island: 'math', seed: 3 });
    night(withFast, ['f-3x7', 'm-add.2'], ['f-3x7']);
    const plain = makeHarness({ island: 'math', seed: 3 });
    night(plain, ['f-3x7', 'm-add.2'], []);
    const total = (hh: Harness) => Object.values(hh.state().inventory as Record<string, number>).reduce((a, b) => a + b, 0);
    const before = total(withFast);
    await fightMob(withFast.ctx, root, 'f-3x7');
    await fightMob(plain.ctx, root, 'f-3x7');
    expect(withFast.mathRuns[0]!.opts.timer).toEqual({ key: 'fact', limitMs: 20_000 });
    expect(plain.mathRuns[0]!.opts.timer).toBeNull();
    expect(total(withFast) - total(plain)).toBe(FAST_MOB.extraCommon);
    expect(total(withFast)).toBeGreaterThan(before);
    expect(withFast.toasts).toContain(MATH_FLOWS.night.fastWin);
    expect(withFast.state().night.fast).toEqual([]);
  });

  it('a creature is not fast any more when the parents turned timers off (no fuse, no extra)', async () => {
    const h = makeHarness({ island: 'math', timers: false, seed: 3 });
    night(h, ['f-3x7', 'm-add.2'], ['f-3x7']);
    await fightMob(h.ctx, root, 'f-3x7');
    expect(h.mathRuns[0]!.opts.timer).toBeNull();
    expect(h.toasts).not.toContain(MATH_FLOWS.night.fastWin);
  });

  it('a timeout on a fast creature is a miss: one heart, the creature stays, the fuse relaxes', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['f-3x7'], ['f-3x7']);
    h.script({ timedOut: true });
    expect(await fightMob(h.ctx, root, 'f-3x7')).toBe('failed');
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    expect(h.state().night.mobs).toEqual(['f-3x7']);
    expect(h.state().night.fast).toEqual(['f-3x7']);
    expect(h.state().timers.fact!.timeoutsInRow).toBe(1);
  });

  it('a word fast creature is timed too (both islands)', async () => {
    const h = makeHarness();
    const id = h.ctx.content.all().find((c) => c.kind === 'word')!.id;
    night(h, [id], [id]);
    expect(await fightMob(h.ctx, root, id)).toBe('defeated');
    expect(h.wordRuns[0]!.opts.timer).not.toBeNull();
    expect(h.toasts).toContain(MATH_FLOWS.night.fastWin);
  });

  it('the last creature of a math night brings the day back', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['m-add.2']);
    await fightMob(h.ctx, root, 'm-add.2');
    expect(h.state().night.active).toBe(false);
    expect(h.toasts).toContain(G.night.dayReturns);
  });

  it('an unknown math id (a stale save) is pruned, not fought', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['m-add.99', 'm-add.2']);
    expect(await fightMob(h.ctx, root, 'm-add.99')).toBe('none');
    expect(h.mathRuns).toHaveLength(0);
    expect(h.state().night.mobs).toEqual(['m-add.2']);
  });

  it('with no heart left the fight is refused and the child rests', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    night(h, ['m-add.2']);
    expect(await fightMob(h.ctx, root, 'm-add.2')).toBe('rest');
    expect(h.went.at(-1)!.id).toBe('recovery');
  });

  it('fighting from the list removes the card; the fight button is a real tap target', async () => {
    const h = makeHarness({ island: 'math' });
    night(h, ['m-add.2', 'f-3x7']);
    await mount(nightScreen, h);
    click('mob-fight-0');
    await vi.advanceTimersByTimeAsync(600);
    expect(qa('mob-card')).toHaveLength(1);
  });
});

// ───────────────────────── rest and crafting on the math island ─────────────────────────

describe('recovery screen on the math island', () => {
  it('rests with a math exercise: the missed item one level easier at guided, a right answer heals', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    await mount(recoveryScreen, h, { itemId: 'm-add.3' });
    expect(root.textContent).toContain(MATH_FLOWS.recovery.body);
    click('recovery-start');
    await until('recovery-done');
    expect(h.mathRuns).toHaveLength(1);
    expect(h.mathRuns[0]!.spec.itemId).toBe('m-add.3');
    expect(h.mathRuns[0]!.spec.variant).toBe('recovery');
    expect(h.mathRuns[0]!.opts).toMatchObject({ context: 'recovery', heartsAtStake: false, timer: null });
    expect(h.state().hearts).toBe(1);
    expect(h.wordRuns).toHaveLength(0);
  });

  it('without a preferred item it takes a pending miss, and never a word', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    h.state().night.pendingMisses = ['f-6x7'];
    await mount(recoveryScreen, h);
    click('recovery-start');
    await until('recovery-done');
    expect(h.mathRuns[0]!.spec.itemId).toBe('f-6x7');
    expect(h.mathRuns[0]!.spec.step).toBe('fact-choose');
  });

  it('a word id handed over from the other island is ignored; a brand-new child starts with add.1', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    await mount(recoveryScreen, h, { itemId: 'w-table' });
    click('recovery-start');
    await until('recovery-done');
    expect(h.mathRuns[0]!.spec.itemId).toBe('m-add.1');
  });

  it('keeps going (different items) until a heart is back', async () => {
    const h = makeHarness({ island: 'math', hearts: 0 });
    h.state().night.pendingMisses = ['m-add.1', 'm-add.2'];
    h.script((n) => ({ correct: n === 2 }));
    await mount(recoveryScreen, h);
    click('recovery-start');
    await until('recovery-done');
    expect(h.mathRuns.length).toBe(3);
    expect(new Set(h.mathRuns.map((r) => r.spec.itemId)).size).toBe(3);
  });

  it('the word island still rests with a word', async () => {
    const h = makeHarness({ hearts: 0 });
    await mount(recoveryScreen, h);
    click('recovery-start');
    await until('recovery-done');
    expect(h.wordRuns.length).toBeGreaterThan(0);
    expect(h.mathRuns).toHaveLength(0);
  });
});

describe('crafting screen on the math island', () => {
  async function openCrafting(h: Harness) {
    const inv = h.state().inventory as Record<string, number>;
    inv.planks = 20; inv.wood = 20; inv.stone = 20; inv['number-stone'] = 10;
    await mount(craftingScreen, h);
  }
  const craftable = (): HTMLElement | undefined => qa('recipe-door').concat(qa('recipe-torch'), qa('recipe-fence'), qa('recipe-bed')).find((e) => e.dataset.craftable === 'true');

  it('the challenge is one untimed fact (context crafting) instead of a word, and a right answer pays the recipe', async () => {
    const h = makeHarness({ island: 'math' });
    await openCrafting(h);
    const card = [...root.querySelectorAll<HTMLElement>('[data-testid^="recipe-"]')].find((e) => e.dataset.craftable === 'true');
    expect(card, 'some recipe should be craftable').toBeDefined();
    card!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(h.mathRuns).toHaveLength(1);
    expect(h.wordRuns).toHaveLength(0);
    const run = h.mathRuns[0]!;
    expect(run.spec.game).toBe('fact');
    expect(run.opts).toMatchObject({ context: 'crafting', heartsAtStake: true, timer: null });
    expect(h.sfx).toContain('craft');
    expect(h.toasts.some((t) => t.startsWith(G.crafting.success))).toBe(true);
  });

  it('a wrong answer costs a heart and keeps the materials', async () => {
    const h = makeHarness({ island: 'math' });
    await openCrafting(h);
    h.script({ correct: false });
    const card = [...root.querySelectorAll<HTMLElement>('[data-testid^="recipe-"]')].find((e) => e.dataset.craftable === 'true')!;
    const planks = h.state().inventory.planks;
    card.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(h.toasts).toContain(G.crafting.fail);
    expect(h.state().inventory.planks).toBe(planks);
    expect(h.state().hearts).toBe(MAX_HEARTS - 1);
    void craftable;
  });

  it('shows the math text, and the word island keeps its own', async () => {
    const h = makeHarness({ island: 'math' });
    await openCrafting(h);
    expect(root.textContent).toContain(MATH_FLOWS.crafting.hint);
    const w = makeHarness();
    root.innerHTML = '';
    mounted.splice(0).forEach((s) => s.unmount());
    await mount(craftingScreen, w);
    expect(root.textContent).toContain(G.crafting.hint);
  });
});
